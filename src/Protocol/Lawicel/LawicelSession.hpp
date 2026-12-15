#pragma once

#include <cstddef>
#include <cstdint>
#include <cstring>

// Lawicel (SLCAN) ASCII protocol: commands from a client, replies to it and the
// received-frame lines. Platform-neutral; the transport (WebSocket at /slcan)
// feeds it text and sends back what it produces. See docs/LAWICEL-SLCAN.md.
//
// The bridge's CAN buses carry 11-bit frames of up to 8 bytes, so only 't'
// frames are sent and reported. The bit rate belongs to the bridge: S/s are
// accepted and ignored.
class LawicelSession
{
  public:
    static constexpr char Ok = '\r';
    static constexpr char Error = '\a';
    // A command never needs more: "t" + 3 id + 1 dlc + 16 data.
    static constexpr size_t MaxCommandLength = 32;
    // "t" + 3 id + 1 dlc + 16 data + 4 timestamp + CR.
    static constexpr size_t MaxFrameLineLength = 26;
    // Longest reply to one command ("V1013\r").
    static constexpr size_t MaxReplyLength = 8;

    enum class Channel : uint8_t { Closed, Open, ListenOnly };

    // Queues a frame for the bus; returns false when it cannot.
    using TransmitFunction = bool (*)(void* context, uint16_t id, uint8_t length, const uint8_t* data);

    LawicelSession(TransmitFunction transmit, void* context) : _transmit(transmit), _context(context) {}

    // A bus that cannot carry Lawicel frames (VAN) refuses O and L.
    void SetBusSupported(bool supported) { _busSupported = supported; }

    Channel GetChannel() const { return _channel; }
    bool IsStreaming() const { return _channel != Channel::Closed; }
    bool TimestampsEnabled() const { return _timestamps; }

    // Back to the state of a new connection.
    void Reset()
    {
        _channel = Channel::Closed;
        _timestamps = false;
        _length = 0;
        _overflow = false;
    }

    // Takes client text, which may hold several commands or part of one, and
    // writes the replies to reply. Returns the reply length. Commands end in CR;
    // LF also ends a non-empty command, so CRLF clients work. A reply that does
    // not fit is cut short; MaxReplyLength per command is always enough.
    size_t Feed(const uint8_t* data, size_t length, char* reply, size_t capacity)
    {
        size_t written = 0;
        for (size_t i = 0; i < length; i++)
        {
            const char c = static_cast<char>(data[i]);
            if (c == '\r' || (c == '\n' && _length > 0))
            {
                char out[MaxReplyLength];
                const size_t replyLength = _overflow ? Put(out, Error) : Execute(out);
                _length = 0;
                _overflow = false;
                for (size_t j = 0; j < replyLength && written < capacity; j++)
                {
                    reply[written++] = out[j];
                }
            }
            else if (c == '\n')
            {
                // The LF of a CRLF pair.
            }
            else if (_length < MaxCommandLength)
            {
                _command[_length++] = c;
            }
            else
            {
                _overflow = true;
            }
        }
        return written;
    }

    // Formats a bus frame as a Lawicel receive line ("tIIILDD..[TTTT]\r").
    // Returns 0 for a frame Lawicel cannot show (id above 0x7FF, more than 8 bytes).
    // Static so bus tasks can format without touching the session, which belongs
    // to the task that feeds it.
    static size_t FormatFrame(uint32_t id, uint8_t length, const uint8_t* data, bool timestamps, uint64_t timeMs,
                              char* out, size_t capacity)
    {
        if (id > 0x7FF || length > 8 || capacity < MaxFrameLineLength)
        {
            return 0;
        }
        size_t n = 0;
        out[n++] = 't';
        n += PutHex(out + n, id, 3);
        out[n++] = static_cast<char>('0' + length);
        for (uint8_t i = 0; i < length; i++)
        {
            n += PutHex(out + n, data[i], 2);
        }
        if (timestamps)
        {
            // Milliseconds within the minute, as Lawicel adapters count them.
            n += PutHex(out + n, static_cast<uint32_t>(timeMs % 60000), 4);
        }
        out[n++] = '\r';
        return n;
    }

  private:
    TransmitFunction _transmit;
    void* _context;
    Channel _channel = Channel::Closed;
    bool _busSupported = true;
    bool _timestamps = false;
    char _command[MaxCommandLength];
    size_t _length = 0;
    bool _overflow = false;

    static size_t Put(char* out, char c)
    {
        out[0] = c;
        return 1;
    }

    static size_t PutText(char* out, const char* text)
    {
        const size_t length = strlen(text);
        memcpy(out, text, length);
        return length;
    }

    static size_t PutHex(char* out, uint32_t value, size_t digits)
    {
        static constexpr char hex[] = "0123456789ABCDEF";
        for (size_t i = 0; i < digits; i++)
        {
            out[digits - 1 - i] = hex[value & 0xF];
            value >>= 4;
        }
        return digits;
    }

    static bool ParseHex(const char* text, size_t digits, uint32_t& value)
    {
        value = 0;
        for (size_t i = 0; i < digits; i++)
        {
            const char c = text[i];
            uint32_t nibble;
            if (c >= '0' && c <= '9') nibble = static_cast<uint32_t>(c - '0');
            else if (c >= 'A' && c <= 'F') nibble = static_cast<uint32_t>(c - 'A' + 10);
            else if (c >= 'a' && c <= 'f') nibble = static_cast<uint32_t>(c - 'a' + 10);
            else return false;
            value = (value << 4) | nibble;
        }
        return true;
    }

    size_t Execute(char* out)
    {
        if (_length == 0)
        {
            // Tools send bare CRs to flush the adapter's input.
            return Put(out, Ok);
        }

        switch (_command[0])
        {
            case 'S':
                if (_length != 2 || _command[1] < '0' || _command[1] > '8') return Put(out, Error);
                return Put(out, _channel == Channel::Closed ? Ok : Error);
            case 's':
                return Put(out, _channel == Channel::Closed ? Ok : Error);
            case 'O':
            case 'L':
                if (_length != 1 || _channel != Channel::Closed || !_busSupported) return Put(out, Error);
                _channel = _command[0] == 'O' ? Channel::Open : Channel::ListenOnly;
                return Put(out, Ok);
            case 'C':
                // Accepted when already closed too: tools send it before opening.
                _channel = Channel::Closed;
                return Put(out, Ok);
            case 't':
                return Transmit(out);
            case 'F':
                return _channel == Channel::Closed ? Put(out, Error) : PutText(out, "F00\r");
            case 'V':
                return PutText(out, "V1013\r");
            case 'v':
                return PutText(out, "v1013\r");
            case 'N':
                return PutText(out, "NPSAB\r");
            case 'Z':
                if (_length != 2 || (_command[1] != '0' && _command[1] != '1')) return Put(out, Error);
                _timestamps = _command[1] == '1';
                return Put(out, Ok);
            case 'M':
            case 'm':
            case 'W':
            case 'X':
            case 'U':
            case 'Q':
                // Filters, auto-poll, UART speed and auto-start: nothing to set here.
                return Put(out, Ok);
            default:
                // T/r/R (extended and remote frames), FD frames and polling are not supported.
                return Put(out, Error);
        }
    }

    size_t Transmit(char* out)
    {
        if (_channel != Channel::Open || _length < 5)
        {
            return Put(out, Error);
        }
        uint32_t id = 0;
        uint32_t length = 0;
        if (!ParseHex(_command + 1, 3, id) || id > 0x7FF ||
            !ParseHex(_command + 4, 1, length) || length > 8 ||
            _length != 5 + 2 * length)
        {
            return Put(out, Error);
        }
        uint8_t data[8];
        for (uint32_t i = 0; i < length; i++)
        {
            uint32_t value = 0;
            if (!ParseHex(_command + 5 + 2 * i, 2, value)) return Put(out, Error);
            data[i] = static_cast<uint8_t>(value);
        }
        if (_transmit == nullptr || !_transmit(_context, static_cast<uint16_t>(id), static_cast<uint8_t>(length), data))
        {
            return Put(out, Error);
        }
        return PutText(out, "z\r");
    }
};
