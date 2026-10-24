#pragma once

#ifndef _IsoTpReassembler_h
    #define _IsoTpReassembler_h

#include <cstddef>
#include <cstdint>
#include <cstring>

#include "BusMessage.hpp"

// Passive ISO-TP (OSEK-COM segmentation) receiver for frames exchanged by other nodes.
// It only listens: the real receiver on the bus sends the flow control, so this never
// transmits. Payloads longer than Capacity keep their first Capacity bytes.
template<size_t Capacity>
class IsoTpReassembler
{
    private:
        static constexpr uint8_t PciSingleFrame = 0x0;
        static constexpr uint8_t PciFirstFrame = 0x1;
        static constexpr uint8_t PciConsecutiveFrame = 0x2;
        // Generous compared with N_Cr: the sender may wait for the receiver's flow control.
        static constexpr uint64_t TimeoutMs = 1000;

        uint8_t _buffer[Capacity] = { 0 };
        uint16_t _expected = 0;
        uint16_t _received = 0;
        uint16_t _length = 0;
        uint8_t _nextSequence = 0;
        uint64_t _lastFrameTime = 0;
        bool _inProgress = false;

        void Store(const uint8_t* data, uint16_t length)
        {
            if (_received < Capacity)
            {
                const uint16_t room = static_cast<uint16_t>(Capacity - _received);
                std::memcpy(_buffer + _received, data, length < room ? length : room);
            }
            _received = static_cast<uint16_t>(_received + length);
        }

        bool Complete()
        {
            _inProgress = false;
            _length = static_cast<uint16_t>(_expected < Capacity ? _expected : Capacity);
            return true;
        }

    public:
        // Returns true when the frame completed a payload, available through Data()/Length().
        bool Feed(const BusMessage& frame, uint64_t currentTime)
        {
            if (frame.dataLength == 0 || frame.dataLength > 8)
            {
                return false;
            }

            if (_inProgress && currentTime - _lastFrameTime > TimeoutMs)
            {
                _inProgress = false;
            }

            const uint8_t pci = frame.data[0] >> 4;
            if (pci == PciSingleFrame)
            {
                const uint8_t length = frame.data[0] & 0x0F;
                if (length == 0 || length > frame.dataLength - 1)
                {
                    return false;
                }
                _expected = length;
                _received = 0;
                Store(frame.data + 1, length);
                return Complete();
            }

            if (pci == PciFirstFrame)
            {
                const uint16_t total = static_cast<uint16_t>(((frame.data[0] & 0x0F) << 8) | frame.data[1]);
                if (frame.dataLength < 3 || total <= 7)
                {
                    _inProgress = false;
                    return false;
                }
                _expected = total;
                _received = 0;
                Store(frame.data + 2, static_cast<uint16_t>(frame.dataLength - 2));
                _nextSequence = 1;
                _lastFrameTime = currentTime;
                _inProgress = true;
                return false;
            }

            if (pci == PciConsecutiveFrame && _inProgress)
            {
                if ((frame.data[0] & 0x0F) != _nextSequence)
                {
                    _inProgress = false;
                    return false;
                }
                const uint16_t remaining = static_cast<uint16_t>(_expected - _received);
                const uint16_t wanted = remaining < 7 ? remaining : 7;
                if (frame.dataLength - 1 < wanted)
                {
                    _inProgress = false;
                    return false;
                }
                Store(frame.data + 1, wanted);
                _nextSequence = (_nextSequence + 1) & 0x0F;
                _lastFrameTime = currentTime;
                if (_received >= _expected)
                {
                    return Complete();
                }
            }

            // Flow control frames belong to the receiving node and carry no payload.
            return false;
        }

        const uint8_t* Data() const { return _buffer; }
        uint16_t Length() const { return _length; }
};

#endif
