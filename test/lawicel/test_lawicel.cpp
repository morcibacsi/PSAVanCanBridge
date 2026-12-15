// The Lawicel (SLCAN) session behind /slcan (src/Protocol/Lawicel/LawicelSession.hpp):
// commands, replies, transmit parsing and receive lines. Run with
// python test/lawicel/run_tests.py.
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "Protocol/Lawicel/LawicelSession.hpp"

static int failures = 0;
static void Check(bool ok, const char* what)
{
    if (!ok)
    {
        std::printf("FAIL: %s\n", what);
        failures++;
    }
}

struct Sent
{
    uint16_t id;
    std::vector<uint8_t> data;
};

struct Bus
{
    std::vector<Sent> sent;
    bool accept = true;

    static bool Transmit(void* context, uint16_t id, uint8_t length, const uint8_t* data)
    {
        auto* bus = static_cast<Bus*>(context);
        if (!bus->accept) return false;
        bus->sent.push_back({id, std::vector<uint8_t>(data, data + length)});
        return true;
    }
};

static std::string Feed(LawicelSession& session, const std::string& text)
{
    char reply[256];
    const size_t length = session.Feed(reinterpret_cast<const uint8_t*>(text.data()), text.size(), reply, sizeof(reply));
    return std::string(reply, length);
}

static std::string Line(uint32_t id, std::vector<uint8_t> data, bool timestamps = false, uint64_t timeMs = 0)
{
    char out[LawicelSession::MaxFrameLineLength];
    const size_t length = LawicelSession::FormatFrame(id, static_cast<uint8_t>(data.size()), data.data(), timestamps, timeMs, out, sizeof(out));
    return std::string(out, length);
}

int main()
{
    {
        Bus bus;
        LawicelSession session(&Bus::Transmit, &bus);
        Check(Feed(session, "\r\r\r") == "\r\r\r", "bare CRs are acknowledged");
        Check(Feed(session, "V\r") == "V1013\r", "version");
        Check(Feed(session, "S6\r") == "\r", "bit rate accepted while closed");
        Check(Feed(session, "S9\r") == "\a", "unknown bit rate refused");
        Check(Feed(session, "t1232AABB\r") == "\a", "transmit refused while closed");
        Check(!session.IsStreaming(), "closed after start");
        Check(Feed(session, "O\r") == "\r", "open");
        Check(session.GetChannel() == LawicelSession::Channel::Open, "channel open");
        Check(Feed(session, "O\r") == "\a", "open twice refused");
        Check(Feed(session, "S6\r") == "\a", "bit rate refused while open");
        Check(Feed(session, "F\r") == "F00\r", "status flags");

        Check(Feed(session, "t1232AABB\r") == "z\r", "transmit accepted");
        Check(bus.sent.size() == 1 && bus.sent[0].id == 0x123 && bus.sent[0].data == std::vector<uint8_t>({0xAA, 0xBB}), "transmit frame");
        Check(Feed(session, "t7FF0\r") == "z\r", "empty frame accepted");
        Check(bus.sent.size() == 2 && bus.sent[1].id == 0x7FF && bus.sent[1].data.empty(), "empty frame sent");
        Check(Feed(session, "t0a881122334455667788\r") == "z\r", "lower-case hex, 8 bytes");
        Check(bus.sent.size() == 3 && bus.sent[2].id == 0x0A8 && bus.sent[2].data.size() == 8 && bus.sent[2].data[7] == 0x88, "8 byte frame");

        Check(Feed(session, "t8001AA\r") == "\a", "11-bit id limit");
        Check(Feed(session, "t1239\r") == "\a", "dlc above 8");
        Check(Feed(session, "t1232AA\r") == "\a", "too few data bytes");
        Check(Feed(session, "t1231AABB\r") == "\a", "too many data bytes");
        Check(Feed(session, "t1231AG\r") == "\a", "bad hex");
        Check(Feed(session, "T123456781AA\r") == "\a", "extended frames unsupported");
        Check(Feed(session, "r1230\r") == "\a", "remote frames unsupported");
        Check(bus.sent.size() == 3, "refused frames not sent");

        bus.accept = false;
        Check(Feed(session, "t1231AA\r") == "\a", "full queue refused");
        bus.accept = true;

        // Commands split across frames, several in one, CRLF endings.
        Check(Feed(session, "t12") == "", "partial command waits");
        Check(Feed(session, "31AA\rt3210\r\n") == "z\rz\r", "split and joined commands");
        Check(bus.sent.size() == 5 && bus.sent[3].id == 0x123 && bus.sent[4].id == 0x321, "split command sent");

        // An overlong line is one error, then parsing goes on.
        Check(Feed(session, std::string(100, 'x') + "\rV\r") == "\aV1013\r", "overlong line");

        Check(Feed(session, "C\r") == "\r", "close");
        Check(!session.IsStreaming(), "closed");
        Check(Feed(session, "C\r") == "\r", "close while closed is accepted");
        Check(Feed(session, "F\r") == "\a", "status refused while closed");
    }

    {
        Bus bus;
        LawicelSession session(&Bus::Transmit, &bus);
        Check(Feed(session, "L\r") == "\r", "listen only");
        Check(session.IsStreaming(), "listen only streams");
        Check(Feed(session, "t1231AA\r") == "\a", "no transmit in listen only");
        Check(bus.sent.empty(), "listen only sends nothing");

        Check(Feed(session, "Z1\r") == "\r", "timestamps on");
        Check(session.TimestampsEnabled(), "timestamps flag");
        Check(Feed(session, "Z2\r") == "\a", "bad timestamp flag");
        session.Reset();
        Check(!session.TimestampsEnabled() && !session.IsStreaming(), "reset");
    }

    {
        Bus bus;
        LawicelSession session(&Bus::Transmit, &bus);
        session.SetBusSupported(false);
        Check(Feed(session, "O\r") == "\a", "open refused on an unsupported bus");
        Check(Feed(session, "L\r") == "\a", "listen refused on an unsupported bus");
        Check(Feed(session, "V\r") == "V1013\r", "info still answered on an unsupported bus");
    }

    Check(Line(0x0F6, {0x8E, 0x00, 0x01}) == "t0F638E0001\r", "receive line");
    Check(Line(0x7FF, {}) == "t7FF0\r", "empty receive line");
    Check(Line(0x036, {1, 2, 3, 4, 5, 6, 7, 8}, true, 61234) == "t0368010203040506070804D2\r", "receive line with timestamp");
    Check(Line(0x8C4, {1}).empty(), "id above 0x7FF not shown");
    Check(Line(0x123, std::vector<uint8_t>(9, 0)).empty(), "more than 8 bytes not shown");

    if (failures > 0)
    {
        std::printf("%d lawicel test(s) failed\n", failures);
        return 1;
    }
    std::printf("lawicel tests passed\n");
    return 0;
}
