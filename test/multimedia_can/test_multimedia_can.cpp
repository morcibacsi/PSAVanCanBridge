#include <cassert>
#include <cstring>
#include <initializer_list>
#include <vector>

#include "Protocol/AEE2004/AEE2004ComfortBus.hpp"
#include "Protocol/AEE2010/AEE2010ComfortBus.hpp"
#include "Helpers/MessageHandlerTupleTemplates.hpp"

using Snapshot = MultimediaSnapshot;

static BusMessage Frame(uint32_t id, std::initializer_list<uint8_t> bytes)
{
    BusMessage message{};
    message.id = id;
    message.dataLength = static_cast<uint8_t>(bytes.size());
    std::memcpy(message.data, bytes.begin(), bytes.size());
    return message;
}

// Splits a payload into ISO-TP frames the way the head unit sends it (no padding on the last CF).
static std::vector<BusMessage> Segment(uint32_t id, const std::vector<uint8_t>& payload)
{
    std::vector<BusMessage> frames;
    BusMessage frame{};
    frame.id = id;
    if (payload.size() <= 7)
    {
        frame.data[0] = static_cast<uint8_t>(payload.size());
        std::memcpy(frame.data + 1, payload.data(), payload.size());
        frame.dataLength = static_cast<uint8_t>(payload.size() + 1);
        frames.push_back(frame);
        return frames;
    }
    frame.data[0] = static_cast<uint8_t>(0x10 | (payload.size() >> 8));
    frame.data[1] = static_cast<uint8_t>(payload.size());
    std::memcpy(frame.data + 2, payload.data(), 6);
    frame.dataLength = 8;
    frames.push_back(frame);
    size_t offset = 6;
    uint8_t sequence = 1;
    while (offset < payload.size())
    {
        const size_t chunk = payload.size() - offset < 7 ? payload.size() - offset : 7;
        BusMessage next{};
        next.id = id;
        next.data[0] = static_cast<uint8_t>(0x20 | sequence);
        std::memcpy(next.data + 1, payload.data() + offset, chunk);
        next.dataLength = static_cast<uint8_t>(chunk + 1);
        frames.push_back(next);
        offset += chunk;
        sequence = (sequence + 1) & 0x0F;
    }
    return frames;
}

static std::vector<uint8_t> Text(std::vector<uint8_t> payload, const char* text, size_t width)
{
    const size_t length = std::strlen(text);
    for (size_t i = 0; i < width; ++i)
    {
        payload.push_back(i < length ? static_cast<uint8_t>(text[i]) : 0x00);
    }
    return payload;
}

// The handler tuples exactly as the comfort buses hold them.
using Handlers2004 = decltype(AEE2004ComfortBus::handlers);
using Handlers2010 = decltype(AEE2010ComfortBus::handlers);

template<typename Handlers>
static void Feed(Handlers& handlers, CarState& state, const std::vector<BusMessage>& frames)
{
    for (const auto& frame : frames)
    {
        state.CurrenTime += 5;
        processHandlersTuple(handlers, &state, frame);
    }
}

template<typename Handlers>
static void Feed(Handlers& handlers, CarState& state, const BusMessage& frame)
{
    Feed(handlers, state, std::vector<BusMessage>{ frame });
}

static Snapshot Read(CarState& state)
{
    Snapshot snapshot;
    assert(state.Multimedia.Read(snapshot));
    return snapshot;
}

static void TestReassembler()
{
    IsoTpReassembler<16> transport;
    std::vector<uint8_t> payload;
    for (uint8_t i = 0; i < 20; ++i)
    {
        payload.push_back(i);
    }
    auto frames = Segment(0x0A4, payload);
    assert(frames.size() == 3);
    assert(!transport.Feed(frames[0], 0));
    assert(!transport.Feed(Frame(0x09F, { 0x30, 0x00, 0x00 }), 1)); // flow control from the display
    assert(!transport.Feed(frames[1], 2));
    assert(transport.Feed(frames[2], 3));
    assert(transport.Length() == 16); // truncated to capacity
    assert(transport.Data()[0] == 0 && transport.Data()[15] == 15);

    // A missing consecutive frame drops the transfer instead of joining two messages.
    assert(!transport.Feed(frames[0], 10));
    assert(!transport.Feed(frames[2], 11));
    assert(!transport.Feed(frames[1], 12));

    // A stale transfer times out.
    assert(!transport.Feed(frames[0], 100));
    assert(!transport.Feed(frames[1], 2000));
    assert(!transport.Feed(frames[2], 2001));

    assert(transport.Feed(Frame(0x0A4, { 0x03, 0xAA, 0xBB, 0xCC }), 3000));
    assert(transport.Length() == 3 && transport.Data()[2] == 0xCC);
}

static void TestText()
{
    char text[8];
    const uint8_t latin[] = { 'C', 'a', 'f', 0xE9, ' ', ' ' };
    MultimediaText::Set(text, latin, sizeof(latin));
    assert(std::strcmp(text, "Caf\xC3\xA9") == 0);
    const uint8_t wide[] = { 0x00, 'H', 0x00, 'i', 0x00, 0x00, 0x00, 'x' };
    MultimediaText::Set(text, wide, sizeof(wide), MultimediaText::Encoding::Detect);
    assert(std::strcmp(text, "Hi") == 0);
    // ID3 tags are UTF-8; the radio's byte limit can cut the last character in half.
    char tagText[16];
    const uint8_t utf8[] = { 'd', 'i', 0xC3, 0xB3, 'f', 0xC3 };
    MultimediaText::Set(tagText, utf8, sizeof(utf8));
    assert(std::strcmp(tagText, "di\xC3\xB3" "f") == 0);
    const uint8_t cutAtTerminator[] = { 'f', 0xC3, 0x00, 'x' };
    MultimediaText::Set(tagText, cutAtTerminator, sizeof(cutAtTerminator));
    assert(std::strcmp(tagText, "f") == 0);
    const uint8_t latinAccents[] = { 0xE1, 'r', 'v', 0xED, 'z' };
    MultimediaText::Set(tagText, latinAccents, sizeof(latinAccents));
    assert(std::strcmp(tagText, "\xC3\xA1rv\xC3\xADz") == 0);
    const uint8_t fits[] = { 'a', 'b', 'c', 'd', 'e', 'f', 0xC3, 0xB3, 'x' };
    MultimediaText::Set(text, fits, sizeof(fits));
    assert(std::strcmp(text, "abcdef") == 0); // A character that does not fit ends the text.
    const uint8_t longText[] = { 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j' };
    MultimediaText::Set(text, longText, sizeof(longText));
    assert(std::strcmp(text, "abcdefg") == 0);
}

static void TestAee2004()
{
    CarState state;
    state.DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2004);
    state.CurrenTime = 1000;
    static Handlers2004 bus;

    // Radio on, tuner selected, then volume, tuner and station name.
    Feed(bus, state, Frame(0x165, { 0x80, 0x80, 0x10, 0x00 }));
    Feed(bus, state, Frame(0x1A5, { 0x0C }));
    // FM1, preset 3, 760 steps -> 88.0 MHz.
    Feed(bus, state, Frame(0x225, { 0x00, 0x30, 0x10, 0x02, 0xF8 }));
    Feed(bus, state, Frame(0x2A5, { 'R', 'A', 'D', 'I', 'O', ' ', '1', ' ' }));
    // RDS on but not received (as logged on an RD45), TA on and available, TA playing.
    Feed(bus, state, Frame(0x265, { 0x96, 0x00, 0x00, 0x0A }));
    Snapshot data = Read(state);
    assert(data.Power && data.ActiveSource == Snapshot::Source::Tuner && data.Volume == 12);
    assert(data.TunerBand == Snapshot::Band::Fm1 && data.Preset == 3);
    assert(data.FrequencySteps == 760 && data.FrequencyKhz == 88000);
    assert(std::strcmp(data.StationName, "RADIO 1") == 0);
    assert(data.TrafficAnnouncements && data.TrafficAnnouncementActive && data.ProgrammeType == 10);
    assert(data.HasRds && !data.RdsAvailable && data.TrafficAvailable);
    Feed(bus, state, Frame(0x265, { 0xA0, 0x00, 0x00, 0x0A }));
    assert(Read(state).HasRds && Read(state).RdsAvailable && !Read(state).TrafficAnnouncements);

    // Radio text follows the same 4-byte header as CD text.
    Feed(bus, state, Segment(0x0A4, Text({ 0x10, 0x00, 0x00, 0x00 }, "Demo radio text", 64)));
    assert(std::strcmp(Read(state).RadioText, "Demo radio text") == 0);

    // CD text arrives as an ISO-TP transfer: track artist/title.
    Feed(bus, state, Frame(0x165, { 0x80, 0xC0, 0x20, 0x00 }));
    Feed(bus, state, Frame(0x325, { 0x00, 0x03, 0x00 }));
    Feed(bus, state, Frame(0x3A5, { 0x04, 0x03, 0x2A, 0x01, 0x05, 0x00 }));
    Feed(bus, state, Segment(0x0A4, Text(Text({ 0x20, 40, 0x58, 0x04 }, "Artist", 20), "Song title", 20)));
    data = Read(state);
    assert(data.ActiveSource == Snapshot::Source::Cd && data.Playback == Snapshot::PlayState::Playing);
    assert(data.TrackNumber == 4 && data.DurationSeconds == 222 && data.ElapsedSeconds == 65);
    assert(std::strcmp(data.Artist, "Artist") == 0 && std::strcmp(data.Title, "Song title") == 0);

    // Changing source drops the previous track details; USB ID3 tag through 0x2E3.
    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x60, 0x00 }));
    data = Read(state);
    assert(data.ActiveSource == Snapshot::Source::Usb && data.Title[0] == '\0' && data.TrackNumber == Snapshot::UnknownWord);
    std::vector<uint8_t> tag = { 0x63 };
    tag = Text(tag, "USB title", 10);
    tag = Text(tag, "USB artist", 11);
    Feed(bus, state, Segment(0x2E3, tag));
    Feed(bus, state, Frame(0x363, { 0x00, 0x07, 0x00, 0x0C, 0x00, 0x00, 0x14, 0x02 }));
    data = Read(state);
    assert(std::strcmp(data.Artist, "USB artist") == 0 && std::strcmp(data.Title, "USB title") == 0);
    assert(data.TrackNumber == 7 && data.TrackCount == 12 && data.ElapsedSeconds == 125);

    // 0x323 reports both players; only the selected source's state counts.
    Feed(bus, state, Frame(0x323, { 0x00, 0x00, 0x20, 0x00, 0x02, 0x01, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Playing);
    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x70, 0x02 }));
    Feed(bus, state, Frame(0x323, { 0x00, 0x00, 0x20, 0x00, 0x00, 0x01, 0x00 }));
    assert(Read(state).ActiveSource == Snapshot::Source::Bluetooth && Read(state).Playback == Snapshot::PlayState::Paused);
    Feed(bus, state, Frame(0x323, { 0x00, 0x00, 0x20, 0x00, 0x00, 0x02, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Playing);
    Feed(bus, state, Frame(0x323, { 0x00, 0x00, 0x20, 0x00, 0x00, 0x06, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Unknown);

    // Streaming mode names the phone; it survives a source change and clears on disconnect.
    Feed(bus, state, Segment(0x123, Text({ 0x41 }, "Demo phone", 20)));
    assert(std::strcmp(Read(state).StreamingDevice, "Demo phone") == 0);
    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x10, 0x00 }));
    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x60, 0x00 }));
    assert(std::strcmp(Read(state).StreamingDevice, "Demo phone") == 0);
    Feed(bus, state, Segment(0x123, Text({ 0x44 }, "", 20)));
    assert(Read(state).StreamingDevice[0] == '\0');

    // KML: phone connected, then an incoming call as captured: type 2 ringing with only the
    // number, then answered with the name in the first slot and the number in the second.
    Feed(bus, state, Frame(0x1A3, { 0x80, 0x00, 0x50, 0x40, 0x00, 0x00, 0x00 }));
    Feed(bus, state, Segment(0x123, Text({ 0x10, 0x8D, 0x00 }, "+3600000000", 20)));
    data = Read(state);
    assert(data.PhoneConnected && data.PhoneSignal == 80 && data.PhoneBattery == 64);
    assert(data.CallState == Snapshot::Call::Incoming && data.CallCount == 1 && std::strcmp(data.Caller, "+3600000000") == 0);
    Feed(bus, state, Segment(0x123, Text(Text({ 0x10, 0x93, 0x00 }, "John", 20), "+3600000000", 20)));
    Feed(bus, state, Frame(0x223, { 0x00, 0x08, 0x50, 0x00, 0x00, 0x00 }));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::Active && data.CallDurationSeconds == 140);
    assert(std::strcmp(data.Caller, "John") == 0);
    // Type 1 is a call the phone dials.
    Feed(bus, state, Segment(0x123, Text({ 0x10, 0x4E, 0x00 }, "John", 20)));
    assert(Read(state).CallState == Snapshot::Call::Outgoing);
    Feed(bus, state, Segment(0x123, Text({ 0x10, 0x00, 0x00 }, "", 20)));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::None && data.CallCount == 0 && data.Caller[0] == '\0');

    // Operator mode: the operator fills the first text slot, the phone name the second.
    Feed(bus, state, Segment(0x123, Text(Text({ 0x20, 0xC0 }, "Demo operator", 20), "Demo phone", 20)));
    assert(std::strcmp(Read(state).PhoneOperator, "Demo operator") == 0);
    Feed(bus, state, Segment(0x123, Text({ 0x20, 0x40 }, "Demo phone", 20)));
    assert(Read(state).PhoneOperator[0] == '\0');

    // The RD45 reports 0-4 levels; other radios report a percentage.
    state.RADIO_TYPE = CarState::RADIO_TYPE_RD45;
    Feed(bus, state, Segment(0x123, Text({ 0x20, 0x80 }, "Demo operator", 20)));
    Feed(bus, state, Frame(0x1A3, { 0x80, 0x00, 0x04, 0x02, 0xF0, 0x09, 0x70 }));
    data = Read(state);
    assert(data.PhoneSignal == 100 && data.PhoneBattery == 50 && data.PhoneOperator[0] != '\0');
    Feed(bus, state, Frame(0x1A3, { 0x80, 0x00, 0x05, 0xFF, 0xF0, 0x09, 0x70 }));
    data = Read(state);
    assert(data.PhoneSignal == Snapshot::UnknownByte && data.PhoneBattery == Snapshot::UnknownByte);
    // A phone that disconnects takes its operator with it.
    Feed(bus, state, Frame(0x1A3, { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 }));
    assert(Read(state).PhoneOperator[0] == '\0');
    state.RADIO_TYPE = 1;

    // Frames of a source-side AEE2004 bus never reach the multimedia state.
    CarState source;
    source.DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
    static Handlers2004 sourceBus;
    Feed(sourceBus, source, Frame(0x1A5, { 0x0C }));
    assert(Read(source).Volume == Snapshot::UnknownByte);
}

static void TestAee2010Nac()
{
    CarState state;
    state.DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
    state.RADIO_TYPE = CarState::RADIO_TYPE_NAC;
    state.CurrenTime = 1000;
    static Handlers2010 bus;

    // Radio export: FM2, preset 5, TA playing, UTF-16BE station text.
    std::vector<uint8_t> radio = { 0x00, 0x0A, 0x52, 0xF8 };
    for (char c : std::vector<char>{ 'N', 'e', 'w', 's', ' ', 'F', 'M' })
    {
        radio.push_back(0x00);
        radio.push_back(static_cast<uint8_t>(c));
    }
    Feed(bus, state, Segment(0x328, radio));
    Snapshot data = Read(state);
    assert(data.ActiveSource == Snapshot::Source::Tuner && data.TunerBand == Snapshot::Band::Fm2);
    assert(data.Preset == 5 && data.TrafficAnnouncementActive && data.FrequencyKhz == 88000);
    assert(std::strcmp(data.StationName, "News FM") == 0);

    // RAD frames are ignored for the NAC, which reports through the export instead.
    Feed(bus, state, Frame(0x225, { 0x00, 0x20, 0x00 }));
    assert(Read(state).TunerBand == Snapshot::Band::Fm2);

    // DAB from a NAC capture: station and ensemble, then the station lost without reception.
    std::vector<uint8_t> dab = { 0x02, 0x83, 0x04, 0x4F };
    dab = Text(Text(dab, "KISS", 5), "D1 National", 11);
    Feed(bus, state, Segment(0x328, dab));
    data = Read(state);
    assert(data.TunerBand == Snapshot::Band::Dab && data.Tuner == Snapshot::TunerState::Seeking);
    assert(std::strcmp(data.StationName, "KISS") == 0 && std::strcmp(data.Ensemble, "D1 National") == 0);
    std::vector<uint8_t> lost = { 0x06, 0x03, 0x04, 0x4F, 0x00, 0x00 };
    lost = Text(lost, "D1 National", 11);
    Feed(bus, state, Segment(0x328, lost));
    data = Read(state);
    assert(data.Tuner == Snapshot::TunerState::NoReception && !data.StationName[0]);
    assert(std::strcmp(data.Ensemble, "D1 National") == 0);
    // FM has no ensemble.
    Feed(bus, state, Segment(0x328, Text({ 0x00, 0x01, 0x04, 0x06 }, "FM ONE", 7)));
    data = Read(state);
    assert(data.Tuner == Snapshot::TunerState::Idle && std::strcmp(data.StationName, "FM ONE") == 0 && !data.Ensemble[0]);

    // Media export: Bluetooth streaming, track 3 of 10.
    std::vector<uint8_t> media = { 0x28, 0x00, 0x00, 0x03, 0x00, 0x0A };
    for (char c : std::vector<char>{ 'T', 'r', 'a', 'c', 'k' })
    {
        media.push_back(0x00);
        media.push_back(static_cast<uint8_t>(c));
    }
    Feed(bus, state, Segment(0x328, media));
    data = Read(state);
    assert(data.ActiveSource == Snapshot::Source::Bluetooth && data.TrackNumber == 3 && data.TrackCount == 10);
    assert(std::strcmp(data.Title, "Track") == 0);

    // A call as a NAC capture sends it: the background source is re-sent just before the phone
    // export when it rings and again when it is answered, and only the phone export without
    // calls ends it.
    std::vector<uint8_t> phone = { 0x10, 0x05, 0x00, 'A', 0x00, 'n', 0x00, 'n', 0x00, 'a' };
    Feed(bus, state, Segment(0x328, phone));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::Active && data.CallCount == 1 && std::strcmp(data.Caller, "Anna") == 0);
    assert(data.ActiveSource == Snapshot::Source::Bluetooth);
    Feed(bus, state, Segment(0x328, media));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::Active && data.CallCount == 1 && std::strcmp(data.Caller, "Anna") == 0);
    Feed(bus, state, Segment(0x328, phone));
    assert(Read(state).CallState == Snapshot::Call::Active);
    Feed(bus, state, Segment(0x328, { 0x10, 0x00, 0x20 }));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::None && data.CallCount == 0 && !data.Caller[0]);
    Feed(bus, state, Segment(0x328, media));
    assert(Read(state).CallState == Snapshot::Call::None);

    Feed(bus, state, Frame(0x2A9, { 0x32, 0x46, 0x10 }));
    Feed(bus, state, Frame(0x1A5, { 0x14 }));
    data = Read(state);
    assert(data.PhoneBattery == 50 && data.PhoneSignal == 70 && data.Volume == 20);
}

static void TestAee2010Radio()
{
    CarState state;
    state.DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
    state.RADIO_TYPE = 3;
    state.CurrenTime = 1000;
    static Handlers2010 bus;

    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x60, 0x00, 0x00 }));
    Feed(bus, state, Frame(0x3A5, { 0x00, 0x02, 0x01, 0x0A, 0x40, 0x00, 0x09, 0x00 }));
    // Album, title, artist: the order an RD45 sends them.
    std::vector<uint8_t> text = { 0x20, 0x07 };
    text = Text(text, "Album", 6);
    text = Text(text, "Title", 6);
    text = Text(text, "Band", 5);
    Feed(bus, state, Segment(0x0A4, text));
    Snapshot data = Read(state);
    assert(data.ActiveSource == Snapshot::Source::Usb && data.TrackNumber == 2 && data.TrackCount == 9);
    assert(data.ElapsedSeconds == 70);
    assert(std::strcmp(data.Artist, "Band") == 0 && std::strcmp(data.Title, "Title") == 0 &&
        std::strcmp(data.Album, "Album") == 0);
    // Title and artist only.
    text = Text(Text({ 0x20, 0x03 }, "Mix", 4), "-", 2);
    Feed(bus, state, Segment(0x0A4, text));
    assert(std::strcmp(Read(state).Title, "Mix") == 0 && std::strcmp(Read(state).Artist, "-") == 0 && !Read(state).Album[0]);

    // 0x325 byte 2: USB player in bits 3-5, Bluetooth in bits 0-2, for the selected source.
    Feed(bus, state, Frame(0x325, { 0x00, 0x12, 0x00, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Playing);
    Feed(bus, state, Frame(0x165, { 0x80, 0x84, 0x70, 0x00, 0x00 }));
    Feed(bus, state, Frame(0x325, { 0x00, 0x2A, 0x00, 0x00 }));
    assert(Read(state).ActiveSource == Snapshot::Source::Bluetooth && Read(state).Playback == Snapshot::PlayState::Playing);
    Feed(bus, state, Frame(0x325, { 0x00, 0x29, 0x00, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Paused);
    Feed(bus, state, Frame(0x325, { 0x00, 0x28, 0x00, 0x00 }));
    assert(Read(state).Playback == Snapshot::PlayState::Stopped);

    // Wireless connection status names the phone and the operator, as an RD45 sends it.
    text = Text(Text(Text({ 0x28, 0x18 }, "Demo phone", 11), "Demo operator", 14), "Demo phone", 11);
    Feed(bus, state, Segment(0x123, text));
    data = Read(state);
    assert(std::strcmp(data.StreamingDevice, "Demo phone") == 0 && std::strcmp(data.PhoneOperator, "Demo operator") == 0);
    Feed(bus, state, Segment(0x123, std::vector<uint8_t>{ 0x20, 0x00 }));
    assert(!Read(state).StreamingDevice[0] && !Read(state).PhoneOperator[0]);

    // Connected but not streaming: one string only, which still names the phone.
    Feed(bus, state, Segment(0x123, Text({ 0x2A, 0x20 }, "Demo phone", 11)));
    assert(std::strcmp(Read(state).StreamingDevice, "Demo phone") == 0 && Read(state).PhoneConnected);
    // A disconnected Bluetooth player means no phone: its name and operator go.
    Feed(bus, state, Frame(0x325, { 0x00, 0x2D, 0x00, 0x00 }));
    data = Read(state);
    assert(data.HasPhoneConnection && !data.PhoneConnected && !data.StreamingDevice[0]);
    Feed(bus, state, Frame(0x325, { 0x00, 0x28, 0x00, 0x00 }));
    assert(Read(state).PhoneConnected);

    // Incoming call with the caller number, then answered.
    std::vector<uint8_t> call = Text({ 0x14, 0x40 }, "0123456", 8);
    Feed(bus, state, Segment(0x123, call));
    data = Read(state);
    assert(data.CallState == Snapshot::Call::Incoming && std::strcmp(data.Caller, "0123456") == 0);
    call[0] = 0x16;
    Feed(bus, state, Segment(0x123, call));
    assert(Read(state).CallState == Snapshot::Call::Active);
}

int main()
{
    TestReassembler();
    TestText();
    TestAee2004();
    TestAee2010Nac();
    TestAee2010Radio();
}
