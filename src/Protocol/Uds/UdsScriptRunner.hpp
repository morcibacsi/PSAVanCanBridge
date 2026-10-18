#pragma once

#include <cstddef>
#include <cstdint>
#include "Protocol/IsoTpFrame.hpp"
#include "Protocol/Uds/IUdsChannel.hpp"

enum class UdsOp : uint8_t
{
    Select,       // a = tx id, b = rx id
    Session,      // a = diagnostic session (10 a)
    Unlock,       // a = security level (27 a, then 27 a+1) with the script's unlock key
    ReadZone,     // a = zone id (22), b = exact data length or 0 for any
    ReadLocalId,  // a = KWP local identifier (21), b = exact data length or 0 for any
    Patch,        // a = offset, b = length, c = pad byte: copies the job parameter into the zone
    WriteZone,    // a = zone id (2E) with the zone buffer
    VerifyZone,   // a = zone id: reads it back and compares it with the zone buffer
    Traceability, // writes the traceability zone 2901
    Reset,        // a = reset type (11 a); no or late reply counts as success
    Close         // 10 <script close session>
};

struct UdsStep
{
    UdsOp op;
    uint16_t a = 0;
    uint16_t b = 0;
    uint16_t c = 0;
};

struct UdsScript
{
    const UdsStep* steps;
    uint8_t stepCount;
    uint16_t unlockKey;
    uint8_t closeSession = 0x01; // 10 01 (UDS default session); 10 81 for KWP
};

// Interprets a step table on an IUdsChannel. A failing step stops the script;
// an opened session is still closed. There are no retries.
class UdsScriptRunner
{
  public:
    enum class State : uint8_t { Idle, Running, Done, Failed };

    static constexpr uint32_t REQUEST_TIMEOUT_MS = 2000;
    static constexpr size_t MAX_ZONE_LENGTH = MAX_MSGBUF - 3;
    static constexpr size_t MAX_PARAMETER_LENGTH = 128;

    explicit UdsScriptRunner(IUdsChannel& channel) : _channel(channel) {}

    bool Start(const UdsScript& script, const uint8_t* parameter, size_t parameterLength, uint64_t now);
    void Process(uint64_t now);

    State GetState() const { return _state; }
    // 1-based number of the current (or failed) step.
    uint8_t Step() const { return _index < _script.stepCount ? _index + 1 : _script.stepCount; }
    uint8_t Steps() const { return _script.stepCount; }
    const char* Error() const { return _error; }
    const uint8_t* Zone() const { return _zone; }
    size_t ZoneLength() const { return _zoneLength; }
    bool ResetRequested() const { return _resetRequested; }

  private:
    IUdsChannel& _channel;
    UdsScript _script = { nullptr, 0, 0 };
    State _state = State::Idle;
    uint8_t _index = 0;
    uint8_t _subStep = 0;
    bool _waiting = false;
    bool _closing = false;
    bool _sessionRequested = false;
    bool _resetRequested = false;

    uint8_t _parameter[MAX_PARAMETER_LENGTH] = {};
    size_t _parameterLength = 0;
    uint8_t _zone[MAX_ZONE_LENGTH] = {};
    size_t _zoneLength = 0;
    uint8_t _request[MAX_MSGBUF] = {};
    char _error[80] = {};

    const UdsStep& Current() const { return _script.steps[_index]; }
    void BeginStep(uint64_t now);
    void HandleResult(IUdsChannel::Status status, uint64_t now);
    void HandleReply(const uint8_t* reply, size_t length, uint64_t now);
    bool Send(size_t length, uint64_t now, uint32_t timeoutMs = REQUEST_TIMEOUT_MS);
    void Advance();
    void Fail(const char* format, ...);
    void FailWithReply(const char* what, const uint8_t* reply, size_t length);
    const char* StepName() const;
};
