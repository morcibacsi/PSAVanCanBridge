#include <algorithm>
#include <cassert>
#include <cstdio>
#include <cstring>
#include <deque>
#include <functional>
#include <vector>

#include "Helpers/HeadUnitVin/HeadUnitVinJob.hpp"
#include "Protocol/Uds/UdsChannel.hpp"

namespace
{
using Bytes = std::vector<uint8_t>;

struct Radio
{
    uint8_t type;
    uint16_t txId;
    uint16_t rxId;
    Bytes session;      // request
    Bytes close;        // request
    Bytes read;         // request
    const char* vin;
};

const Radio RADIOS[] =
{
    { HeadUnitVinJob::RadioTypeRd4Rd43, 0x760, 0x660, { 0x10, 0xC0 }, { 0x10, 0x81 }, { 0x21, 0xCC }, "VF123456789012345" },
    { HeadUnitVinJob::RadioTypeRd45, 0x760, 0x660, { 0x10, 0xC0 }, { 0x10, 0x81 }, { 0x21, 0xB0 }, "VF7ABCDEFGH123456" },
    { HeadUnitVinJob::RadioTypeRd45_2010, 0x760, 0x660, { 0x10, 0xC0 }, { 0x10, 0x81 }, { 0x21, 0xB0 }, "VF3XYZ00000000001" },
    { HeadUnitVinJob::RadioTypeNac, 0x764, 0x664, { 0x10, 0x03 }, { 0x10, 0x01 }, { 0x22, 0xF1, 0x90 }, "VF30ERHHACS157783" },
};

Bytes Positive(const Bytes& request)
{
    Bytes reply = request;
    reply[0] += 0x40;
    return reply;
}

// Answers the requests of a head unit; an empty reply means no reply (timeout).
using Responder = std::function<Bytes(const Bytes& request)>;

Responder HeadUnit(const Radio& radio)
{
    return [&radio](const Bytes& request) -> Bytes
    {
        if (request == radio.read)
        {
            Bytes reply = Positive(request);
            reply.insert(reply.end(), radio.vin, radio.vin + 17);
            return reply;
        }
        if (request[0] == 0x10)
        {
            return Positive(request);
        }
        return { 0x7F, request[0], 0x11 };
    };
}

struct FakeChannel : IUdsChannel
{
    Responder respond;
    std::vector<Bytes> requests;
    uint16_t txId = 0, rxId = 0;
    bool waiting = false;
    Status next = Status::Idle;
    Bytes reply;

    void Select(uint16_t tx, uint16_t rx) override { txId = tx; rxId = rx; }
    bool Request(const uint8_t* data, size_t length, uint32_t, uint64_t) override
    {
        Bytes request(data, data + length);
        requests.push_back(request);
        reply = respond(request);
        next = reply.empty() ? Status::Timeout : Status::Reply;
        waiting = true;
        return true;
    }
    Status Poll(uint64_t) override
    {
        if (!waiting)
            return Status::Idle;
        waiting = false;
        return next;
    }
    const uint8_t* ReplyData() const override { return reply.data(); }
    size_t ReplyLength() const override { return reply.size(); }
    void SetSessionOpen(bool, uint64_t) override {}
};

int feedbackCount = 0;
void CountFeedback(FeedbackSignal signal)
{
    if (signal == FeedbackSignal::VinReadComplete)
        feedbackCount++;
}

struct Fixture
{
    CarState state;
    FakeChannel channel;
    UdsJobLock lock;
    HeadUnitVinJob job{ channel, lock, &state, CountFeedback };

    Fixture()
    {
        memset(state.VIN_FOR_HEADUNIT, 'X', 17);
        state.SAVE_CONFIG = false;
        feedbackCount = 0;
    }

    void Run()
    {
        uint64_t now = 1000;
        for (int i = 0; i < 100 && job.IsRunning(); i++)
            job.Process(now += 10);
        assert(!job.IsRunning());
        assert(!lock.IsBusy());
    }

    bool VinUnchanged() const
    {
        return std::all_of(state.VIN_FOR_HEADUNIT, state.VIN_FOR_HEADUNIT + 17, [](uint8_t c) { return c == 'X'; });
    }
};

void ExpectFailure(Fixture& f, const Radio& radio)
{
    assert(f.VinUnchanged());
    assert(!f.state.SAVE_CONFIG);
    assert(feedbackCount == 0);
    assert(f.channel.requests.back() == radio.close);
}

void TestHappyPath(const Radio& radio)
{
    Fixture f;
    f.channel.respond = HeadUnit(radio);
    assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
    assert(f.lock.IsBusy());
    f.Run();
    assert(f.channel.txId == radio.txId && f.channel.rxId == radio.rxId);
    assert(f.channel.requests.size() == 3);
    assert(f.channel.requests[0] == radio.session);
    assert(f.channel.requests[1] == radio.read);
    assert(f.channel.requests[2] == radio.close);
    assert(memcmp(f.state.VIN_FOR_HEADUNIT, radio.vin, 17) == 0);
    assert(f.state.SAVE_CONFIG);
    assert(feedbackCount == 1);
}

void TestWrongReplies(const Radio& radio)
{
    // Wrong identifier in the positive reply.
    {
        Fixture f;
        f.channel.respond = [&radio](const Bytes& request)
        {
            Bytes reply = HeadUnit(radio)(request);
            if (request == radio.read)
                reply[request.size() - 1] ^= 1;
            return reply;
        };
        assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
        f.Run();
        ExpectFailure(f, radio);
    }
    // Negative reply to the read.
    {
        Fixture f;
        f.channel.respond = [&radio](const Bytes& request)
        {
            return request == radio.read ? Bytes{ 0x7F, request[0], 0x31 } : HeadUnit(radio)(request);
        };
        assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
        f.Run();
        ExpectFailure(f, radio);
    }
    // Session reply for another session.
    {
        Fixture f;
        f.channel.respond = [&radio](const Bytes& request)
        {
            Bytes reply = HeadUnit(radio)(request);
            if (request == radio.session)
                reply[1] ^= 1;
            return reply;
        };
        assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
        f.Run();
        ExpectFailure(f, radio);
        assert(f.channel.requests.size() == 2); // No read.
    }
}

void TestVinLength(const Radio& radio)
{
    for (int delta : { -1, +1, -17 })
    {
        Fixture f;
        f.channel.respond = [&radio, delta](const Bytes& request)
        {
            Bytes reply = HeadUnit(radio)(request);
            if (request == radio.read)
                reply.resize(reply.size() + delta, '9');
            return reply;
        };
        assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
        f.Run();
        ExpectFailure(f, radio);
    }
}

void TestTimeoutsStillClose(const Radio& radio)
{
    for (const Bytes* silent : { &radio.read, &radio.session })
    {
        Fixture f;
        f.channel.respond = [&radio, silent](const Bytes& request)
        {
            return request == *silent ? Bytes{} : HeadUnit(radio)(request);
        };
        assert(f.job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
        f.Run();
        ExpectFailure(f, radio);
    }
}

void TestRefusals()
{
    for (uint8_t type : { 0, 4, 6, 255 })
    {
        Fixture f;
        assert(HeadUnitVinJob::ScriptFor(type) == nullptr);
        assert(f.job.Start(type) == HeadUnitVinJob::StartResult::UnsupportedRadio);
        assert(!f.job.IsRunning() && !f.lock.IsBusy());
    }
    {
        Fixture f;
        f.state.DiagConnected = true;
        assert(f.job.Start(HeadUnitVinJob::RadioTypeNac) == HeadUnitVinJob::StartResult::DiagClientConnected);
        assert(!f.lock.IsBusy());
    }
    {
        // Another job (a NAC URL job) holds the channel.
        Fixture f;
        assert(f.lock.TryAcquire());
        assert(f.job.Start(HeadUnitVinJob::RadioTypeNac) == HeadUnitVinJob::StartResult::Busy);
        f.job.Process(1000);
        assert(f.channel.requests.empty());
        f.lock.Release();
    }
    {
        Fixture f;
        f.channel.respond = HeadUnit(RADIOS[0]);
        assert(f.job.Start(HeadUnitVinJob::RadioTypeRd4Rd43) == HeadUnitVinJob::StartResult::Started);
        assert(f.job.Start(HeadUnitVinJob::RadioTypeRd4Rd43) == HeadUnitVinJob::StartResult::Busy);
        f.Run();
        assert(feedbackCount == 1);
    }
}

// ---------------------------------------------------------------------------
// The CAN frames of a whole read through the real UdsChannel (ISO-TP).

class NoDelay : public IDelayProvider
{
  public:
    void DelayMilliseconds(uint32_t) override {}
};

struct RecordingTransport : ITransportLayer
{
    std::vector<BusMessage> sent;
    std::string Name() override { return "VIN test"; }
    uint8_t SendMessage(const BusMessage& message, bool = false) override
    {
        sent.push_back(message);
        return 1;
    }
    bool ReceiveMessage(BusMessage&) override { return false; }
    bool IsBusAvailable() override { return true; }
    void SetLoggerFunction(uint8_t, void (*)(uint8_t, uint8_t, const BusMessage&)) override {}
};

BusMessage Frame(uint16_t id, const Bytes& bytes)
{
    BusMessage message{};
    message.id = id;
    message.dataLength = static_cast<uint8_t>(bytes.size());
    memcpy(message.data, bytes.data(), bytes.size());
    return message;
}

void ExpectSingleFrame(const BusMessage& frame, uint16_t id, const Bytes& payload)
{
    assert(frame.id == id);
    assert(frame.dataLength == payload.size() + 1);
    assert(frame.data[0] == payload.size());
    assert(memcmp(frame.data + 1, payload.data(), payload.size()) == 0);
}

void TestOverIsoTp(const Radio& radio)
{
    CarState state;
    memset(state.VIN_FOR_HEADUNIT, 'X', 17);
    RecordingTransport transport;
    NoDelay delay;
    UdsChannel channel(&transport, delay);
    UdsJobLock lock;
    feedbackCount = 0;
    HeadUnitVinJob job(channel, lock, &state, CountFeedback);
    uint64_t now = 1000;

    assert(job.Start(radio.type) == HeadUnitVinJob::StartResult::Started);
    job.Process(now);
    assert(transport.sent.size() == 1);
    ExpectSingleFrame(transport.sent[0], radio.txId, radio.session);

    // Frames from the other head unit id are not taken.
    const uint16_t otherRx = radio.rxId == 0x660 ? 0x664 : 0x660;
    assert(!channel.Receive(now, Frame(otherRx, { 0x02, 0x50, radio.session[1] })));

    Bytes sessionReply = Positive(radio.session);
    sessionReply.insert(sessionReply.begin(), static_cast<uint8_t>(sessionReply.size()));
    assert(channel.Receive(now += 10, Frame(radio.rxId, sessionReply)));
    job.Process(now);
    assert(transport.sent.size() == 2);
    ExpectSingleFrame(transport.sent[1], radio.txId, radio.read);

    // The VIN reply is multi-frame: FF, our flow control, then CFs.
    Bytes reply = Positive(radio.read);
    reply.insert(reply.end(), radio.vin, radio.vin + 17);
    Bytes first = { 0x10, static_cast<uint8_t>(reply.size()) };
    first.insert(first.end(), reply.begin(), reply.begin() + 6);
    assert(channel.Receive(now += 10, Frame(radio.rxId, first)));
    assert(transport.sent.size() == 3);
    assert(transport.sent[2].id == radio.txId && transport.sent[2].dataLength == 3 && transport.sent[2].data[0] == 0x30);
    uint8_t sequence = 1;
    for (size_t offset = 6; offset < reply.size(); offset += 7)
    {
        Bytes consecutive = { static_cast<uint8_t>(0x20 | sequence++) };
        const size_t count = std::min<size_t>(7, reply.size() - offset);
        consecutive.insert(consecutive.end(), reply.begin() + offset, reply.begin() + offset + count);
        assert(channel.Receive(now, Frame(radio.rxId, consecutive)));
    }
    job.Process(now += 10);
    assert(transport.sent.size() == 4);
    ExpectSingleFrame(transport.sent[3], radio.txId, radio.close);
    assert(feedbackCount == 0); // Waiting for the close reply.

    Bytes closeReply = Positive(radio.close);
    closeReply.insert(closeReply.begin(), static_cast<uint8_t>(closeReply.size()));
    assert(channel.Receive(now += 10, Frame(radio.rxId, closeReply)));
    job.Process(now += 10);
    assert(!job.IsRunning() && !lock.IsBusy());
    assert(memcmp(state.VIN_FOR_HEADUNIT, radio.vin, 17) == 0);
    assert(state.SAVE_CONFIG && feedbackCount == 1);
}
}

int main()
{
    for (const Radio& radio : RADIOS)
    {
        TestHappyPath(radio);
        TestWrongReplies(radio);
        TestVinLength(radio);
        TestTimeoutsStillClose(radio);
        TestOverIsoTp(radio);
    }
    TestRefusals();
    puts("Head unit VIN read tests passed (RD4/RD43, RD45, RD45 AEE2010, NAC).");
    return 0;
}
