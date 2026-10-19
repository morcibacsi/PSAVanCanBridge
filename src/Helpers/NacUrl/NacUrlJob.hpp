#pragma once

#include <atomic>
#include <cstdint>
#include "Helpers/NacUrl/NacUrl.hpp"
#include "Platform/PlatformMutex.hpp"
#include "Protocol/Uds/UdsJobLock.hpp"
#include "Protocol/Uds/UdsScriptRunner.hpp"

// Runs one NAC URL job (read, set, restore or restart) at a time. Start and
// GetStatus are called from the HTTP task; Process runs on the task that feeds
// the UDS channel its frames.
class NacUrlJob
{
  public:
    enum class Action : uint8_t { None, Read, Set, Restore, Restart };
    enum class State : uint8_t { Idle, Running, Done, Failed };
    // Set writes the Direct start-up URL or, for Loader, the loader bootstrap.
    enum class Mode : uint8_t { Direct, Loader };

    struct Status
    {
        State state = State::Idle;
        Action action = Action::None;
        uint8_t step = 0;
        uint8_t steps = 0;
        char error[80] = {};
        bool hasUrl = false;
        NacUrl::Kind kind = NacUrl::Kind::Other;
        uint8_t ip[4] = {};
        char url[NacUrl::URL_FIELD_LENGTH + 1] = {};
        bool restartRequested = false;
    };

    NacUrlJob(IUdsChannel& channel, UdsJobLock& lock) : _runner(channel), _lock(lock) {}

    // ip and mode are used by Set. Returns false when this or another job holds the lock.
    bool Start(Action action, const uint8_t ip[4], Mode mode = Mode::Direct);
    bool IsRunning() const { return _running.load(); }
    void Process(uint64_t now);
    Status GetStatus();

    static const char* ActionName(Action action);

  private:
    static constexpr uint32_t LOCK_TIMEOUT_MS = 100;

    UdsScriptRunner _runner;
    UdsJobLock& _lock;
    PlatformRecursiveMutex _mutex;
    std::atomic_bool _running{false};
    bool _startPending = false;
    Action _pendingAction = Action::None;
    Mode _pendingMode = Mode::Direct;
    uint8_t _pendingIp[4] = {};
    Status _status;

    void UpdateStatus();
    void Finish();
};
