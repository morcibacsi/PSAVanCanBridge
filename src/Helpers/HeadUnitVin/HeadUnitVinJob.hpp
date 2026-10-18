#pragma once

#include <atomic>
#include <cstdint>
#include "Helpers/CarState.hpp"
#include "Protocol/FeedbackSignal.hpp"
#include "Protocol/Uds/UdsJobLock.hpp"
#include "Protocol/Uds/UdsScriptRunner.hpp"

// Reads the VIN stored in the head unit (CarState::RADIO_TYPE numbering) into
// CarState::VIN_FOR_HEADUNIT, sets SAVE_CONFIG and raises VinReadComplete.
// Start runs on the HTTP task; Process on the task that feeds the UDS channel.
class HeadUnitVinJob
{
  public:
    static constexpr uint8_t RadioTypeRd4Rd43 = 1;
    static constexpr uint8_t RadioTypeRd45 = 2;
    static constexpr uint8_t RadioTypeRd45_2010 = 3;
    static constexpr uint8_t RadioTypeRtx = 4; // No VIN read
    static constexpr uint8_t RadioTypeNac = 5;
    static constexpr size_t VIN_LENGTH = 17;

    enum class StartResult : uint8_t { Started, UnsupportedRadio, DiagClientConnected, Busy };

    HeadUnitVinJob(IUdsChannel& channel, UdsJobLock& lock, CarState* carState, FeedbackSignalCallback feedback)
        : _runner(channel), _lock(lock), _carState(carState), _feedback(feedback) {}

    // The VIN read script of a radio type, or nullptr when it has none.
    static const UdsScript* ScriptFor(uint8_t radioType);

    StartResult Start(uint8_t radioType);
    bool IsRunning() const { return _running.load(); }
    void Process(uint64_t now);

  private:
    UdsScriptRunner _runner;
    UdsJobLock& _lock;
    CarState* _carState;
    FeedbackSignalCallback _feedback;
    std::atomic_bool _running{false};
    const UdsScript* _pendingScript = nullptr;

    void Finish();
};
