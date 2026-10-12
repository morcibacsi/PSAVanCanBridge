#include <algorithm>
#include <cassert>
#include <cstdio>
#include <cstring>
#include <vector>

#include "Protocol/Diagnostics/DiagnosticsContainer.hpp"

namespace
{
class RecordingTransport : public ITransportLayer
{
public:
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

class NoDelay : public IDelayProvider
{
public:
    void DelayMilliseconds(uint32_t) override { assert(false); }
};

void ReceiveFrame(DiagnosticsContainer& diagnostics, CarState& state, uint16_t id,
                  const uint8_t* bytes, size_t length)
{
    BusMessage message{};
    message.id = id;
    message.dataLength = length;
    memcpy(message.data, bytes, length);
    state.CurrenTime += 10;
    assert(diagnostics.CanParseMessage(message));
    diagnostics.ParseMessage(message);
}

void ReceivePayload(DiagnosticsContainer& diagnostics, CarState& state, uint16_t id,
                    const std::vector<uint8_t>& payload)
{
    uint8_t frame[8]{};
    if (payload.size() <= 7)
    {
        frame[0] = payload.size();
        memcpy(frame + 1, payload.data(), payload.size());
        ReceiveFrame(diagnostics, state, id, frame, payload.size() + 1);
        return;
    }
    frame[0] = 0x10;
    frame[1] = payload.size();
    memcpy(frame + 2, payload.data(), 6);
    ReceiveFrame(diagnostics, state, id, frame, 8);
    size_t offset = 6;
    uint8_t sequence = 1;
    while (offset < payload.size())
    {
        const size_t length = std::min(size_t(7), payload.size() - offset);
        frame[0] = 0x20 | sequence++;
        memcpy(frame + 1, payload.data() + offset, length);
        ReceiveFrame(diagnostics, state, id, frame, length + 1);
        offset += length;
    }
}

void ExpectRequest(const BusMessage& frame, uint16_t txId, const std::vector<uint8_t>& payload)
{
    assert(frame.id == txId);
    assert(frame.dataLength == payload.size() + 1);
    assert(frame.data[0] == payload.size());
    assert(memcmp(frame.data + 1, payload.data(), payload.size()) == 0);
}
}

int main()
{
    const char* settingsPath = ".pio/headunit_vin_tests/settings.json";
    CarState state;
    ConfigFile config(&state, settingsPath);
    RecordingTransport transport;
    NoDelay delay;
    DiagnosticsContainer diagnostics(&state, &transport, &config, delay);

    // Reuse the same handler to exercise both repeated reads and CAN-ID changes.
    for (uint8_t radio : {1, 2, 3, 6, 1, 6})
    {
        const bool nac = radio == TpMessageHandler_760::RadioTypeNac;
        const uint16_t txId = nac ? 0x764 : 0x760;
        const uint16_t rxId = nac ? 0x664 : 0x660;
        const uint8_t session = nac ? 0x03 : 0xC0;
        const uint8_t address = radio == 1 ? 0xCC : 0xB0;
        const std::vector<uint8_t> request = nac ? std::vector<uint8_t>{0x22, 0xF1, 0x90}
                                               : std::vector<uint8_t>{0x21, address};
        const char* vin = nac ? "VF30ERHHACS157783" : "VF123456789012345";
        memset(state.VIN_FOR_HEADUNIT, 'X', 17);
        state.RADIO_TYPE = radio;
        transport.sent.clear();
        diagnostics.ProcessImmediateSignal(ImmediateSignal::StartVinRead);
        assert(transport.sent.size() == 1);
        ExpectRequest(transport.sent[0], txId, {0x10, session});

        BusMessage wrongBus{};
        wrongBus.id = nac ? 0x660 : 0x664;
        assert(!diagnostics.CanParseMessage(wrongBus));
        ReceivePayload(diagnostics, state, rxId, {0x50, uint8_t(session ^ 1)});
        assert(transport.sent.size() == 1);
        ReceivePayload(diagnostics, state, rxId,
                       nac ? std::vector<uint8_t>{0x50, 0x03, 0x00, 0xC8, 0x00, 0x14}
                           : std::vector<uint8_t>{0x50, 0xC0});
        assert(transport.sent.size() == 2);
        ExpectRequest(transport.sent[1], txId, request);

        std::vector<uint8_t> response = request;
        response[0] += 0x40;
        ReceivePayload(diagnostics, state, rxId, response); // Missing all VIN bytes.
        assert(state.VIN_FOR_HEADUNIT[0] == 'X');
        response.insert(response.end(), vin, vin + 17);
        auto wrongIdentifier = response;
        wrongIdentifier[request.size() - 1] ^= 1;
        ReceivePayload(diagnostics, state, rxId, wrongIdentifier);
        assert(state.VIN_FOR_HEADUNIT[0] == 'X');
        ReceivePayload(diagnostics, state, rxId, {0x7F, request[0], 0x31});
        assert(state.VIN_FOR_HEADUNIT[0] == 'X');

        transport.sent.clear();
        ReceivePayload(diagnostics, state, rxId, response);
        assert(transport.sent.size() == 1);
        const auto& flowControl = transport.sent[0];
        assert(flowControl.id == txId && flowControl.dataLength == 3);
        assert(flowControl.data[0] == 0x30 && flowControl.data[1] == 0 && flowControl.data[2] == 0);
        assert(memcmp(state.VIN_FOR_HEADUNIT, vin, 17) == 0);
        assert(!state.SAVE_CONFIG); // Completion callback wrote the configuration.
        CarState reloadedState;
        ConfigFile saved(&reloadedState, settingsPath);
        assert(saved.Read());
        assert(memcmp(reloadedState.VIN_FOR_HEADUNIT, vin, 17) == 0);
        assert(reloadedState.RADIO_TYPE == radio);
    }
    std::remove(settingsPath);
    puts("RD43/RD45/NAC VIN reads, response validation, device switching and persistence passed.");
}
