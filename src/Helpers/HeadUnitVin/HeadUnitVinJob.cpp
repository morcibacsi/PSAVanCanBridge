#include "Helpers/HeadUnitVin/HeadUnitVinJob.hpp"
#include <cstdio>
#include <cstring>

namespace
{
    constexpr uint8_t KWP_DIAG_SESSION = 0xC0;
    constexpr uint8_t KWP_CLOSE_SESSION = 0x81;

    // KWP on 0x760/0x660: 10 C0, 21 <local id>, 10 81.
    constexpr UdsStep RD4_RD43_STEPS[] =
    {
        { UdsOp::Select, 0x760, 0x660 },
        { UdsOp::Session, KWP_DIAG_SESSION },
        { UdsOp::ReadLocalId, 0xCC, HeadUnitVinJob::VIN_LENGTH },
        { UdsOp::Close },
    };

    constexpr UdsStep RD45_STEPS[] =
    {
        { UdsOp::Select, 0x760, 0x660 },
        { UdsOp::Session, KWP_DIAG_SESSION },
        { UdsOp::ReadLocalId, 0xB0, HeadUnitVinJob::VIN_LENGTH },
        { UdsOp::Close },
    };

    // UDS on 0x764/0x664: 10 03, 22 F190, 10 01.
    constexpr UdsStep NAC_STEPS[] =
    {
        { UdsOp::Select, 0x764, 0x664 },
        { UdsOp::Session, 0x03 },
        { UdsOp::ReadZone, 0xF190, HeadUnitVinJob::VIN_LENGTH },
        { UdsOp::Close },
    };

    const UdsScript RD4_RD43_SCRIPT = { RD4_RD43_STEPS, sizeof(RD4_RD43_STEPS) / sizeof(RD4_RD43_STEPS[0]), 0, KWP_CLOSE_SESSION };
    const UdsScript RD45_SCRIPT = { RD45_STEPS, sizeof(RD45_STEPS) / sizeof(RD45_STEPS[0]), 0, KWP_CLOSE_SESSION };
    const UdsScript NAC_SCRIPT = { NAC_STEPS, sizeof(NAC_STEPS) / sizeof(NAC_STEPS[0]), 0, 0x01 };
}

const UdsScript* HeadUnitVinJob::ScriptFor(uint8_t radioType)
{
    switch (radioType)
    {
        case RadioTypeRd4Rd43: return &RD4_RD43_SCRIPT;
        case RadioTypeRd45:
        case RadioTypeRd45_2010: return &RD45_SCRIPT;
        case RadioTypeNac: return &NAC_SCRIPT;
        default: return nullptr;
    }
}

HeadUnitVinJob::StartResult HeadUnitVinJob::Start(uint8_t radioType)
{
    const UdsScript* script = ScriptFor(radioType);
    if (script == nullptr)
    {
        printf("VIN read: radio type %u has no VIN read\n", radioType);
        return StartResult::UnsupportedRadio;
    }
    if (_carState->DiagConnected)
    {
        printf("VIN read refused: a diagnostic client is connected\n");
        return StartResult::DiagClientConnected;
    }
    if (_running.load() || !_lock.TryAcquire())
    {
        printf("VIN read refused: another diagnostic job is running\n");
        return StartResult::Busy;
    }
    _pendingScript = script;
    _running.store(true);
    return StartResult::Started;
}

void HeadUnitVinJob::Process(uint64_t now)
{
    if (!_running.load())
    {
        return;
    }

    if (_pendingScript != nullptr)
    {
        // _pendingScript was written before _running.
        const UdsScript* script = _pendingScript;
        _pendingScript = nullptr;
        if (!_runner.Start(*script, nullptr, 0, now))
        {
            printf("VIN read: could not start\n");
            Finish();
            return;
        }
    }
    else
    {
        _runner.Process(now);
    }

    switch (_runner.GetState())
    {
        case UdsScriptRunner::State::Done:
            memcpy(_carState->VIN_FOR_HEADUNIT, _runner.Zone(), VIN_LENGTH);
            printf("VIN read: %.17s\n", reinterpret_cast<const char*>(_carState->VIN_FOR_HEADUNIT));
            _carState->SAVE_CONFIG = true;
            Finish();
            if (_feedback != nullptr)
            {
                _feedback(FeedbackSignal::VinReadComplete);
            }
            break;
        case UdsScriptRunner::State::Failed:
            printf("VIN read failed: %s\n", _runner.Error());
            Finish();
            break;
        default:
            break;
    }
}

void HeadUnitVinJob::Finish()
{
    _running.store(false);
    _lock.Release();
}
