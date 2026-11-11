#pragma once

#include <cstddef>
#include <cstdint>

#include "tss463_esp_idf.h"
#include "tss46x_van.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "lib/IVanMessageSender.h"

// TX/ACK/reply only. The application supplies an independent RMT receiver.
class Tss463VanAdapter final : public IVanMessageSender
{
public:
    enum class ChannelMode : uint8_t { SharedTx, Transmit, Query, Ack, Reply };
    struct ChannelConfig
    {
        uint8_t channel;
        ChannelMode mode;
        uint16_t identifier;
        uint8_t payloadCapacity;
        uint8_t slot = 0; // IVanMessageSender ACK/reply slot, independent of channel.
    };

    Tss463VanAdapter(spi_host_device_t host, gpio_num_t miso, gpio_num_t mosi,
                     gpio_num_t sck, gpio_num_t cs, VAN_SPEED speed,
                     const ChannelConfig channels[], size_t count);
    void Start() override;
    void SendNormalFrame(uint16_t identifier, const uint8_t data[], uint8_t length, bool requireAck) override;
    void SendReplyRequestFrame(uint16_t identifier) override;
    bool IsTxPossible() override;
    void SetAckIdentifiers(const uint16_t identifiers[], uint8_t count) override;
    void SetAckIdentifier(uint8_t slot, uint16_t identifier, bool enabled) override;
    void SetQueryRequesterAckEnabled(bool enabled) override;
    void SetRequestedReplyFrame(uint8_t slot, uint16_t identifier, const uint8_t data[], uint8_t length, bool enabled) override;

    Tss463VanAdapter(const Tss463VanAdapter&) = delete;
    Tss463VanAdapter& operator=(const Tss463VanAdapter&) = delete;

private:
    struct Channel
    {
        ChannelConfig config{};
        uint8_t memory = 0;
        uint8_t length = 0;
        uint8_t command = 0;
        uint8_t payload[28]{};
        bool configured = false;
        bool enabled = false;
        bool sharedRoutes = false;
    };
    // Routes are immutable. A physical TX mailbox may serve multiple IDs;
    // its current identifier is kept separately in _channels.
    ChannelConfig _routes[14]{};
    size_t _routeCount = 0;
    spi_host_device_t _host;
    gpio_num_t _miso, _mosi, _sck;
    Tss463EspIdf _spi;
    VAN_SPEED _speed;
    TSS46X_VAN _van;
    Channel _channels[14]{};
    SemaphoreHandle_t _mutex = nullptr;
    bool _valid = true;
    bool _started = false;
    bool _recoveryPending = false;
    int64_t _nextRecoveryUs = 0;
    int64_t _pendingSinceUs = 0;
    uint32_t _recoveryCount = 0;
    bool _requesterAck = true;
    int _pending = -1;

    bool Healthy();
    void RequestRecovery();
    void Recover(); // Caller holds _mutex; never replays an application TX.
    bool EnterIdle(); // Start/recovery only: Idle aborts frames on the wire.
    bool WaitLineQuiet();
    void Activate();
    void WriteChannel(uint8_t channel, bool arm);
    void Service(); // Called only with _mutex held.
    int FindTx(uint16_t identifier, ChannelMode mode) const;
    int FindSlot(uint8_t slot, ChannelMode mode) const;
    void Submit(uint16_t identifier, const uint8_t data[], uint8_t length, bool ack, bool query);
};
