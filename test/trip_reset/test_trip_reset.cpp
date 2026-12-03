// Trip computer reset on a source bus whose display the bridge emulates
// (EMULATE_DISPLAY_ON_SOURCE). AEE2004: a long press of the right stalk button (0x221), or a
// request of an AEE2010 head unit (0x1A9), becomes a 0x167 reset request. AEE2001: the head
// unit's request becomes a 0x5E4 reset request. Run with python test/trip_reset/run_tests.py.
#include <cstdio>
#include <cstring>
#include <deque>
#include <vector>

#include "Application/BridgeRuntime.hpp"
#include "Protocol/AEE2001/AEE2001ComfortBus.hpp"
#include "Protocol/AEE2004/AEE2004ComfortBus.hpp"
#include "Protocol/AEE2010/AEE2010ComfortBus.hpp"

static int failures = 0;
static void Check(bool ok, const char* what)
{
    if (!ok)
    {
        std::printf("FAIL: %s\n", what);
        failures++;
    }
}

struct SentFrame
{
    uint64_t time;
    BusMessage message;
};

class RecordingTransport : public ITransportLayer
{
public:
    explicit RecordingTransport(CarState* carState) : _carState(carState) {}
    std::string Name() override { return "test"; }
    uint8_t SendMessage(const BusMessage& message, bool = false) override
    {
        if (message.id == 0x167)
        {
            sent.push_back({ _carState->CurrenTime, message });
        }
        return 0;
    }
    bool ReceiveMessage(BusMessage&) override { return false; }
    bool IsBusAvailable() override { return true; }
    void SetLoggerFunction(const uint8_t, void (*)(const uint8_t, const uint8_t, const BusMessage&)) override {}

    std::vector<SentFrame> sent;

private:
    CarState* _carState;
};

class NullConfigStore : public IConfigStore
{
public:
    void Write() override {}
};

static void IgnoreImmediateSignal(ImmediateSignal) {}

// One bridge with an AEE2004 source bus, driven in 10 ms steps like the source output task.
struct Bench
{
    CarState* state = new CarState{};
    RecordingTransport transport{ state };
    MessageScheduler scheduler;
    NullConfigStore config;
    AEE2004ComfortBus* bus = new AEE2004ComfortBus(state, &transport, &scheduler, &config);
    uint64_t now = 100000;

    Bench(bool emulateDisplay, uint8_t ignition)
    {
        bus->RegisterMessageHandlers(IgnoreImmediateSignal);
        state->SOURCE_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2004);
        state->DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
        state->EMULATE_DISPLAY_ON_SOURCE = emulateDisplay;
        state->Ignition = ignition;
        state->CurrenTime = now;
    }
    ~Bench()
    {
        delete bus;
        delete state;
    }

    // The BSI's 0x221, byte 1 bit 3 is the right stalk button
    void Receive221(bool pressed)
    {
        BusMessage m{};
        m.id = 0x221;
        m.protocol = ProtocolType::AEE2004;
        m.dataLength = 7;
        m.data[0] = pressed ? 0x08 : 0x00;
        bus->ParseMessage(m);
    }

    void Run(uint64_t milliseconds, IProtocolHandler::MessageDirection direction = IProtocolHandler::MessageDirection::Source)
    {
        for (uint64_t end = now + milliseconds; now < end; now += 10)
        {
            state->CurrenTime = now;
            bus->GenerateMessages(direction);
            bus->UpdateMessages(now);
        }
        state->CurrenTime = now;
    }

    // Holds the button the way the BSI reports it: a frame on the press, then one every second
    void Hold(uint64_t milliseconds)
    {
        while (milliseconds > 0)
        {
            const uint64_t step = milliseconds < 1000 ? milliseconds : 1000;
            Receive221(true);
            Run(step);
            milliseconds -= step;
        }
    }

    int CountWithByte0(uint8_t value) const
    {
        int count = 0;
        for (const SentFrame& f : transport.sent)
        {
            count += f.message.data[0] == value ? 1 : 0;
        }
        return count;
    }
};

// byte 1: bit 7 trip 1 reset, bit 6 trip 2 reset, bit 3 "no maintenance reset", bits 0-2 page
static constexpr uint8_t Idle = 0x0F;
static constexpr uint8_t ResetTrip1 = 0x8F;
static constexpr uint8_t ResetTrip2 = 0x4F;
static constexpr uint8_t ResetBoth = 0xCF;

class QueueTransport : public ITransportLayer
{
public:
    std::string Name() override { return "queue"; }
    uint8_t SendMessage(const BusMessage& message, bool = false) override
    {
        sent.push_back(message);
        return 0;
    }
    bool ReceiveMessage(BusMessage& message) override
    {
        if (received.empty())
        {
            return false;
        }
        message = received.front();
        received.pop_front();
        return true;
    }
    bool IsBusAvailable() override { return true; }
    void SetLoggerFunction(const uint8_t, void (*)(const uint8_t, const uint8_t, const BusMessage&)) override {}

    std::deque<BusMessage> received;
    std::vector<BusMessage> sent;
};

class TestClock : public IApplicationClock
{
public:
    uint64_t NowMs() const override { return now; }
    uint64_t now = 100000;
};

class NullDateTimeProvider : public IDateTimeProvider
{
public:
    void SetDateTime(uint16_t, uint8_t, uint8_t, uint8_t, uint8_t, uint8_t) override {}
};

// The whole bridge, an AEE2004 car with an AEE2010 head unit
struct NacBench
{
    CarState* state = new CarState{};
    QueueTransport car;
    QueueTransport headUnit;
    MessageScheduler carScheduler;
    MessageScheduler headUnitScheduler;
    NullConfigStore config;
    NullDateTimeProvider dateTime;
    TestClock clock;
    AEE2004ComfortBus* source = new AEE2004ComfortBus(state, &car, &carScheduler, &config);
    AEE2010ComfortBus* destination = new AEE2010ComfortBus(state, &headUnit, &headUnitScheduler, &dateTime, &config);
    BridgeRuntime* runtime = new BridgeRuntime(state, &clock, source, destination, nullptr, {});

    explicit NacBench(bool emulateDisplay)
    {
        state->SOURCE_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2004);
        state->DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
        state->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = true;
        state->EMULATE_DISPLAY_ON_SOURCE = emulateDisplay;
        state->Ignition = 1;
        runtime->Initialize();
    }
    ~NacBench()
    {
        delete runtime;
        delete destination;
        delete source;
        delete state;
    }

    void ReceiveFromHeadUnit(uint8_t byte0)
    {
        BusMessage m{};
        m.id = 0x1A9;
        m.protocol = ProtocolType::AEE2010;
        m.dataLength = 8;
        m.data[0] = byte0;
        headUnit.received.push_back(m);
    }

    void Run(uint64_t milliseconds)
    {
        for (uint64_t end = clock.now + milliseconds; clock.now < end; clock.now += 10)
        {
            runtime->ProcessOnce();
        }
    }

    // Byte 1 of the 0x167 frames sent to the car since the last call
    std::vector<uint8_t> TakeRequests()
    {
        std::vector<uint8_t> requests;
        for (const BusMessage& m : car.sent)
        {
            if (m.id == 0x167)
            {
                requests.push_back(m.data[0]);
            }
        }
        car.sent.clear();
        return requests;
    }
};

static bool All(const std::vector<uint8_t>& values, uint8_t expected)
{
    for (uint8_t value : values)
    {
        if (value != expected)
        {
            return false;
        }
    }
    return !values.empty();
}

static void TestHeadUnitRequests()
{
    {
        // 0x1A9 byte 1: bit 5 telematics active, bit 1 trip 1 reset, bit 0 trip 2 reset
        NacBench b(true);
        b.ReceiveFromHeadUnit(0x20);
        b.Run(1000);
        Check(All(b.TakeRequests(), Idle), "head unit without a request: idle");

        b.ReceiveFromHeadUnit(0x22);
        b.Run(120);
        Check(All(b.TakeRequests(), ResetTrip1), "head unit trip 1: passed on within one period");
        b.ReceiveFromHeadUnit(0x20);
        b.Run(600);
        b.TakeRequests();
        b.Run(500);
        Check(All(b.TakeRequests(), Idle), "head unit trip 1: ends");

        b.ReceiveFromHeadUnit(0x21);
        b.Run(120);
        Check(All(b.TakeRequests(), ResetTrip2), "head unit trip 2");
        b.Run(600);
        b.TakeRequests();
        b.Run(500);
        Check(All(b.TakeRequests(), Idle), "head unit silent: request does not stick");

        for (int i = 0; i < 5; i++)
        {
            b.ReceiveFromHeadUnit(0x23);
            b.Run(200);
        }
        Check(All(b.TakeRequests(), ResetBoth), "head unit request repeated: no gaps");

        bool sentBack = false;
        for (const BusMessage& m : b.headUnit.sent)
        {
            sentBack = sentBack || m.id == 0x1A9;
        }
        Check(!sentBack, "the bridge never sends 0x1A9");
    }
    {
        NacBench b(false);
        b.ReceiveFromHeadUnit(0x22);
        b.Run(1000);
        Check(b.TakeRequests().empty(), "emulation off: head unit request not passed on");
    }
}

// An AEE2001 car with an AEE2010 head unit: the request goes out as 0x5E4 on the VAN bus
struct VanBench
{
    CarState* state = new CarState{};
    QueueTransport car;
    QueueTransport headUnit;
    MessageScheduler carScheduler;
    MessageScheduler headUnitScheduler;
    NullConfigStore config;
    NullDateTimeProvider dateTime;
    TestClock clock;
    AEE2001ComfortBus* source = new AEE2001ComfortBus(state, &car, &carScheduler);
    AEE2010ComfortBus* destination = new AEE2010ComfortBus(state, &headUnit, &headUnitScheduler, &dateTime, &config);
    BridgeRuntime* runtime = new BridgeRuntime(state, &clock, source, destination, nullptr, {});

    explicit VanBench(bool emulateDisplay)
    {
        state->SOURCE_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2001);
        state->DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2010);
        state->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = true;
        state->EMULATE_DISPLAY_ON_SOURCE = emulateDisplay;
        state->Ignition = 1;
        runtime->Initialize();
    }
    ~VanBench()
    {
        delete runtime;
        delete destination;
        delete source;
        delete state;
    }

    void ReceiveFromHeadUnit(uint8_t byte0)
    {
        BusMessage m{};
        m.id = 0x1A9;
        m.protocol = ProtocolType::AEE2010;
        m.dataLength = 8;
        m.data[0] = byte0;
        headUnit.received.push_back(m);
    }

    void Run(uint64_t milliseconds)
    {
        for (uint64_t end = clock.now + milliseconds; clock.now < end; clock.now += 10)
        {
            runtime->ProcessOnce();
        }
    }

    // 0x5E4 byte 1: bit 7 trip 1 reset, bit 6 trip 2 reset. Returns the frames with either,
    // sent to the car since the last call.
    std::vector<BusMessage> TakeResets()
    {
        std::vector<BusMessage> resets;
        for (const BusMessage& m : car.sent)
        {
            if (m.id == 0x5E4 && (m.data[0] & 0xC0) != 0)
            {
                resets.push_back(m);
            }
        }
        car.sent.clear();
        return resets;
    }
};

static bool AllResetBits(const std::vector<BusMessage>& frames, uint8_t expected)
{
    for (const BusMessage& m : frames)
    {
        if ((m.data[0] & 0xC0) != expected)
        {
            return false;
        }
    }
    return !frames.empty();
}

static void TestHeadUnitRequestsOnVan()
{
    {
        VanBench b(true);
        b.Run(1000);
        Check(b.TakeResets().empty(), "VAN: no reset without a request");

        b.ReceiveFromHeadUnit(0x22);
        b.Run(10);
        std::vector<BusMessage> resets = b.TakeResets();
        Check(AllResetBits(resets, 0x80), "VAN: head unit trip 1 sent at once");

        // the bridge reads its own frame back: delivered, no more requests
        if (!resets.empty())
        {
            b.car.received.push_back(resets.front());
        }
        b.Run(1000);
        Check(b.TakeResets().empty(), "VAN: request ends once the frame is seen on the bus");

        b.ReceiveFromHeadUnit(0x21);
        b.Run(10);
        Check(AllResetBits(b.TakeResets(), 0x40), "VAN: head unit trip 2");
        b.Run(600);
        b.TakeResets();
        b.Run(1000);
        Check(b.TakeResets().empty(), "VAN: unseen request does not stick");
    }
    {
        VanBench b(false);
        b.ReceiveFromHeadUnit(0x23);
        b.Run(1000);
        Check(b.TakeResets().empty(), "VAN, emulation off: head unit request not passed on");
    }
    {
        VanBench b(true);
        b.state->Ignition = 0;
        b.ReceiveFromHeadUnit(0x23);
        b.Run(1000);
        Check(b.TakeResets().empty(), "VAN, ignition off: head unit request not passed on");
    }
}

static void TestStalkPressOnVan()
{
    for (const bool emulateDisplay : { true, false })
    {
        // the button state comes with the BSI's 0x564 replies, here set directly
        VanBench b(emulateDisplay);
        b.state->RightStickButtonPushed = 1;
        for (int i = 0; i < 50; i++)
        {
            b.source->HandleFeedbackSignal(FeedbackSignal::TripComputerDataReceived);
            b.Run(100);
        }
        bool sent = false;
        for (const BusMessage& m : b.car.sent)
        {
            sent = sent || m.id == 0x5E4;
        }
        if (emulateDisplay)
        {
            Check(AllResetBits(b.TakeResets(), 0xC0), "VAN long press: both trips reset");
        }
        else
        {
            Check(!sent, "VAN long press, emulation off: no 0x5E4");
        }
    }
}

int main()
{
    TestHeadUnitRequests();
    TestHeadUnitRequestsOnVan();
    TestStalkPressOnVan();

    {
        Bench b(true, 1);
        b.Run(1000);
        Check(b.transport.sent.size() >= 9 && b.transport.sent.size() <= 11, "idle: 0x167 every 100 ms");
        const uint8_t expected[8] = { Idle, 0x06, 0xFF, 0xFF, 0x7F, 0xFF, 0x00, 0x00 };
        const BusMessage& m = b.transport.sent.back().message;
        Check(m.dataLength == 8 && std::memcmp(m.data, expected, sizeof(expected)) == 0, "idle: payload");
    }
    {
        Bench b(true, 1);
        b.Hold(2500);
        b.Receive221(false);
        b.Run(3000);
        Check(b.CountWithByte0(Idle) == static_cast<int>(b.transport.sent.size()), "short press: no reset request");
    }
    {
        Bench b(true, 1);
        const uint64_t pressedAt = b.now;
        b.Hold(3000);
        Check(b.CountWithByte0(ResetBoth) == 0, "long press: nothing in the first 3 s");
        b.Hold(1500);
        uint64_t firstReset = 0;
        for (const SentFrame& f : b.transport.sent)
        {
            if (f.message.data[0] == ResetBoth)
            {
                firstReset = f.time;
                break;
            }
        }
        Check(firstReset > pressedAt + 3000 && firstReset <= pressedAt + 4100, "long press: reset after 3 s");
        Check(b.transport.sent.back().message.data[0] == ResetBoth, "long press: request kept while held");

        const size_t before = b.transport.sent.size();
        b.Receive221(false);
        b.Run(120);
        Check(b.transport.sent.size() > before && b.transport.sent.back().message.data[0] == Idle,
              "release: idle within one period");
        b.Run(500);
        Check(b.transport.sent.back().message.data[0] == Idle, "release: stays idle");
    }
    {
        // one press report and silence: the state is too old to count as a hold
        Bench b(true, 1);
        b.Receive221(true);
        b.Run(6000);
        Check(b.CountWithByte0(ResetBoth) == 0, "stale button state: no reset request");
    }
    {
        Bench b(false, 1);
        b.Hold(5000);
        Check(b.transport.sent.empty(), "emulation off: no 0x167");
        Check(b.state->ResetTotals == 0 && b.state->ResetCumulative == 0, "emulation off: press not handled");
    }
    {
        Bench b(true, 0);
        b.Hold(5000);
        Check(b.transport.sent.empty(), "ignition off: no 0x167");
    }
    {
        Bench b(true, 1);
        b.Run(500);
        b.state->Ignition = 0;
        const size_t before = b.transport.sent.size();
        b.Run(500);
        Check(b.transport.sent.size() == before, "ignition switched off: sending stops");
    }
    {
        // AEE2004 as the destination of an AEE2001 car
        Bench b(true, 1);
        b.state->SOURCE_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2001);
        b.state->DESTINATION_PROTOCOL = static_cast<uint8_t>(ProtocolType::AEE2004);
        b.Run(1000, IProtocolHandler::MessageDirection::Destination);
        Check(b.transport.sent.empty(), "destination bus: no 0x167");
    }

    if (failures)
    {
        std::printf("%d trip reset check(s) failed\n", failures);
        return 1;
    }
    std::printf("trip reset tests passed\n");
    return 0;
}
