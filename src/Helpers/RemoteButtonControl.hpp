#pragma once

#include <cstdint>
#include <atomic>
#include "Platform/PlatformMutex.hpp"

// Emulated button presses and knob steps on one CAN frame, requested by the web server and
// applied by the destination generator of that frame (0A2 steering wheel, 122 FMUX panel).
// Positions are frame bytes and bits as PSA-RE numbers them minus one, so the same request
// works for every generation that sends the frame with that layout.
class RemoteButtonControl
{
public:
    static constexpr uint8_t MaxBytes = 8;

private:
    enum class Phase : uint8_t { Idle, Pending, Pressed, Released };
    PlatformRecursiveMutex _mutex;
    const uint64_t _holdMs;
    Phase _phase = Phase::Idle;
    uint16_t _requested = 0;
    uint64_t _deadline = 0;
    bool _stepPending = false;
    // (byte * 8 + bit) + 1 of the held button, 0 when none. Read by the generator tasks.
    std::atomic<uint16_t> _active{0};
    // Knob counters keep moving by these offsets, otherwise the next frame would undo the step.
    std::atomic<uint8_t> _offsets[MaxBytes]{};

public:
    explicit RemoteButtonControl(uint64_t holdMs) : _holdMs(holdMs) {}

    // One bounded press of the button at the given frame byte and bit.
    bool Press(uint8_t byteIndex, uint8_t bit)
    {
        if (byteIndex >= MaxBytes || bit > 7 || !_mutex.Lock(0))
        {
            return false;
        }
        const bool accepted = _phase == Phase::Idle;
        if (accepted)
        {
            _requested = static_cast<uint16_t>(byteIndex * 8 + bit + 1);
            _phase = Phase::Pending;
        }
        _mutex.Unlock();
        return accepted;
    }

    // Moves the free-running counter at the given frame byte (wraps at 256).
    bool Step(uint8_t byteIndex, int8_t delta)
    {
        if (byteIndex >= MaxBytes || !_mutex.Lock(0))
        {
            return false;
        }
        _offsets[byteIndex].store(static_cast<uint8_t>(_offsets[byteIndex].load() + delta));
        _stepPending = true;
        _mutex.Unlock();
        return true;
    }

    // True when the destination must regenerate and send the frame now.
    bool Update(uint64_t now)
    {
        if (!_mutex.Lock(0))
        {
            return false;
        }
        bool changed = _stepPending;
        _stepPending = false;
        if (_phase == Phase::Pending)
        {
            _phase = Phase::Pressed;
            _active.store(_requested);
            _deadline = now + _holdMs;
            changed = true;
        }
        else if (_phase == Phase::Pressed && now >= _deadline)
        {
            _active.store(0);
            _phase = Phase::Released;
            _deadline = now + _holdMs;
            changed = true;
        }
        else if (_phase == Phase::Released && now >= _deadline)
        {
            _phase = Phase::Idle;
        }
        _mutex.Unlock();
        return changed;
    }

    // ORs the held button into the frame and adds the counter offsets.
    void Apply(uint8_t* data, uint8_t length) const
    {
        const uint16_t active = _active.load();
        if (active != 0 && (active - 1) / 8 < length)
        {
            data[(active - 1) / 8] |= static_cast<uint8_t>(1u << ((active - 1) % 8));
        }
        for (uint8_t i = 0; i < length && i < MaxBytes; i++)
        {
            data[i] = static_cast<uint8_t>(data[i] + _offsets[i].load());
        }
    }
};
