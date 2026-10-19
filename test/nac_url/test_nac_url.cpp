#include <algorithm>
#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <functional>
#include <string>
#include <vector>

#include "Helpers/NacUrl/NacUrl.hpp"
#include "Helpers/NacUrl/NacUrlJob.hpp"
#include "Helpers/PSADiag/PsaSeedKey.hpp"
#include "Protocol/Uds/UdsChannel.hpp"
#include "Protocol/Uds/UdsScriptRunner.hpp"

namespace
{
using Bytes = std::vector<uint8_t>;

Bytes Hex(const char* text)
{
    Bytes out;
    for (const char* p = text; p[0] && p[1]; p += 2)
    {
        const char digits[3] = { p[0], p[1], 0 };
        out.push_back(static_cast<uint8_t>(strtoul(digits, nullptr, 16)));
    }
    return out;
}

Bytes Field(const std::string& text)
{
    Bytes field(NacUrl::URL_FIELD_LENGTH, 0x20);
    memcpy(field.data(), text.data(), text.size());
    return field;
}

// A NAC that answers the services used by the scripts.
struct NacModel
{
    Bytes zone = Bytes(NacUrl::URL_ZONE_LENGTH, 0x20);
    uint32_t seed = 0x11223344;
    bool unlocked = false;
    int pendingBeforeWrite = 0;     // 7F 2E 78 replies before the write reply
    Bytes writeReply;               // overrides the write reply when set
    bool answerReset = true;
    size_t readLength = NacUrl::URL_ZONE_LENGTH;
    Bytes traceability;

    NacModel()
    {
        const std::string home = "file:///usr/share/brw/local/home.html";
        memcpy(zone.data(), home.data(), home.size());
        memcpy(zone.data() + 100, NacUrl::FACTORY_URL, strlen(NacUrl::FACTORY_URL));
        const std::string proxi = "http://proxi";
        memcpy(zone.data() + 200, proxi.data(), proxi.size());
    }

    // Final and intermediate replies; empty means no reply.
    std::vector<Bytes> Respond(const Bytes& request)
    {
        switch (request[0])
        {
            case 0x10: return { Bytes{ 0x50, request[1], 0x00, 0x32, 0x01, 0xF4 } };
            case 0x3E: return { Bytes{ 0x7E, 0x00 } };
            case 0x27:
                if (request[1] == 0x03)
                    return { Bytes{ 0x67, 0x03, uint8_t(seed >> 24), uint8_t(seed >> 16), uint8_t(seed >> 8), uint8_t(seed) } };
                {
                    const uint32_t key = compute_response(NacUrl::NAC_UNLOCK_KEY, seed);
                    const uint32_t got = (uint32_t(request[2]) << 24) | (uint32_t(request[3]) << 16) | (uint32_t(request[4]) << 8) | request[5];
                    if (request.size() != 6 || got != key)
                        return { Hex("7F2735") };
                    unlocked = true;
                    return { Hex("6704") };
                }
            case 0x22:
            {
                Bytes reply = { 0x62, request[1], request[2] };
                reply.insert(reply.end(), zone.begin(), zone.begin() + readLength);
                return { reply };
            }
            case 0x2E:
                if (request[1] == 0x29 && request[2] == 0x01)
                {
                    traceability.assign(request.begin() + 3, request.end());
                    return { Hex("6E2901") };
                }
                {
                    std::vector<Bytes> replies(pendingBeforeWrite, Hex("7F2E78"));
                    if (!writeReply.empty())
                    {
                        replies.push_back(writeReply);
                        return replies;
                    }
                    if (!unlocked)
                    {
                        replies.push_back(Hex("7F2E33"));
                        return replies;
                    }
                    zone.assign(request.begin() + 3, request.end());
                    replies.push_back(Hex("6E0110"));
                    return replies;
                }
            case 0x11:
                if (!answerReset)
                    return {};
                return { Hex("5103") };
        }
        return { Bytes{ 0x7F, request[0], 0x11 } };
    }
};

// IUdsChannel answering at once from a NacModel.
struct FakeChannel : IUdsChannel
{
    NacModel& nac;
    std::vector<Bytes> requests;
    uint16_t txId = 0, rxId = 0;
    bool sessionOpen = false;
    bool waiting = false;
    Status next = Status::Idle;
    Bytes reply;

    explicit FakeChannel(NacModel& model) : nac(model) {}

    void Select(uint16_t tx, uint16_t rx) override { txId = tx; rxId = rx; }
    bool Request(const uint8_t* data, size_t length, uint32_t, uint64_t) override
    {
        Bytes request(data, data + length);
        requests.push_back(request);
        const auto replies = nac.Respond(request);
        // The real channel skips 7F xx 78; the final reply is the last one.
        next = replies.empty() ? Status::Timeout : Status::Reply;
        if (!replies.empty())
            reply = replies.back();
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
    void SetSessionOpen(bool open, uint64_t) override { sessionOpen = open; }
};

void RunToEnd(UdsScriptRunner& runner)
{
    uint64_t now = 1000;
    for (int i = 0; i < 1000 && runner.GetState() == UdsScriptRunner::State::Running; i++)
    {
        now += 10;
        runner.Process(now);
    }
}

std::vector<uint8_t> Services(const FakeChannel& channel)
{
    std::vector<uint8_t> services;
    for (const auto& request : channel.requests)
        services.push_back(request[0]);
    return services;
}

std::string BridgeUrl(const uint8_t ip[4])
{
    char url[NacUrl::URL_FIELD_LENGTH + 1];
    const size_t length = NacUrl::BuildBridgeUrl(ip, url, sizeof(url));
    return std::string(url, length);
}

std::string LoaderUrl(const uint8_t ip[4])
{
    char url[NacUrl::URL_FIELD_LENGTH + 1];
    const size_t length = NacUrl::BuildLoaderUrl(ip, url, sizeof(url));
    return std::string(url, length);
}

// ---------------------------------------------------------------------------

void TestUrlBuilder()
{
    const uint8_t ip[4] = { 192, 168, 100, 25 };
    const std::string url = BridgeUrl(ip);
    assert(url.size() == 99);
    assert(url == "data:text/html,<body onclick=new(WebSocket)('ws://0xc0a86419').onmessage=function(e){eval(e.data)}>");

    const uint8_t other[4] = { 10, 0, 171, 255 };
    const std::string url2 = BridgeUrl(other);
    assert(url2.size() == 99);
    assert(url2.find("('ws://0x0a00abff')") != std::string::npos);

    char small[50];
    assert(NacUrl::BuildBridgeUrl(ip, small, sizeof(small)) == 0);
}

void TestLoaderUrlBuilder()
{
    const uint8_t ip[4] = { 192, 168, 100, 25 };
    const std::string url = LoaderUrl(ip);
    assert(url.size() == 76);
    assert(url == "data:text/html,<body onload=H='0xc0a86419';eval(System.Settings.Value('L'))>");

    const uint8_t other[4] = { 10, 0, 171, 255 };
    const std::string url2 = LoaderUrl(other);
    assert(url2.size() == 76);
    assert(url2.find("H='0x0a00abff'") != std::string::npos);

    // It must fit the 100-byte field with room for the terminating zero.
    char small[40];
    assert(NacUrl::BuildLoaderUrl(ip, small, sizeof(small)) == 0);
}

void TestParseIpv4()
{
    uint8_t ip[4];
    assert(NacUrl::ParseIpv4("192.168.100.25", ip) && ip[0] == 192 && ip[1] == 168 && ip[2] == 100 && ip[3] == 25);
    assert(NacUrl::ParseIpv4("0.0.0.0", ip));
    assert(NacUrl::ParseIpv4("255.255.255.255", ip) && ip[3] == 255);
    for (const char* bad : { "", "1.2.3", "1.2.3.4.5", "256.1.1.1", "01.2.3.4", "1.2.3.4 ", "a.b.c.d", "1..2.3", "1234.1.1.1", "-1.2.3.4" })
        assert(!NacUrl::ParseIpv4(bad, ip));
    assert(!NacUrl::ParseIpv4(nullptr, ip));
}

void TestClassify()
{
    char text[NacUrl::URL_FIELD_LENGTH + 1];
    uint8_t ip[4] = {};

    const uint8_t bridgeIp[4] = { 192, 168, 100, 25 };
    Bytes field = Field(BridgeUrl(bridgeIp));
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Bridge);
    assert(memcmp(ip, bridgeIp, 4) == 0);
    assert(strlen(text) == 99);

    // Upper case hex written by another tool still decodes.
    std::string upper = BridgeUrl(bridgeIp);
    upper.replace(upper.find("c0a86419"), 8, "C0A86419");
    field = Field(upper);
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Bridge);

    const uint8_t loaderIp[4] = { 192, 168, 100, 25 };
    uint8_t decodedLoader[4] = {};
    field = Field(LoaderUrl(loaderIp));
    assert(NacUrl::Classify(field.data(), field.size(), text, decodedLoader) == NacUrl::Kind::Loader);
    assert(memcmp(decodedLoader, loaderIp, 4) == 0);
    assert(strlen(text) == 76);

    // Upper case hex in the loader host still decodes.
    std::string upperLoader = LoaderUrl(loaderIp);
    upperLoader.replace(upperLoader.find("c0a86419"), 8, "C0A86419");
    field = Field(upperLoader);
    assert(NacUrl::Classify(field.data(), field.size(), text, decodedLoader) == NacUrl::Kind::Loader);

    // A corrupt loader host is Other, not Loader.
    std::string brokenLoader = LoaderUrl(loaderIp);
    brokenLoader.replace(brokenLoader.find("c0a86419"), 8, "c0a8641z");
    field = Field(brokenLoader);
    assert(NacUrl::Classify(field.data(), field.size(), text, decodedLoader) == NacUrl::Kind::Other);

    field = Field(NacUrl::FACTORY_URL);
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Factory);
    assert(strcmp(text, NacUrl::FACTORY_URL) == 0);

    field = Field("http://example.com/x");
    field[5] = 0x01;
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Other);
    assert(strcmp(text, "http:?/example.com/x") == 0);

    std::string broken = BridgeUrl(bridgeIp);
    broken.replace(broken.find("c0a86419"), 8, "c0a8641z");
    field = Field(broken);
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Other);

    field = Field("");
    assert(NacUrl::Classify(field.data(), field.size(), text, ip) == NacUrl::Kind::Other);
    assert(text[0] == '\0');
}

void TestRunnerSetHappyPath()
{
    NacModel nac;
    FakeChannel channel(nac);
    UdsScriptRunner runner(channel);
    const uint8_t ip[4] = { 192, 168, 100, 1 };
    const std::string url = BridgeUrl(ip);
    const Bytes before = nac.zone;

    assert(runner.Start(NacUrl::WriteScript, reinterpret_cast<const uint8_t*>(url.data()), url.size(), 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Done);
    assert(channel.txId == 0x764 && channel.rxId == 0x664);
    assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x27, 0x27, 0x22, 0x2E, 0x22, 0x2E, 0x10 }));
    assert(channel.requests[0] == Hex("1003"));
    assert(channel.requests[1] == Hex("2703"));
    assert(channel.requests[3] == Hex("220110"));
    assert(channel.requests[4].size() == 303);
    assert(channel.requests[6] == Hex("2E2901FD000000010101"));
    assert(channel.requests.back() == Hex("1001"));
    assert(!channel.sessionOpen);

    // Only URL_PSA changed.
    assert(memcmp(nac.zone.data(), before.data(), 100) == 0);
    assert(memcmp(nac.zone.data() + 200, before.data() + 200, 100) == 0);
    assert(memcmp(nac.zone.data() + 100, url.data(), 99) == 0);
    assert(nac.zone[199] == 0x20);
    assert(runner.ZoneLength() == 300);
}

void TestRunnerRead()
{
    NacModel nac;
    FakeChannel channel(nac);
    UdsScriptRunner runner(channel);
    assert(runner.Start(NacUrl::ReadScript, nullptr, 0, 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Done);
    assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x22, 0x10 }));
    assert(runner.ZoneLength() == 300);
}

void TestRunnerWrongZoneLength()
{
    NacModel nac;
    nac.readLength = 250;
    FakeChannel channel(nac);
    UdsScriptRunner runner(channel);
    const char url[] = "x";
    assert(runner.Start(NacUrl::WriteScript, reinterpret_cast<const uint8_t*>(url), 1, 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Failed);
    assert(strcmp(runner.Error(), "Read: zone has 250 bytes, expected 300") == 0);
    assert(runner.Step() == 4);
    // No write; the session is closed.
    assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x27, 0x27, 0x22, 0x10 }));
    assert(channel.requests.back() == Hex("1001"));
}

void TestRunnerRefusedWriteClosesSession()
{
    NacModel nac;
    nac.writeReply = Hex("7F2E33");
    FakeChannel channel(nac);
    UdsScriptRunner runner(channel);
    const Bytes before = nac.zone;
    const char url[] = "http://x";
    assert(runner.Start(NacUrl::WriteScript, reinterpret_cast<const uint8_t*>(url), strlen(url), 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Failed);
    assert(strcmp(runner.Error(), "Write refused: 7F2E33") == 0);
    assert(runner.Step() == 6);
    assert(channel.requests.back() == Hex("1001"));
    assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x27, 0x27, 0x22, 0x2E, 0x10 }));
    assert(nac.zone == before);
    assert(!channel.sessionOpen);
}

void TestRunnerUnlockRefused()
{
    NacModel nac;
    FakeChannel channel(nac);
    UdsScript script = NacUrl::WriteScript;
    script.unlockKey = 0x1234; // wrong key
    UdsScriptRunner runner(channel);
    const char url[] = "x";
    assert(runner.Start(script, reinterpret_cast<const uint8_t*>(url), 1, 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Failed);
    assert(strcmp(runner.Error(), "Unlock key refused: 7F2735") == 0);
    assert(channel.requests.back() == Hex("1001"));
}

void TestRunnerNoSessionReplyStillCloses()
{
    struct Silent : FakeChannel
    {
        using FakeChannel::FakeChannel;
        bool Request(const uint8_t* data, size_t length, uint32_t, uint64_t) override
        {
            requests.emplace_back(data, data + length);
            next = Status::Timeout;
            waiting = true;
            return true;
        }
    };
    NacModel nac;
    Silent channel(nac);
    UdsScriptRunner runner(channel);
    assert(runner.Start(NacUrl::ReadScript, nullptr, 0, 1000));
    RunToEnd(runner);
    assert(runner.GetState() == UdsScriptRunner::State::Failed);
    assert(strcmp(runner.Error(), "Session: no reply") == 0);
    assert(channel.requests.size() == 2 && channel.requests.back() == Hex("1001"));
}

void TestRunnerRestart()
{
    {
        NacModel nac;
        FakeChannel channel(nac);
        UdsScriptRunner runner(channel);
        assert(runner.Start(NacUrl::RestartScript, nullptr, 0, 1000));
        RunToEnd(runner);
        assert(runner.GetState() == UdsScriptRunner::State::Done && runner.ResetRequested());
        assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x11 }));
        assert(channel.requests.back() == Hex("1103"));
    }
    {
        // The NAC reboots without answering: still a success, no close.
        NacModel nac;
        nac.answerReset = false;
        FakeChannel channel(nac);
        UdsScriptRunner runner(channel);
        assert(runner.Start(NacUrl::RestartScript, nullptr, 0, 1000));
        RunToEnd(runner);
        assert(runner.GetState() == UdsScriptRunner::State::Done && runner.ResetRequested());
        assert((Services(channel) == std::vector<uint8_t>{ 0x10, 0x11 }));
        assert(!channel.sessionOpen);
    }
}

// ---------------------------------------------------------------------------
// The real UdsChannel over ISO-TP with a simulated NAC on the CAN transport.

class NoDelay : public IDelayProvider
{
  public:
    void DelayMilliseconds(uint32_t) override {}
};

struct SimulatedBus : ITransportLayer
{
    NacModel& nac;
    std::deque<BusMessage> toTester;
    std::vector<Bytes> requests;
    Bytes rxBuffer;
    size_t rxExpected = 0;
    std::deque<Bytes> replyQueue;
    Bytes pendingTail; // waiting for the tester's flow control
    uint8_t pendingSequence = 1;
    // Replies are delivered one per pump, so 7F 78 replies are spread in time.
    std::deque<std::pair<int, Bytes>> delayed;
    int repliesDelayTicks = 0;

    explicit SimulatedBus(NacModel& model) : nac(model) {}

    std::string Name() override { return "sim"; }
    bool ReceiveMessage(BusMessage&) override { return false; }
    bool IsBusAvailable() override { return true; }
    void SetLoggerFunction(uint8_t, void (*)(uint8_t, uint8_t, const BusMessage&)) override {}

    void Frame(const uint8_t* bytes, size_t length)
    {
        BusMessage message{};
        message.id = NacUrl::NAC_RX_ID;
        message.dataLength = static_cast<uint8_t>(length);
        memcpy(message.data, bytes, length);
        toTester.push_back(message);
    }

    void SendReply(const Bytes& reply)
    {
        uint8_t frame[8] = {};
        if (reply.size() <= 7)
        {
            frame[0] = static_cast<uint8_t>(reply.size());
            memcpy(frame + 1, reply.data(), reply.size());
            Frame(frame, reply.size() + 1);
            return;
        }
        frame[0] = static_cast<uint8_t>(0x10 | (reply.size() >> 8));
        frame[1] = static_cast<uint8_t>(reply.size());
        memcpy(frame + 2, reply.data(), 6);
        Frame(frame, 8);
        pendingTail.assign(reply.begin() + 6, reply.end());
        pendingSequence = 1;
    }

    void SendConsecutiveFrames()
    {
        size_t offset = 0;
        while (offset < pendingTail.size())
        {
            uint8_t frame[8] = {};
            const size_t count = std::min<size_t>(7, pendingTail.size() - offset);
            frame[0] = static_cast<uint8_t>(0x20 | (pendingSequence & 0x0F));
            memcpy(frame + 1, pendingTail.data() + offset, count);
            Frame(frame, count + 1);
            offset += count;
            pendingSequence++;
        }
        pendingTail.clear();
    }

    void OnRequest(const Bytes& request)
    {
        requests.push_back(request);
        int tick = 0;
        for (const auto& reply : nac.Respond(request))
        {
            delayed.emplace_back(tick, reply);
            tick += repliesDelayTicks;
        }
    }

    uint8_t SendMessage(const BusMessage& message, bool) override
    {
        if (message.id != NacUrl::NAC_TX_ID)
            return 1;
        const uint8_t* data = message.data;
        switch (data[0] >> 4)
        {
            case 0:
                OnRequest(Bytes(data + 1, data + 1 + (data[0] & 0x0F)));
                break;
            case 1:
            {
                rxExpected = ((data[0] & 0x0F) << 8) | data[1];
                rxBuffer.assign(data + 2, data + 8);
                const uint8_t fc[] = { 0x30, 0x00, 0x00 };
                Frame(fc, sizeof(fc));
                break;
            }
            case 2:
                rxBuffer.insert(rxBuffer.end(), data + 1, data + message.dataLength);
                if (rxBuffer.size() >= rxExpected)
                {
                    rxBuffer.resize(rxExpected);
                    OnRequest(rxBuffer);
                }
                break;
            case 3:
                SendConsecutiveFrames();
                break;
        }
        return 1;
    }

    // Moves due replies onto the bus.
    void Tick()
    {
        for (auto& entry : delayed)
            entry.first--;
        while (!delayed.empty() && delayed.front().first < 0 && pendingTail.empty())
        {
            SendReply(delayed.front().second);
            delayed.pop_front();
        }
    }
};

struct BusHarness
{
    NacModel nac;
    SimulatedBus bus{ nac };
    NoDelay delay;
    UdsChannel channel{ &bus, delay };
    uint64_t now = 1000;

    // One loop of the destination task.
    void Pump(const std::function<void()>& process, uint64_t step = 10)
    {
        now += step;
        bus.Tick();
        while (!bus.toTester.empty())
        {
            const BusMessage message = bus.toTester.front();
            bus.toTester.pop_front();
            channel.Receive(now, message);
        }
        process();
    }
};

void TestChannelPendingExtendsTimeout()
{
    BusHarness h;
    h.nac.unlocked = true;
    h.nac.pendingBeforeWrite = 3;
    h.bus.repliesDelayTicks = 150; // 1.5 s between the 7F 2E 78 replies
    h.channel.Select(NacUrl::NAC_TX_ID, NacUrl::NAC_RX_ID);

    Bytes request = { 0x2E, 0x01, 0x10 };
    request.resize(303, 0x41);
    assert(h.channel.Request(request.data(), request.size(), 2000, h.now));
    IUdsChannel::Status status = IUdsChannel::Status::Waiting;
    int pumps = 0;
    while (status == IUdsChannel::Status::Waiting && pumps++ < 2000)
    {
        h.Pump([&] { status = h.channel.Poll(h.now); });
    }
    // 4.5 s after the request, well beyond the 2 s timeout.
    assert(status == IUdsChannel::Status::Reply);
    assert(h.now - 1000 >= 4500);
    assert(Bytes(h.channel.ReplyData(), h.channel.ReplyData() + h.channel.ReplyLength()) == Hex("6E0110"));
    assert(h.bus.requests.size() == 1 && h.bus.requests[0] == request);
    assert(h.channel.Poll(h.now) == IUdsChannel::Status::Idle);
}

void TestChannelTimeoutAndNegative()
{
    BusHarness h;
    h.nac.answerReset = false;
    h.channel.Select(NacUrl::NAC_TX_ID, NacUrl::NAC_RX_ID);
    const uint8_t reset[] = { 0x11, 0x03 };
    assert(h.channel.Request(reset, sizeof(reset), 500, h.now));
    IUdsChannel::Status status = IUdsChannel::Status::Waiting;
    while (status == IUdsChannel::Status::Waiting)
        h.Pump([&] { status = h.channel.Poll(h.now); });
    assert(status == IUdsChannel::Status::Timeout);

    // Other negative replies end the request.
    const uint8_t unknown[] = { 0x31, 0x01 };
    assert(h.channel.Request(unknown, sizeof(unknown), 500, h.now));
    status = IUdsChannel::Status::Waiting;
    while (status == IUdsChannel::Status::Waiting)
        h.Pump([&] { status = h.channel.Poll(h.now); });
    assert(status == IUdsChannel::Status::Reply);
    assert(h.channel.ReplyLength() == 3 && h.channel.ReplyData()[0] == 0x7F && h.channel.ReplyData()[2] == 0x11);
}

void TestChannelTesterPresent()
{
    BusHarness h;
    h.channel.Select(NacUrl::NAC_TX_ID, NacUrl::NAC_RX_ID);
    h.channel.SetSessionOpen(true, h.now);
    for (int i = 0; i < 500; i++) // 5 s
        h.Pump([&] { assert(h.channel.Poll(h.now) == IUdsChannel::Status::Idle); });
    assert(h.bus.requests.size() == 2);
    assert(h.bus.requests[0] == Hex("3E00") && h.bus.requests[1] == Hex("3E00"));
    h.channel.SetSessionOpen(false, h.now);
    for (int i = 0; i < 500; i++)
        h.Pump([&] { h.channel.Poll(h.now); });
    assert(h.bus.requests.size() == 2);
}

void TestJobOverIsoTp()
{
    BusHarness h;
    h.nac.pendingBeforeWrite = 1;
    h.bus.repliesDelayTicks = 5;
    UdsJobLock lock;
    NacUrlJob job(h.channel, lock);
    assert(job.GetStatus().state == NacUrlJob::State::Idle);

    const uint8_t ip[4] = { 192, 168, 100, 1 };
    assert(job.Start(NacUrlJob::Action::Set, ip));
    assert(job.IsRunning());
    assert(!job.Start(NacUrlJob::Action::Read, nullptr));
    NacUrlJob::Status status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Running && status.step == 1 && status.steps == 9);

    // A frame for another id is not taken.
    BusMessage other{};
    other.id = 0x123;
    assert(!h.channel.Receive(h.now, other));

    bool sawLaterStep = false;
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
    {
        h.Pump([&] { job.Process(h.now); });
        status = job.GetStatus();
        if (status.state == NacUrlJob::State::Running && status.step >= 5)
            sawLaterStep = true;
    }
    assert(sawLaterStep);
    status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Done);
    assert(status.action == NacUrlJob::Action::Set);
    assert(status.hasUrl && status.kind == NacUrl::Kind::Bridge && memcmp(status.ip, ip, 4) == 0);
    assert(strcmp(status.url, BridgeUrl(ip).c_str()) == 0);
    assert(h.bus.requests.back() == Hex("1001"));
    assert(h.nac.traceability == Hex("FD000000010101"));

    // Restore over the same channel.
    assert(job.Start(NacUrlJob::Action::Restore, nullptr));
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
        h.Pump([&] { job.Process(h.now); });
    status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Done && status.kind == NacUrl::Kind::Factory);
    assert(strcmp(status.url, NacUrl::FACTORY_URL) == 0);

    // Read reports the current value without unlocking.
    const size_t before = h.bus.requests.size();
    assert(job.Start(NacUrlJob::Action::Read, nullptr));
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
        h.Pump([&] { job.Process(h.now); });
    status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Done && status.action == NacUrlJob::Action::Read);
    assert(status.kind == NacUrl::Kind::Factory);
    for (size_t i = before; i < h.bus.requests.size(); i++)
        assert(h.bus.requests[i][0] != 0x27 && h.bus.requests[i][0] != 0x2E);

    // Restart without a reply.
    h.nac.answerReset = false;
    assert(job.Start(NacUrlJob::Action::Restart, nullptr));
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
        h.Pump([&] { job.Process(h.now); });
    status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Done && status.restartRequested && !status.hasUrl);
}

void TestJobLoaderMode()
{
    BusHarness h;
    h.nac.pendingBeforeWrite = 1;
    h.bus.repliesDelayTicks = 5;
    UdsJobLock lock;
    NacUrlJob job(h.channel, lock);

    const uint8_t ip[4] = { 192, 168, 100, 1 };
    assert(job.Start(NacUrlJob::Action::Set, ip, NacUrlJob::Mode::Loader));
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
        h.Pump([&] { job.Process(h.now); });
    const NacUrlJob::Status status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Done);
    assert(status.action == NacUrlJob::Action::Set);
    // The loader bootstrap was written and reads back as the loader kind.
    assert(status.hasUrl && status.kind == NacUrl::Kind::Loader && memcmp(status.ip, ip, 4) == 0);
    assert(strcmp(status.url, LoaderUrl(ip).c_str()) == 0);
    assert(h.bus.requests.back() == Hex("1001"));
}

void TestJobFailureStatus()
{
    BusHarness h;
    h.nac.writeReply = Hex("7F2E22");
    UdsJobLock lock;
    NacUrlJob job(h.channel, lock);
    const uint8_t ip[4] = { 10, 0, 0, 1 };
    assert(job.Start(NacUrlJob::Action::Set, ip));
    for (int i = 0; i < 3000 && job.IsRunning(); i++)
        h.Pump([&] { job.Process(h.now); });
    const NacUrlJob::Status status = job.GetStatus();
    assert(status.state == NacUrlJob::State::Failed);
    assert(strcmp(status.error, "Write refused: 7F2E22") == 0);
    assert(h.bus.requests.back() == Hex("1001"));
}
}

int main()
{
    TestUrlBuilder();
    TestLoaderUrlBuilder();
    TestParseIpv4();
    TestClassify();
    TestRunnerSetHappyPath();
    TestRunnerRead();
    TestRunnerWrongZoneLength();
    TestRunnerRefusedWriteClosesSession();
    TestRunnerUnlockRefused();
    TestRunnerNoSessionReplyStillCloses();
    TestRunnerRestart();
    TestChannelPendingExtendsTimeout();
    TestChannelTimeoutAndNegative();
    TestChannelTesterPresent();
    TestJobOverIsoTp();
    TestJobLoaderMode();
    TestJobFailureStatus();
    printf("NAC URL tests passed\n");
    return 0;
}
