#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstring>

// What the head unit reports on the destination bus: captured from the frames it exchanges
// with the display, cluster and hands-free kit, never requested by the bridge.
struct MultimediaSnapshot
{
    enum class Source : uint8_t { Unknown, Off, Tuner, Cd, CdChanger, Aux, Usb, Ipod, Bluetooth, Phone, Other };
    enum class PlayState : uint8_t { Unknown, Stopped, Playing, Paused, FastForward, Rewind };
    enum class Band : uint8_t { Unknown, Fm1, Fm2, Fm3, FmAutostore, Mw, Lw, Dab };
    enum class Call : uint8_t { None, Incoming, Outgoing, Active, Held };

    static constexpr uint8_t UnknownByte = 0xFF;
    static constexpr uint16_t UnknownWord = 0xFFFF;
    static constexpr size_t TextLength = 96;

    uint64_t UpdatedAt = 0;
    uint32_t Revision = 0;

    Source ActiveSource = Source::Unknown;
    bool HasPower = false;
    bool Power = false;
    bool HasMute = false;
    bool Mute = false;
    uint8_t Volume = UnknownByte;

    PlayState Playback = PlayState::Unknown;
    char Title[TextLength] = { 0 };
    char Artist[TextLength] = { 0 };
    char Album[TextLength] = { 0 };
    uint16_t TrackNumber = UnknownWord;
    uint16_t TrackCount = UnknownWord;
    uint16_t ElapsedSeconds = UnknownWord;
    uint16_t DurationSeconds = UnknownWord;

    Band TunerBand = Band::Unknown;
    // Raw tuner steps from the head unit; FrequencyKhz is derived for FM, MW and LW only.
    uint16_t FrequencySteps = UnknownWord;
    uint32_t FrequencyKhz = 0;
    uint8_t Preset = UnknownByte;
    char StationName[40] = { 0 };
    char RadioText[132] = { 0 };
    bool HasRds = false;
    bool TrafficAnnouncements = false;
    bool TrafficAnnouncementActive = false;
    bool AlternativeFrequencies = false;
    uint8_t ProgrammeType = UnknownByte;

    bool HasPhone = false;
    bool HasPhoneConnection = false;
    bool PhoneConnected = false;
    uint8_t PhoneBattery = UnknownByte;
    uint8_t PhoneSignal = UnknownByte;
    Call CallState = Call::None;
    uint8_t CallCount = 0;
    char Caller[64] = { 0 };
    uint32_t CallDurationSeconds = 0xFFFFFFFF;
};

// Single writer (the destination receive task), any number of readers (the web server).
// A sequence lock keeps the writer from ever blocking on a reader that is copying.
class MultimediaState
{
    private:
        std::atomic<uint32_t> _sequence{0};
        MultimediaSnapshot _data{};

    public:
        class Writer
        {
            private:
                MultimediaState& _state;
                uint64_t _currentTime;

            public:
                Writer(MultimediaState& state, uint64_t currentTime) : _state(state), _currentTime(currentTime)
                {
                    _state._sequence.fetch_add(1, std::memory_order_relaxed);
                    std::atomic_thread_fence(std::memory_order_release);
                }

                ~Writer()
                {
                    _state._data.UpdatedAt = _currentTime;
                    _state._data.Revision++;
                    std::atomic_thread_fence(std::memory_order_release);
                    _state._sequence.fetch_add(1, std::memory_order_relaxed);
                }

                Writer(const Writer&) = delete;
                Writer& operator=(const Writer&) = delete;

                MultimediaSnapshot* operator->() { return &_state._data; }
                MultimediaSnapshot& operator*() { return _state._data; }

                void ClearMedia()
                {
                    MultimediaSnapshot& data = _state._data;
                    data.Playback = MultimediaSnapshot::PlayState::Unknown;
                    data.Title[0] = '\0';
                    data.Artist[0] = '\0';
                    data.Album[0] = '\0';
                    data.TrackNumber = MultimediaSnapshot::UnknownWord;
                    data.TrackCount = MultimediaSnapshot::UnknownWord;
                    data.ElapsedSeconds = MultimediaSnapshot::UnknownWord;
                    data.DurationSeconds = MultimediaSnapshot::UnknownWord;
                }
        };

        Writer Update(uint64_t currentTime) { return Writer(*this, currentTime); }

        // Returns false only when the writer kept changing the data during every attempt.
        bool Read(MultimediaSnapshot& snapshot) const
        {
            for (int attempt = 0; attempt < 8; ++attempt)
            {
                const uint32_t before = _sequence.load(std::memory_order_acquire);
                if (before & 1)
                {
                    continue;
                }
                std::memcpy(&snapshot, &_data, sizeof(snapshot));
                std::atomic_thread_fence(std::memory_order_acquire);
                if (_sequence.load(std::memory_order_relaxed) == before)
                {
                    return true;
                }
            }
            return false;
        }
};

// Text fields arrive padded with NUL or spaces, as Latin-1 or (0x328 "Unicode") UTF-16BE.
namespace MultimediaText
{
    enum class Encoding : uint8_t { Latin1, Utf16Be, Detect };

    inline size_t AppendUtf8(char* destination, size_t capacity, size_t length, uint16_t codePoint)
    {
        char encoded[3];
        size_t size;
        if (codePoint < 0x80)
        {
            encoded[0] = static_cast<char>(codePoint);
            size = 1;
        }
        else if (codePoint < 0x800)
        {
            encoded[0] = static_cast<char>(0xC0 | (codePoint >> 6));
            encoded[1] = static_cast<char>(0x80 | (codePoint & 0x3F));
            size = 2;
        }
        else
        {
            encoded[0] = static_cast<char>(0xE0 | (codePoint >> 12));
            encoded[1] = static_cast<char>(0x80 | ((codePoint >> 6) & 0x3F));
            encoded[2] = static_cast<char>(0x80 | (codePoint & 0x3F));
            size = 3;
        }
        if (length + size >= capacity)
        {
            return length;
        }
        std::memcpy(destination + length, encoded, size);
        return length + size;
    }

    // UTF-16BE text of Latin characters starts with a zero high byte; Latin-1 text never does.
    inline bool LooksLikeUtf16(const uint8_t* source, size_t length)
    {
        return length >= 2 && source[0] == 0x00 && source[1] != 0x00;
    }

    // Converts to NUL-terminated UTF-8, stopping at the first NUL character and dropping
    // control characters and trailing padding. A character that does not fit is dropped.
    template<size_t Capacity>
    void Set(char (&destination)[Capacity], const uint8_t* source, size_t length, Encoding encoding = Encoding::Latin1)
    {
        if (encoding == Encoding::Detect)
        {
            encoding = LooksLikeUtf16(source, length) ? Encoding::Utf16Be : Encoding::Latin1;
        }
        size_t written = 0;
        const size_t step = encoding == Encoding::Utf16Be ? 2 : 1;
        for (size_t i = 0; i + step <= length; i += step)
        {
            const uint16_t codePoint = step == 2 ? static_cast<uint16_t>((source[i] << 8) | source[i + 1]) : source[i];
            if (codePoint == 0)
            {
                break;
            }
            if (codePoint < 0x20 || (codePoint >= 0x7F && codePoint < 0xA0) || (codePoint >= 0xD800 && codePoint < 0xE000))
            {
                continue;
            }
            written = AppendUtf8(destination, Capacity, written, codePoint);
        }
        while (written > 0 && destination[written - 1] == ' ')
        {
            --written;
        }
        destination[written] = '\0';
    }

    template<size_t Capacity>
    void Clear(char (&destination)[Capacity])
    {
        destination[0] = '\0';
    }

    // Splits a field holding several strings separated by NUL padding (fixed-width or
    // terminated). Returns false when no further non-empty string is left.
    inline bool NextString(const uint8_t*& cursor, const uint8_t* end, const uint8_t*& start, size_t& length)
    {
        while (cursor < end && *cursor == 0x00)
        {
            ++cursor;
        }
        if (cursor >= end)
        {
            return false;
        }
        start = cursor;
        while (cursor < end && *cursor != 0x00)
        {
            ++cursor;
        }
        length = static_cast<size_t>(cursor - start);
        return true;
    }
}
