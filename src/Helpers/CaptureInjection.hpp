#pragma once

#include <cstdint>
#include <cstdlib>
#include <memory>
#include <new>
#include "Platform/PlatformMutex.hpp"
#include "../Protocol/BusMessage.hpp"

// Frames of a monitor.html capture replayed into the source path (car state page, POST /api/inject).
// The web server queues them with a due time derived from the capture timestamps; the source output
// task takes them out (BridgeRuntime::ProcessInjectedSourceMessages) and handles them as if the source
// bus had received them, so they are forwarded, parsed and answered exactly like real frames.
class CaptureInjection
{
public:
    static constexpr size_t Capacity = 128;

    struct AddResult
    {
        size_t consumed = 0; // lines processed (queued or skipped); the caller resends the rest
        size_t queued = 0;
        size_t skipped = 0;  // comments, blank lines and lines that do not parse
    };

    // One capture line: "[hh:mm:ss.mmm] ID B0 B1 ..." (or a plain millisecond timestamp), all hex.
    // Same rules as the native FileReplayTransport. Returns false for anything else.
    static bool ParseLine(const char* line, const char* end, uint64_t& timestampMs, BusMessage& message)
    {
        const char* p = line;
        auto skipSpaces = [&]() { while (p < end && (*p == ' ' || *p == '\t' || *p == '\r')) p++; };
        auto number = [&](int base, uint64_t& value) -> bool
        {
            const char* start = p;
            value = 0;
            while (p < end)
            {
                const char c = *p;
                int digit = c >= '0' && c <= '9' ? c - '0'
                          : base == 16 && c >= 'a' && c <= 'f' ? c - 'a' + 10
                          : base == 16 && c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
                if (digit < 0)
                {
                    break;
                }
                value = value * base + digit;
                p++;
            }
            return p != start;
        };

        skipSpaces();
        if (p >= end || *p == '#')
        {
            return false;
        }
        const bool bracket = *p == '[';
        if (bracket)
        {
            p++;
        }
        uint64_t first = 0;
        if (!number(10, first))
        {
            return false;
        }
        if (p < end && *p == ':')
        {
            uint64_t minute = 0, second = 0, millisecond = 0;
            p++;
            if (!number(10, minute) || p >= end || *p != ':')
            {
                return false;
            }
            p++;
            if (!number(10, second))
            {
                return false;
            }
            if (p < end && *p == '.')
            {
                p++;
                if (!number(10, millisecond))
                {
                    return false;
                }
            }
            timestampMs = ((first * 60 + minute) * 60 + second) * 1000 + millisecond;
        }
        else
        {
            timestampMs = first;
        }
        if (bracket)
        {
            if (p >= end || *p != ']')
            {
                return false;
            }
            p++;
        }

        skipSpaces();
        uint64_t id = 0;
        if (!number(16, id) || id > 0x1FFFFFFF)
        {
            return false;
        }
        message = BusMessage{};
        message.id = static_cast<uint32_t>(id);
        message.type = MessageType::Normal;
        message.dataLength = 0;
        while (true)
        {
            skipSpaces();
            if (p >= end)
            {
                break;
            }
            uint64_t value = 0;
            if (!number(16, value) || value > 0xFF || message.dataLength >= sizeof(message.data))
            {
                return false;
            }
            message.data[message.dataLength++] = static_cast<uint8_t>(value);
        }
        return true;
    }

private:
    struct Entry
    {
        uint64_t dueMs;
        BusMessage message;
    };

    static constexpr uint64_t DayMs = 24ULL * 60 * 60 * 1000;

    PlatformRecursiveMutex _mutex;
    // Allocated on the first replay only, so a bridge that never replays does not pay for it.
    std::unique_ptr<Entry[]> _entries;
    size_t _head = 0;
    size_t _count = 0;
    uint64_t _anchorNowMs = 0;
    uint64_t _anchorCaptureMs = 0;
    uint64_t _lastCaptureMs = 0;
    uint64_t _dayOffsetMs = 0;
    uint32_t _speed = 1;     // 0 = as fast as the source task takes them
    bool _anchored = false;

public:
    // Queues as many lines of text as fit. restart re-anchors the capture clock at the first frame
    // (start, resume after pause, speed change).
    AddResult AddLines(const char* text, uint64_t nowMs, uint32_t speed, bool restart)
    {
        AddResult result{};
        if (text == nullptr || !_mutex.Lock(100))
        {
            return result;
        }
        if (!_entries)
        {
            _entries.reset(new (std::nothrow) Entry[Capacity]);
            if (!_entries)
            {
                _mutex.Unlock();
                return result;
            }
        }
        if (restart)
        {
            _anchored = false;
            _dayOffsetMs = 0;
        }
        _speed = speed;

        const char* line = text;
        while (*line != '\0')
        {
            const char* end = line;
            while (*end != '\0' && *end != '\n')
            {
                end++;
            }
            const char* next = *end == '\n' ? end + 1 : end;

            uint64_t captureMs = 0;
            BusMessage message;
            if (!ParseLine(line, end, captureMs, message))
            {
                result.skipped++;
                result.consumed++;
                line = next;
                continue;
            }
            if (_count >= Capacity)
            {
                break;
            }

            // The capture time of day wraps at midnight.
            if (_anchored && captureMs + _dayOffsetMs + DayMs / 2 < _lastCaptureMs)
            {
                _dayOffsetMs += DayMs;
            }
            captureMs += _dayOffsetMs;
            if (!_anchored)
            {
                _anchorNowMs = nowMs;
                _anchorCaptureMs = captureMs;
                _anchored = true;
            }
            _lastCaptureMs = captureMs;

            const uint64_t elapsed = captureMs > _anchorCaptureMs ? captureMs - _anchorCaptureMs : 0;
            Entry& entry = _entries[(_head + _count) % Capacity];
            entry.dueMs = _speed == 0 ? nowMs : _anchorNowMs + elapsed / _speed;
            entry.message = message;
            _count++;
            result.queued++;
            result.consumed++;
            line = next;
        }
        _mutex.Unlock();
        return result;
    }

    // Called by the source output task; never blocks it.
    bool PopDue(uint64_t nowMs, BusMessage& message)
    {
        if (_count == 0 || !_mutex.Lock(0))
        {
            return false;
        }
        bool due = _count > 0 && _entries[_head].dueMs <= nowMs;
        if (due)
        {
            message = _entries[_head].message;
            _head = (_head + 1) % Capacity;
            _count--;
        }
        _mutex.Unlock();
        return due;
    }

    // Stops the replay: drops queued frames and frees the buffer.
    void Clear()
    {
        if (!_mutex.Lock(100))
        {
            return;
        }
        _entries.reset();
        _head = 0;
        _count = 0;
        _anchored = false;
        _mutex.Unlock();
    }

    size_t Pending() const { return _count; }
    size_t Free() const { return Capacity - _count; }
};
