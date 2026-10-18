#include "Protocol/Uds/UdsScriptRunner.hpp"
#include "Helpers/PSADiag/PsaSeedKey.hpp"
#include <cstdarg>
#include <cstdio>
#include <cstring>

namespace
{
    // FD, date 000000, 010101: the traceability record written after a zone change.
    constexpr uint8_t TRACEABILITY_REQUEST[] = { 0x2E, 0x29, 0x01, 0xFD, 0x00, 0x00, 0x00, 0x01, 0x01, 0x01 };
    constexpr size_t MAX_REPLY_HEX_BYTES = 8;
}

bool UdsScriptRunner::Start(const UdsScript& script, const uint8_t* parameter, size_t parameterLength, uint64_t now)
{
    if (_state == State::Running || script.steps == nullptr || script.stepCount == 0 ||
        parameterLength > sizeof(_parameter) || (parameterLength > 0 && parameter == nullptr))
    {
        return false;
    }
    _script = script;
    if (parameterLength > 0)
    {
        memcpy(_parameter, parameter, parameterLength);
    }
    _parameterLength = parameterLength;
    _state = State::Running;
    _index = 0;
    _subStep = 0;
    _waiting = false;
    _closing = false;
    _sessionRequested = false;
    _resetRequested = false;
    _zoneLength = 0;
    _error[0] = '\0';
    Process(now);
    return true;
}

void UdsScriptRunner::Process(uint64_t now)
{
    if (_state != State::Running)
    {
        return;
    }
    const IUdsChannel::Status status = _channel.Poll(now);
    if (_waiting)
    {
        if (status == IUdsChannel::Status::Waiting || status == IUdsChannel::Status::Idle)
        {
            return;
        }
        _waiting = false;
        HandleResult(status, now);
    }
    // Local steps (Select, Patch) complete at once; run until a request is in flight.
    while (_state == State::Running && !_waiting)
    {
        BeginStep(now);
    }
}

bool UdsScriptRunner::Send(size_t length, uint64_t now, uint32_t timeoutMs)
{
    if (!_channel.Request(_request, length, timeoutMs, now))
    {
        if (_closing)
        {
            _channel.SetSessionOpen(false, now);
            _state = State::Failed;
        }
        else
        {
            Fail("%s: send failed", StepName());
        }
        return false;
    }
    _waiting = true;
    return true;
}

void UdsScriptRunner::BeginStep(uint64_t now)
{
    if (_closing)
    {
        _request[0] = 0x10;
        _request[1] = _script.closeSession;
        Send(2, now);
        return;
    }
    if (_index >= _script.stepCount)
    {
        _channel.SetSessionOpen(false, now);
        _state = State::Done;
        return;
    }

    const UdsStep& step = Current();
    switch (step.op)
    {
        case UdsOp::Select:
            _channel.Select(step.a, step.b);
            Advance();
            break;

        case UdsOp::Session:
            _request[0] = 0x10;
            _request[1] = static_cast<uint8_t>(step.a);
            _sessionRequested = true;
            Send(2, now);
            break;

        case UdsOp::Unlock:
            _request[0] = 0x27;
            _request[1] = static_cast<uint8_t>(step.a);
            Send(2, now);
            break;

        case UdsOp::ReadZone:
        case UdsOp::VerifyZone:
            _request[0] = 0x22;
            _request[1] = static_cast<uint8_t>(step.a >> 8);
            _request[2] = static_cast<uint8_t>(step.a);
            Send(3, now);
            break;

        case UdsOp::ReadLocalId:
            _request[0] = 0x21;
            _request[1] = static_cast<uint8_t>(step.a);
            Send(2, now);
            break;

        case UdsOp::Patch:
        {
            const size_t offset = step.a;
            const size_t length = step.b;
            if (offset + length > _zoneLength || _parameterLength > length)
            {
                Fail("Patch: outside the %u byte zone", static_cast<unsigned>(_zoneLength));
                break;
            }
            memcpy(_zone + offset, _parameter, _parameterLength);
            memset(_zone + offset + _parameterLength, static_cast<uint8_t>(step.c), length - _parameterLength);
            Advance();
            break;
        }

        case UdsOp::WriteZone:
            if (_zoneLength == 0 || _zoneLength + 3 > sizeof(_request))
            {
                Fail("Write: no zone data");
                break;
            }
            _request[0] = 0x2E;
            _request[1] = static_cast<uint8_t>(step.a >> 8);
            _request[2] = static_cast<uint8_t>(step.a);
            memcpy(_request + 3, _zone, _zoneLength);
            Send(_zoneLength + 3, now);
            break;

        case UdsOp::Traceability:
            memcpy(_request, TRACEABILITY_REQUEST, sizeof(TRACEABILITY_REQUEST));
            Send(sizeof(TRACEABILITY_REQUEST), now);
            break;

        case UdsOp::Reset:
            _request[0] = 0x11;
            _request[1] = static_cast<uint8_t>(step.a);
            Send(2, now);
            break;

        case UdsOp::Close:
            _request[0] = 0x10;
            _request[1] = _script.closeSession;
            Send(2, now);
            break;
    }
}

void UdsScriptRunner::HandleResult(IUdsChannel::Status status, uint64_t now)
{
    if (_closing)
    {
        // The close outcome does not change the reported failure.
        _channel.SetSessionOpen(false, now);
        _state = State::Failed;
        return;
    }

    const UdsOp op = Current().op;
    if (op == UdsOp::Close)
    {
        // The work is done; a missing close reply is not an error.
        _channel.SetSessionOpen(false, now);
        Advance();
        return;
    }
    if (op == UdsOp::Reset && status == IUdsChannel::Status::Timeout)
    {
        // The ECU may reboot before it answers.
        _channel.SetSessionOpen(false, now);
        _resetRequested = true;
        Advance();
        return;
    }

    switch (status)
    {
        case IUdsChannel::Status::Reply:
            HandleReply(_channel.ReplyData(), _channel.ReplyLength(), now);
            break;
        case IUdsChannel::Status::Timeout:
            Fail("%s: no reply", StepName());
            break;
        default:
            Fail("%s: send failed", StepName());
            break;
    }
}

void UdsScriptRunner::HandleReply(const uint8_t* reply, size_t length, uint64_t now)
{
    if (length >= 1 && reply[0] == 0x7F)
    {
        FailWithReply("refused", reply, length);
        return;
    }

    const UdsStep& step = Current();
    const uint8_t zoneHigh = static_cast<uint8_t>(step.a >> 8);
    const uint8_t zoneLow = static_cast<uint8_t>(step.a);
    switch (step.op)
    {
        case UdsOp::Session:
            if (length < 2 || reply[1] != static_cast<uint8_t>(step.a))
            {
                FailWithReply("unexpected reply", reply, length);
                return;
            }
            _channel.SetSessionOpen(true, now);
            Advance();
            return;

        case UdsOp::Unlock:
            if (_subStep == 0)
            {
                if (length < 6 || reply[1] != static_cast<uint8_t>(step.a))
                {
                    FailWithReply("unexpected reply", reply, length);
                    return;
                }
                const uint32_t seed = (static_cast<uint32_t>(reply[2]) << 24) | (static_cast<uint32_t>(reply[3]) << 16) |
                                      (static_cast<uint32_t>(reply[4]) << 8) | reply[5];
                const uint32_t key = compute_response(_script.unlockKey, seed);
                _subStep = 1;
                _request[0] = 0x27;
                _request[1] = static_cast<uint8_t>(step.a + 1);
                _request[2] = static_cast<uint8_t>(key >> 24);
                _request[3] = static_cast<uint8_t>(key >> 16);
                _request[4] = static_cast<uint8_t>(key >> 8);
                _request[5] = static_cast<uint8_t>(key);
                Send(6, now);
                return;
            }
            if (length < 2 || reply[1] != static_cast<uint8_t>(step.a + 1))
            {
                FailWithReply("unexpected reply", reply, length);
                return;
            }
            Advance();
            return;

        case UdsOp::ReadZone:
        case UdsOp::ReadLocalId:
        case UdsOp::VerifyZone:
        {
            // 62 <id high> <id low> data, or 61 <local id> data.
            const size_t idLength = step.op == UdsOp::ReadLocalId ? 1 : 2;
            const bool idMatches = step.op == UdsOp::ReadLocalId
                ? length >= 2 && reply[1] == zoneLow
                : length >= 3 && reply[1] == zoneHigh && reply[2] == zoneLow;
            if (!idMatches)
            {
                FailWithReply("unexpected reply", reply, length);
                return;
            }
            const uint8_t* data = reply + 1 + idLength;
            const size_t dataLength = length - 1 - idLength;
            if (step.op != UdsOp::VerifyZone)
            {
                if ((step.b != 0 && dataLength != step.b) || dataLength > sizeof(_zone))
                {
                    Fail("Read: zone has %u bytes, expected %u", static_cast<unsigned>(dataLength), static_cast<unsigned>(step.b));
                    return;
                }
                memcpy(_zone, data, dataLength);
                _zoneLength = dataLength;
                Advance();
                return;
            }
            if (dataLength != _zoneLength)
            {
                Fail("Verify: zone has %u bytes, expected %u", static_cast<unsigned>(dataLength), static_cast<unsigned>(_zoneLength));
                return;
            }
            for (size_t i = 0; i < dataLength; i++)
            {
                if (data[i] != _zone[i])
                {
                    Fail("Verify: mismatch at byte %u", static_cast<unsigned>(i));
                    return;
                }
            }
            Advance();
            return;
        }

        case UdsOp::WriteZone:
            if (length < 3 || reply[1] != zoneHigh || reply[2] != zoneLow)
            {
                FailWithReply("unexpected reply", reply, length);
                return;
            }
            Advance();
            return;

        case UdsOp::Traceability:
            if (length < 3 || reply[1] != TRACEABILITY_REQUEST[1] || reply[2] != TRACEABILITY_REQUEST[2])
            {
                FailWithReply("unexpected reply", reply, length);
                return;
            }
            Advance();
            return;

        case UdsOp::Reset:
            _channel.SetSessionOpen(false, now);
            _resetRequested = true;
            Advance();
            return;

        default:
            Advance();
            return;
    }
}

void UdsScriptRunner::Advance()
{
    _index++;
    _subStep = 0;
}

void UdsScriptRunner::Fail(const char* format, ...)
{
    va_list args;
    va_start(args, format);
    vsnprintf(_error, sizeof(_error), format, args);
    va_end(args);

    _waiting = false;
    if (_sessionRequested)
    {
        _closing = true; // BeginStep sends 10 01 next.
    }
    else
    {
        _state = State::Failed;
    }
}

void UdsScriptRunner::FailWithReply(const char* what, const uint8_t* reply, size_t length)
{
    char hex[2 * MAX_REPLY_HEX_BYTES + 1] = {};
    const size_t count = length < MAX_REPLY_HEX_BYTES ? length : MAX_REPLY_HEX_BYTES;
    for (size_t i = 0; i < count; i++)
    {
        snprintf(hex + 2 * i, 3, "%02X", reply[i]);
    }
    Fail("%s %s: %s", StepName(), what, hex);
}

const char* UdsScriptRunner::StepName() const
{
    switch (Current().op)
    {
        case UdsOp::Select: return "Select";
        case UdsOp::Session: return "Session";
        case UdsOp::Unlock: return _subStep == 0 ? "Unlock seed" : "Unlock key";
        case UdsOp::ReadZone: return "Read";
        case UdsOp::ReadLocalId: return "Read";
        case UdsOp::Patch: return "Patch";
        case UdsOp::WriteZone: return "Write";
        case UdsOp::VerifyZone: return "Verify";
        case UdsOp::Traceability: return "Traceability";
        case UdsOp::Reset: return "Reset";
        case UdsOp::Close: return "Close";
    }
    return "Step";
}
