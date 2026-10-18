#include "Protocol/Uds/UdsChannel.hpp"
#include <cstring>

void UdsChannel::Select(uint16_t txId, uint16_t rxId)
{
    SetIds(txId, rxId);
    _status = Status::Idle;
    _sessionOpen = false;
    _replyLength = 0;
}

bool UdsChannel::Request(const uint8_t* data, size_t length, uint32_t timeoutMs, uint64_t now)
{
    if (_status == Status::Waiting || data == nullptr || length == 0)
    {
        return false;
    }
    _replyLength = 0;
    _service = data[0];
    _lastActivity = now;
    if (!Send(const_cast<uint8_t*>(data), length))
    {
        _status = Status::SendFailed;
        return false;
    }
    _deadline = now + timeoutMs;
    _status = Status::Waiting;
    Process(static_cast<unsigned long>(now));
    return true;
}

IUdsChannel::Status UdsChannel::Poll(uint64_t now)
{
    Process(static_cast<unsigned long>(now));

    if (_status == Status::Waiting && now >= _deadline)
    {
        _status = Status::Timeout;
    }
    if (_status != Status::Waiting && _status != Status::Idle)
    {
        const Status result = _status;
        _status = Status::Idle;
        _lastActivity = now;
        return result;
    }
    if (_status == Status::Idle && _sessionOpen && now - _lastActivity >= TESTER_PRESENT_INTERVAL_MS)
    {
        // The reply (7E 00) does not match a request and is dropped.
        uint8_t testerPresent[] = { 0x3E, 0x00 };
        _lastActivity = now;
        Send(testerPresent, sizeof(testerPresent));
        Process(static_cast<unsigned long>(now));
    }
    return _status;
}

void UdsChannel::SetSessionOpen(bool open, uint64_t now)
{
    _sessionOpen = open;
    _lastActivity = now;
}

bool UdsChannel::Receive(uint64_t now, const BusMessage& message)
{
    if (message.id != _rxMsg.rx_id || _rxMsg.rx_id == 0)
    {
        return false;
    }
    _receiveTime = now;
    IsoTpFrame::Receive(static_cast<unsigned long>(now), static_cast<uint16_t>(message.id), message.dataLength, message.data);
    // Sends consecutive frames as soon as flow control arrives.
    Process(static_cast<unsigned long>(now));
    return true;
}

void UdsChannel::ReceiveFinished(unsigned long)
{
    // Consumed: a later frame that does not start a new reply must not repeat it.
    _rxMsg.tp_state = ISOTP_IDLE;
    if (_status != Status::Waiting || _rxMsg.len == 0)
    {
        return;
    }
    const uint8_t* data = _rxMsg.Buffer;
    const size_t length = _rxMsg.len;
    const bool positive = data[0] == static_cast<uint8_t>(_service + 0x40);
    const bool negative = length >= 3 && data[0] == 0x7F && data[1] == _service;
    if (!positive && !negative)
    {
        return; // Tester present replies and stale frames.
    }
    if (negative && data[2] == 0x78)
    {
        _deadline = _receiveTime + RESPONSE_PENDING_TIMEOUT_MS;
        return;
    }
    _replyLength = length > sizeof(_reply) ? sizeof(_reply) : length;
    memcpy(_reply, data, _replyLength);
    _status = Status::Reply;
}
