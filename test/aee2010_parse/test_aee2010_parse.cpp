// Round trip of the AEE2010 car frames: Parse() must be the exact inverse of
// Generate() for every bit Generate() takes from the car state.
//
// For each handler: random frame bytes -> Parse() into a fresh CarState ->
// Generate() -> the data bits must come back unchanged. Each handler lists
// its data bits per byte; the rest are constants, counters, checksums or
// copies of other bytes, which Generate() sets itself.
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <functional>
#include <random>
#include <vector>

#include "Protocol/AEE2010/AEE2010ComfortBus.hpp"
#include "Helpers/CarStateFields.hpp"

static int failures = 0;

static void Fail(const char* name, const BusMessage& in, const BusMessage& out, int index)
{
    if (failures++ > 20)
    {
        return;
    }
    std::printf("FAIL %s: byte %d\n  in :", name, index);
    for (int i = 0; i < in.dataLength; i++) std::printf(" %02X", in.data[i]);
    std::printf("\n  out:");
    for (int i = 0; i < out.dataLength; i++) std::printf(" %02X", out.data[i]);
    std::printf("\n");
}

// masks: the data bits of each byte (bits Generate() fills from the car state).
template <typename Handler>
static void RoundTrip(const char* name, std::vector<uint8_t> masks,
                      std::function<void(CarState&)> setup = nullptr,
                      std::function<bool(BusMessage&)> prepare = nullptr)
{
    std::mt19937 rng(0xC0FFEE ^ Handler::MessageId);
    Handler probe;
    CarState empty{};
    const BusMessage shape = probe.Generate(&empty);
    if (shape.id != Handler::MessageId || shape.dataLength != masks.size())
    {
        std::printf("FAIL %s: id %X length %u, the test expects %zu bytes\n", name,
                    unsigned(shape.id), unsigned(shape.dataLength), masks.size());
        failures++;
        return;
    }
    for (int round = 0; round < 2000; round++)
    {
        BusMessage in = shape;
        for (int i = 0; i < in.dataLength; i++)
        {
            // edge values often, random ones otherwise
            const unsigned r = rng();
            in.data[i] = (r % 8 == 0) ? 0x00 : (r % 8 == 1) ? 0xFF : static_cast<uint8_t>(r >> 8);
        }
        // prepare: puts enum fields to values Generate() can send; false skips the frame
        if (prepare && !prepare(in))
        {
            continue;
        }
        Handler handler;
        CarState state{};
        if (setup)
        {
            setup(state);
        }
        handler.Parse(&state, in);
        const BusMessage out = handler.Generate(&state);
        for (int i = 0; i < in.dataLength; i++)
        {
            if ((in.data[i] & masks[i]) != (out.data[i] & masks[i]))
            {
                Fail(name, in, out, i);
                break;
            }
        }
    }

    // A frame too short to hold the data leaves the state alone.
    Handler handler;
    CarState before{}, after{};
    if (setup)
    {
        setup(before);
        setup(after);
    }
    BusMessage tiny = shape;
    tiny.dataLength = 1;
    std::memset(tiny.data, 0xA5, sizeof tiny.data);
    handler.Parse(&after, tiny);
    const BusMessage a = handler.Generate(&before), b = handler.Generate(&after);
    for (size_t i = 0; i < masks.size(); i++)
    {
        if ((a.data[i] & masks[i]) != (b.data[i] & masks[i]))
        {
            std::printf("FAIL %s: a 1-byte frame changed the state (byte %zu)\n", name, i);
            failures++;
            break;
        }
    }
}

// 0x1A1: the doors pop-up also gives the doors, bonnet and fuel flap included.
static void DoorsPopup()
{
    MessageHandler_1A1_2010 handler;
    CarState state{};
    BusMessage m{};
    m.id = 0x1A1;
    m.dataLength = 8;
    m.data[0] = CAN_POPUP_MSG_SHOW_CATEGORY1;
    m.data[1] = CAN_POPUP_MSG_DOORS_BOOT_BONNET_REAR_SCREEN_AND_FUEL_TANK_OPEN_2;
    CanDisplayDoorStatus1Struct doors{};
    doors.data.is_rear_right_open = 1;
    doors.data.is_bonnet_open = 1;
    m.data[3] = doors.asByte;
    CanDisplayDoorStatus2Struct doors2{};
    doors2.data.is_fuel_flap_open = 1;
    m.data[4] = doors2.asByte;
    handler.Parse(&state, m);
    if (!state.DoorStatus.data.rear_right_door_open || !state.DoorStatus.data.hood_open ||
        !state.DoorStatus.data.fuel_flap_open || state.DoorStatus.data.front_left_door_open)
    {
        std::printf("FAIL 1A1: doors from the doors pop-up\n");
        failures++;
    }
}

// 0x120 sends its three blocks in turn: each block is parsed, then generated in its turn.
// A bit counts as carried when Generate() sends that very AlertHistory bit there
// (some frame bits repeat another alert, e.g. block 3 byte 7 bit 3).
static void AlertBlocks()
{
    uint8_t carried[3][8] = {};
    for (int b = 0; b < 3; b++)
    {
        for (int bit = 8; bit < 64; bit++)
        {
            CarState one{};
            const uint64_t value = 1ULL << bit;
            (b == 0 ? one.AlertHistory1.asUint64 : b == 1 ? one.AlertHistory2.asUint64 : one.AlertHistory3.asUint64) = value;
            MessageHandler_120_2010 generator;
            BusMessage out{};
            for (int turn = 0; turn <= b; turn++)
            {
                out = generator.Generate(&one);
            }
            if (out.data[bit / 8] & (1 << (bit % 8)))
            {
                carried[b][bit / 8] |= static_cast<uint8_t>(1 << (bit % 8));
            }
        }
    }
    std::mt19937 rng(0x120);
    for (int round = 0; round < 1000; round++)
    {
        MessageHandler_120_2010 handler;
        CarState state{};
        BusMessage blocks[3];
        for (int b = 0; b < 3; b++)
        {
            blocks[b] = handler.Generate(&state);  // the shape and status byte of block b + 1
            for (int i = 1; i < 8; i++)
            {
                blocks[b].data[i] = static_cast<uint8_t>(rng());
            }
        }
        MessageHandler_120_2010 parser;
        for (const BusMessage& block : blocks)
        {
            parser.Parse(&state, block);
        }
        MessageHandler_120_2010 generator;
        for (int b = 0; b < 3; b++)
        {
            const BusMessage out = generator.Generate(&state);
            for (int i = 0; i < 8; i++)
            {
                if ((out.data[i] & carried[b][i]) != (blocks[b].data[i] & carried[b][i]))
                {
                    Fail("120", blocks[b], out, i);
                    return;
                }
            }
        }
    }
}

// The field table (Helpers/CarStateFields.hpp) without cJSON: unique names, setters
// that the getters read back, and parsed frames visible under their JSON names.
static uint64_t FieldValue(const CarState& s, const char* name)
{
    for (const auto& field : CarStateFields::FIELDS)
    {
        if (std::strcmp(field.name, name) == 0)
        {
            return field.get(s);
        }
    }
    std::printf("FAIL fields: no field %s\n", name);
    failures++;
    return 0;
}

static void FieldsTable()
{
    const size_t count = sizeof(CarStateFields::FIELDS) / sizeof(CarStateFields::FIELDS[0]);
    for (size_t i = 0; i < count; i++)
    {
        for (size_t j = i + 1; j < count; j++)
        {
            if (std::strcmp(CarStateFields::FIELDS[i].name, CarStateFields::FIELDS[j].name) == 0)
            {
                std::printf("FAIL fields: %s twice\n", CarStateFields::FIELDS[i].name);
                failures++;
            }
        }
        const auto& field = CarStateFields::FIELDS[i];
        if (field.set != nullptr)
        {
            CarState s{};
            field.set(s, 1);
            if (field.get(s) != 1)
            {
                std::printf("FAIL fields: %s doesn't read back its setter\n", field.name);
                failures++;
            }
        }
    }
    MessageHandler_0B6_2010 handler;
    CarState s{};
    BusMessage m{};
    m.id = 0x0B6;
    m.dataLength = 8;
    const uint8_t bytes[8] = {0x0C, 0x80, 0x1F, 0x40, 0, 0, 0, 0xD0};  // 3200 rpm, 80.00 km/h
    std::memcpy(m.data, bytes, 8);
    handler.Parse(&s, m);
    if (FieldValue(s, "Rpm") != 0x0C80 || FieldValue(s, "Speed") != 0x1F40)
    {
        std::printf("FAIL fields: 0B6 Rpm %llx Speed %llx\n", (unsigned long long)FieldValue(s, "Rpm"),
                    (unsigned long long)FieldValue(s, "Speed"));
        failures++;
    }
}

int main()
{
    RoundTrip<MessageHandler_0B6_2010>("0B6", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x00});
    RoundTrip<MessageHandler_0F6_2010>("0F6", {0x1F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x00, 0xC3},
        [](CarState& s) { s.USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = 1; });
    RoundTrip<MessageHandler_161_2010>("161", {0x00, 0x00, 0xFF, 0xFF, 0xFE, 0x00, 0xFF});
    RoundTrip<MessageHandler_221_2010>("221", {0xC9, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_2A1_2010>("2A1", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_261_2010>("261", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_228_2010>("228", {0xFF, 0xFF, 0xFC, 0x00, 0x00, 0x00, 0x00, 0x00});
    RoundTrip<MessageHandler_3E7_2010>("3E7", {0xBC, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_227_2010>("227", {0xFF, 0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00, 0x00});
    RoundTrip<MessageHandler_10B_2010>("10B", {0xFF, 0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00});
    RoundTrip<MessageHandler_0E6_2010>("0E6", {0x27, 0xFF, 0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00}, nullptr,
        // both wheel counters 0xFFFF: Generate() sends DistanceForCMB instead
        [](BusMessage& m) { return !(m.data[1] == 0xFF && m.data[2] == 0xFF && m.data[3] == 0xFF && m.data[4] == 0xFF); });

    RoundTrip<MessageHandler_336_2010>("336", {0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_3B6_2010>("3B6", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_2B6_2010>("2B6", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF});
    RoundTrip<MessageHandler_350_2010>("350", {0x0C, 0xFF, 0xFF, 0x5F, 0x1F, 0x0F, 0xF0, 0x00}, nullptr,
        [](BusMessage& m) {
            m.data[0] = static_cast<uint8_t>((m.data[0] & ~0x0C) | ((m.data[0] & 0x08) ? 0x08 : 0x00));  // ac_request 0 or 0b10
            if ((m.data[5] & 0x0F) == 0)
            {
                m.data[5] |= 0x01;  // Generate() never sends fan speed 0
            }
            return true;
        });
    RoundTrip<MessageHandler_0E1_2010>("0E1", {0xFF, 0xF0, 0xFF, 0xFC, 0xFC, 0xFE, 0xFE});
    RoundTrip<MessageHandler_128_2010>("128", {0xFF, 0xFF, 0xFF, 0xFF, 0xB7, 0xFF, 0xFF, 0x3F},
        [](CarState& s) { s.USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = 1; });  // byte 5 bit 6: any door open, not read back

    RoundTrip<MessageHandler_168_2010>("168", {0xFF, 0xFE, 0x0F, 0xFE, 0xDF, 0x00, 0x9E, 0x00},
        [](CarState& s) { s.USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = 1; });

    RoundTrip<MessageHandler_1A1_2010>("1A1", {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF},
        [](CarState& s) { s.GENERATE_POPUP_FOR_DOOR_STATUS = 0; });
    DoorsPopup();
    AlertBlocks();
    FieldsTable();
    if (failures)
    {
        std::printf("%d AEE2010 parse check(s) failed\n", failures);
        return 1;
    }
    std::printf("AEE2010 parse round trips passed\n");
    return 0;
}
