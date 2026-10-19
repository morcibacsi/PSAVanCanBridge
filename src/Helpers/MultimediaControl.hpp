#pragma once

#include <cstdint>
#include <atomic>
#include "Platform/PlatformMutex.hpp"

// A single bounded press, owned by the output loop rather than the browser.
class MultimediaControl
{
public:
    enum class Action : uint8_t { None, Previous, Next, VolumeDown, VolumeUp, Mute, Source };

private:
    enum class Phase : uint8_t { Idle, Pending, Pressed, Released };
    PlatformRecursiveMutex _mutex;
    Phase _phase = Phase::Idle;
    Action _action = Action::Mute;
    std::atomic<uint8_t> _activeAction{0};
    uint64_t _deadline = 0;

public:
    bool Request(Action action)
    {
        if (action == Action::None)
        {
            return false;
        }
        if (!_mutex.Lock(0))
        {
            return false;
        }
        const bool accepted = _phase == Phase::Idle;
        if (accepted)
        {
            _action = action;
            _phase = Phase::Pending;
        }
        _mutex.Unlock();
        return accepted;
    }

    // True when the destination must regenerate and send the press/release now.
    bool Update(uint64_t now)
    {
        if (!_mutex.Lock(0))
        {
            return false;
        }
        bool changed = false;
        if (_phase == Phase::Pending)
        {
            _phase = Phase::Pressed;
            _activeAction.store(static_cast<uint8_t>(_action));
            _deadline = now + 150;
            changed = true;
        }
        else if (_phase == Phase::Pressed && (now >= _deadline || _activeAction.load() == 0))
        {
            _activeAction.store(0);
            _phase = Phase::Released;
            _deadline = now + 150;
            changed = true;
        }
        else if (_phase == Phase::Released && now >= _deadline)
        {
            _phase = Phase::Idle;
        }
        _mutex.Unlock();
        return changed;
    }

    Action CurrentAction(bool physicalButtonPressed)
    {
        // Generators run from both physical-input and output tasks. An atomic
        // snapshot avoids a missed lock turning one held key into two presses.
        const uint8_t active = _activeAction.load();
        if (physicalButtonPressed)
        {
            // Cancel instead of resuming a delayed virtual press after release.
            _activeAction.store(0);
            return Action::None;
        }
        return static_cast<Action>(active);
    }
};
