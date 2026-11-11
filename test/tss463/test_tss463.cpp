#include "Platform/Esp/lib/Tss463VanAdapter.hpp"
#include <cassert>
#include <cstdio>
#include "esp_timer.h"

using Adapter = Tss463VanAdapter;
using Mode = Adapter::ChannelMode;
using Config = Adapter::ChannelConfig;
int main()
{
    const Config config[] = {
        {13, Mode::SharedTx, 0, 28}, {10, Mode::Transmit, 0x5E4, 2},
        {11, Mode::Query, 0x564, 28}, {0, Mode::Ack, 0x8C4, 28, 0},
        {1, Mode::Ack, 0x9C4, 2, 1}, {2, Mode::Ack, 0x744, 12, 2},
        {5, Mode::Reply, 0x4EC, 12, 0}
    };
    Adapter adapter(SPI2_HOST, 5, 33, 25, 32, VAN_125KBPS, config, 7);
    auto& hw = *Tss463EspIdf::latest;
    adapter.Start();
    assert(adapter.IsTxPossible());
    assert(hw.registers[TRANSMITCONTROL] == 0x33); // MR=3 retries, VER=001, MT=1.
    for (int channel = 0; channel < 14; ++channel) assert((hw.registers[CHANNEL_ADDR(channel) + 3] & 3) == 3);
    assert((hw.registers[CHANNEL_ADDR(13) + 2] & 0x7F) == 0);
    assert((hw.registers[CHANNEL_ADDR(5) + 2] & 0x7F) == 106);
    uint8_t data[28];
    for (int i = 0; i < 28; ++i) data[i] = i + 1;
    adapter.SendNormalFrame(0x5E4, data, 2, true);
    assert((hw.registers[CHANNEL_ADDR(10) + 1] & 15) == 0xC);
    assert(hw.registers[CHANNEL_ADDR(10) + 3] == 3 * 8);
    assert(hw.registers[GETMAIL(30)] == 1 && hw.registers[GETMAIL(31)] == 2);
    assert(!adapter.IsTxPossible());
    auto before = hw.writes.size();
    adapter.SendNormalFrame(0x824, data, 28, false);
    assert(hw.writes.size() == before); // Pending TX is never overwritten.
    hw.registers[CHANNEL_ADDR(10) + 3] |= 2;
    assert(adapter.IsTxPossible());
    adapter.SendNormalFrame(0x824, data, 28, false);
    assert((hw.registers[CHANNEL_ADDR(13) + 1] & 15) == 8);
    assert(hw.registers[GETMAIL(28)] == 28);
    assert((hw.registers[CHANNEL_ADDR(10) + 3] & 3) == 3); // No replay of old TX.
    hw.registers[CHANNEL_ADDR(13) + 3] |= 4;
    assert(adapter.IsTxPossible()); // TX error releases submission.
    before = hw.writes.size();
    adapter.SendNormalFrame(0x5E4, data, 3, true);
    adapter.SendNormalFrame(0x1000, data, 2, true);
    adapter.SendNormalFrame(0x123, nullptr, 2, true);
    adapter.SendNormalFrame(0x123, data, 29, true);
    assert(hw.writes.size() == before);
    adapter.SendReplyRequestFrame(0x564);
    assert((hw.registers[CHANNEL_ADDR(11) + 1] & 15) == 15);
    assert(hw.registers[CHANNEL_ADDR(11) + 3] == 29 * 8);
    assert((hw.registers[CHANNEL_ADDR(11) + 2] & 0x80) == 0);
    hw.registers[CHANNEL_ADDR(11) + 3] |= 3;
    assert(adapter.IsTxPossible());
    adapter.SetQueryRequesterAckEnabled(false);
    adapter.SendReplyRequestFrame(0xADC);
    assert((hw.registers[CHANNEL_ADDR(13) + 2] & 0x80) != 0);
    hw.registers[CHANNEL_ADDR(13) + 3] |= 2;
    assert(adapter.IsTxPossible()); // Deferred-wait state releases TX.
    assert((hw.registers[CHANNEL_ADDR(13) + 3] & 3) == 2); // Listener remains armed.
    const uint16_t ackIds[] = {0x8C4, 0x9C4, 0x744};
    adapter.SetAckIdentifiers(ackIds, 3);
    assert((hw.registers[CHANNEL_ADDR(0) + 1] & 15) == 9);
    assert((hw.registers[CHANNEL_ADDR(0) + 2] & 0x80) == 0);
    hw.registers[CHANNEL_ADDR(0) + 3] |= 1;
    assert(adapter.IsTxPossible());
    assert((hw.registers[CHANNEL_ADDR(0) + 3] & 7) == 0);
    adapter.SetAckIdentifier(1, 0x9C4, false);
    assert((hw.registers[CHANNEL_ADDR(1) + 3] & 3) == 3);
    adapter.SetRequestedReplyFrame(0, 0x4EC, data, 12, true);
    assert((hw.registers[CHANNEL_ADDR(5) + 1] & 15) == 0xA);
    assert(hw.registers[GETMAIL(107)] == 1 && hw.registers[GETMAIL(118)] == 12);
    hw.registers[CHANNEL_ADDR(5) + 3] |= 3;
    assert(adapter.IsTxPossible());
    assert((hw.registers[CHANNEL_ADDR(5) + 3] & 7) == 0);
    adapter.SetRequestedReplyFrame(0, 0x4EC, nullptr, 0, false);
    assert((hw.registers[CHANNEL_ADDR(5) + 3] & 3) == 3);
    // Field log: 8C4 is ACKed, its feedback 564 query goes on the wire and the
    // ACK re-arm used to enter Idle, aborting the query (CHER). A re-arm must
    // wait for a quiet line and never issue Idle while the controller runs.
    const int idleBefore = hw.idleCommands;
    adapter.SendReplyRequestFrame(0x564);
    hw.busy = true;
    hw.registers[CHANNEL_ADDR(0) + 3] |= 1; // 8C4 received and ACKed.
    assert(!adapter.IsTxPossible());
    assert((hw.registers[CHANNEL_ADDR(0) + 3] & 1) == 1); // Re-arm deferred.
    hw.busy = false;
    hw.registers[CHANNEL_ADDR(11) + 3] |= 3; // In-frame reply received.
    assert(adapter.IsTxPossible());
    assert((hw.registers[CHANNEL_ADDR(0) + 3] & 7) == 0); // ACK re-armed.
    hw.busy = true;
    adapter.SendNormalFrame(0x5E4, data, 2, true); // Disabled mailbox: proceeds.
    hw.busy = false;
    assert((hw.registers[CHANNEL_ADDR(10) + 3] & 3) == 0);
    hw.registers[CHANNEL_ADDR(10) + 3] |= 2;
    assert(adapter.IsTxPossible());
    adapter.SetRequestedReplyFrame(0, 0x4EC, data, 12, true);
    adapter.SetRequestedReplyFrame(0, 0x4EC, nullptr, 0, false);
    assert(hw.idleCommands == idleBefore);
    // Runtime SPI errors used to latch _started=false forever.
    hw.error = 1;
    assert(!adapter.IsTxPossible());
    assert(adapter.IsTxPossible());
    assert(hw.error == 0 && hw.resetCount == 2);
    assert(hw.registers[TRANSMITCONTROL] == 0x33); // Recovery restores retries.
    assert((hw.registers[CHANNEL_ADDR(0) + 3] & 3) == 0);
    assert((hw.registers[CHANNEL_ADDR(1) + 3] & 3) == 3);
    assert((hw.registers[CHANNEL_ADDR(5) + 3] & 3) == 3);
    adapter.SetRequestedReplyFrame(0, 0x4EC, data, 12, true);
    adapter.SendNormalFrame(0x824, data, 28, false);
    mockTimeUs += 1000001; // Arbitration/stuck hardware never marks TX complete.
    assert(!adapter.IsTxPossible());
    assert(adapter.IsTxPossible());
    assert(hw.resetCount == 3);
    assert((hw.registers[CHANNEL_ADDR(13) + 3] & 3) == 3);
    assert((hw.registers[CHANNEL_ADDR(5) + 3] & 3) == 0);
    assert(hw.registers[GETMAIL(118)] == 12); // Prepared reply restored.
    adapter.SendNormalFrame(0x5E4, data, 2, false);
    hw.registers[CHANNEL_ADDR(10) + 3] |= 2;
    mockTimeUs += 1000001;
    assert(adapter.IsTxPossible());
    assert(hw.resetCount == 3); // Delayed servicing of completed TX needs no reset.
    // Cumulative synchronization errors are cleared by controller init.
    hw.syncErrors = 1;
    assert(!adapter.IsTxPossible());
    assert(adapter.IsTxPossible());
    assert(hw.syncErrors == 0 && hw.resetCount == 4);
    // Persistent hardware failure remains unavailable; do not reset every poll.
    hw.failReset = true;
    hw.syncErrors = 1;
    assert(!adapter.IsTxPossible());
    assert(!adapter.IsTxPossible());
    const int resets = hw.resetCount;
    for (int i = 0; i < 20; ++i) assert(!adapter.IsTxPossible());
    assert(hw.resetCount == resets);
    hw.failReset = false;
    mockTimeUs += 1000001;
    assert(adapter.IsTxPossible());
    assert(hw.resetCount == resets + 1);

    // The deployed map uses one physical mailbox for the event query and
    // periodic 5E4 TX. Each immutable route retains its own payload bound.
    const Config pairedMap[] = {
        {13, Mode::SharedTx, 0, 28}, {10, Mode::Transmit, 0x5E4, 2},
        {10, Mode::Query, 0x564, 28}, {0, Mode::Ack, 0x8C4, 6, 0},
        {1, Mode::Ack, 0x9C4, 2, 1}, {2, Mode::Ack, 0x744, 12, 2},
        {5, Mode::Reply, 0x4EC, 12, 0}
    };
    Adapter paired(SPI2_HOST, 5, 33, 25, 32, VAN_125KBPS, pairedMap, 7);
    auto& pairHw = *Tss463EspIdf::latest;
    paired.Start();
    assert(paired.IsTxPossible());
    assert((pairHw.registers[CHANNEL_ADDR(10) + 2] & 0x7F) == 29);
    assert((pairHw.registers[CHANNEL_ADDR(5) + 2] & 0x7F) == 81); // 94 bytes total.
    for (int cycle = 0; cycle < 100; ++cycle)
    {
        paired.SendNormalFrame(0x5E4, data, 2, true);
        assert(pairHw.registers[CHANNEL_ADDR(10)] == 0x5E);
        assert(pairHw.registers[CHANNEL_ADDR(10) + 1] == 0x4C);
        assert(pairHw.registers[CHANNEL_ADDR(10) + 3] == 24);
        auto count = pairHw.writes.size();
        paired.SendReplyRequestFrame(0x564);
        assert(pairHw.writes.size() == count); // Pending periodic frame untouched.
        pairHw.registers[CHANNEL_ADDR(10) + 3] |= 2;
        assert(paired.IsTxPossible());
        paired.SendReplyRequestFrame(0x564);
        assert(pairHw.registers[CHANNEL_ADDR(10)] == 0x56);
        assert(pairHw.registers[CHANNEL_ADDR(10) + 1] == 0x4F);
        assert(pairHw.registers[CHANNEL_ADDR(10) + 3] == 232);
        assert((pairHw.registers[CHANNEL_ADDR(11) + 3] & 3) == 3);
        // Alternate immediate response and no immediate responder.
        pairHw.registers[CHANNEL_ADDR(10) + 3] |= cycle % 2 ? 3 : 2;
        assert(paired.IsTxPossible());
        assert((pairHw.registers[CHANNEL_ADDR(10) + 3] & 3) == 3);
    }
    before = pairHw.writes.size();
    paired.SendNormalFrame(0x5E4, data, 3, true);
    assert(pairHw.writes.size() == before); // Physical capacity 28 does not relax 5E4's 2-byte limit.
    paired.SendReplyRequestFrame(0x564);
    pairHw.registers[CHANNEL_ADDR(10) + 3] |= 1; // Competing reply wins before local query TX.
    assert(paired.IsTxPossible());
    assert((pairHw.registers[CHANNEL_ADDR(10) + 3] & 7) == 3);
    assert(pairHw.resetCount == 1); // Illegal query cleaned without a global reset.
    paired.SendNormalFrame(0x5E4, data, 2, true);
    assert(pairHw.registers[CHANNEL_ADDR(10)] == 0x5E);
    assert(pairHw.registers[CHANNEL_ADDR(10) + 1] == 0x4C);

    const Config badMaps[][2] = {
        {{0, Mode::SharedTx, 0, 28}, {0, Mode::Transmit, 1, 2}},
        {{0, Mode::SharedTx, 0, 28}, {1, Mode::SharedTx, 1, 28}},
        {{0, Mode::Transmit, 1, 2}, {1, Mode::Transmit, 1, 2}},
        {{0, Mode::Ack, 1, 2, 0}, {1, Mode::Ack, 2, 2, 0}},
        {{0, Mode::Transmit, 1, 29}, {1, Mode::Transmit, 2, 2}},
        {{14, Mode::Transmit, 1, 2}, {1, Mode::Transmit, 2, 2}},
        {{0, Mode::Transmit, 1, 2}, {0, Mode::Ack, 2, 2, 0}},
        {{0, Mode::Query, 1, 28}, {0, Mode::Reply, 2, 2, 0}},
    };
    for (const auto& map : badMaps)
    {
        Adapter invalid(SPI2_HOST, 5, 33, 25, 32, VAN_125KBPS, map, 2);
        invalid.Start();
        assert(!invalid.IsTxPossible());
        assert(Tss463EspIdf::latest->writes.empty());
    }
    const Config overflow[] = {
        {0, Mode::Transmit, 1, 28}, {1, Mode::Transmit, 2, 28},
        {2, Mode::Transmit, 3, 28}, {3, Mode::Transmit, 4, 28}, {4, Mode::Transmit, 5, 28}
    };
    Adapter invalid(SPI2_HOST, 5, 33, 25, 32, VAN_125KBPS, overflow, 5);
    invalid.Start();
    assert(!invalid.IsTxPossible());
    assert(Tss463EspIdf::latest->writes.empty());
    std::puts("TSS463 adapter tests passed");
}
