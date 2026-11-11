#include "BoardConfig.h"

#if BOARD_SECOND_CAN_TYPE == 4

#include "Platform/Esp/lib/Tss463VanAdapter.hpp"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/task.h"
#include <cstring>

namespace
{
constexpr const char* Tag = "TSS463-VAN";
constexpr int64_t TxTimeoutUs = 1000000;
constexpr int64_t RecoveryRetryUs = 1000000;
// Longest local/remote frame at 62.5 KTS plus the in-frame reply is ~6 ms.
constexpr int64_t LineQuietTimeoutUs = 8000;
// Transmit Control: MR[7:4] retransmissions after a real TX error (missing
// ACK, code/frame violation); arbitration loss never counts. The library
// writes 0x03, i.e. MR=0: one attempt, so a single missed ACK fails the frame
// (field log: "TX 5E4 failed ... error=04" = ACKE). VER=001 and MT=1 are kept.
constexpr uint8_t MaxRetries = 3;
constexpr uint8_t TransmitControl = static_cast<uint8_t>(MaxRetries << 4) | 0x03;
// SPI and channel operations are serialized across the TX and mailbox tasks.
class Lock
{
    SemaphoreHandle_t _mutex;
public:
    explicit Lock(SemaphoreHandle_t mutex) : _mutex(mutex) { xSemaphoreTake(_mutex, portMAX_DELAY); }
    ~Lock() { xSemaphoreGive(_mutex); }
};
}

Tss463VanAdapter::Tss463VanAdapter(spi_host_device_t host, gpio_num_t miso, gpio_num_t mosi,
                                 gpio_num_t sck, gpio_num_t cs, VAN_SPEED speed,
                                 const ChannelConfig channels[], size_t count)
    : _host(host), _miso(miso), _mosi(mosi), _sck(sck), _spi(host, cs), _speed(speed), _van(&_spi, speed)
{
    _mutex = xSemaphoreCreateMutex();
    _valid = _mutex != nullptr && channels != nullptr && count > 0 && count <= 14;
    unsigned sharedCount = 0;
    for (size_t i = 0; _valid && i < count; ++i)
    {
        const auto& config = channels[i];
        if (config.channel >= 14 || config.identifier > 0xFFF || config.payloadCapacity > 28)
        {
            _valid = false;
            break;
        }
        for (size_t previous = 0; previous < i; ++previous)
        {
            const auto& other = channels[previous];
            if (other.mode == config.mode &&
                ((config.mode == ChannelMode::Ack || config.mode == ChannelMode::Reply)
                    ? other.slot == config.slot : other.identifier == config.identifier))
                _valid = false;
        }
        if (config.mode == ChannelMode::SharedTx) ++sharedCount;
        auto& channel = _channels[config.channel];
        if (channel.configured)
        {
            const bool previousTx = channel.config.mode == ChannelMode::Transmit || channel.config.mode == ChannelMode::Query;
            const bool newTx = config.mode == ChannelMode::Transmit || config.mode == ChannelMode::Query;
            if (!previousTx || !newTx)
            {
                _valid = false;
                break;
            }
            channel.sharedRoutes = true;
            if (config.payloadCapacity > channel.config.payloadCapacity)
                channel.config.payloadCapacity = config.payloadCapacity;
        }
        else channel.config = config;
        channel.configured = true;
        _routes[_routeCount++] = config;
    }
    uint16_t memory = 0;
    bool allocated[14]{};
    for (size_t i = 0; i < _routeCount; ++i)
    {
        const uint8_t number = _routes[i].channel;
        if (allocated[number]) continue;
        _channels[number].memory = static_cast<uint8_t>(memory);
        memory += _channels[number].config.payloadCapacity + 1;
        allocated[number] = true;
    }
    _valid = _valid && memory <= 128 && sharedCount <= 1;
}

bool Tss463VanAdapter::Healthy()
{
    if (_spi.last_error() != ESP_OK || _spi.synchronization_errors() != 0)
    {
        ESP_LOGE(Tag, "SPI/controller fault: %s, synchronization errors=%d",
                 esp_err_to_name(_spi.last_error()), _spi.synchronization_errors());
        if (_started) RequestRecovery();
        return false;
    }
    return true;
}

void Tss463VanAdapter::RequestRecovery()
{
    _started = false;
    _recoveryPending = true;
    _nextRecoveryUs = esp_timer_get_time();
}

void Tss463VanAdapter::Recover()
{
    if (!_recoveryPending || esp_timer_get_time() < _nextRecoveryUs) return;
    // Reset through the library's asynchronous Motorola initialization sequence.
    // This also clears its cumulative synchronization error counter. Merely
    // clearing the ESP-IDF error would leave the original permanent fault latch.
    ++_recoveryCount;
    ESP_LOGW(Tag, "Resetting controller, recovery=%lu pending_channel=%d",
             static_cast<unsigned long>(_recoveryCount), _pending);
    _spi.clear_error();
    // Recreate the library's configuration cache before resetting hardware.
    // Reusing an initialized cache makes reset_channels() activate the line
    // partway through begin(), before initialization has finished.
    _van = TSS46X_VAN(&_spi, _speed);
    _van.begin();
    _spi.register_set(TRANSMITCONTROL, TransmitControl);
    if (Healthy() && EnterIdle())
    {
        for (uint8_t number = 0; number < 14; ++number)
        {
            auto& channel = _channels[number];
            // Preserve desired passive configuration, but discard uncertain TX
            // and query listeners so a reset cannot replay a stale bus command.
            if (channel.config.mode != ChannelMode::Ack && channel.config.mode != ChannelMode::Reply)
                channel.enabled = false;
            WriteChannel(number, channel.enabled);
        }
        Activate();
        if (Healthy())
        {
            _pending = -1;
            _pendingSinceUs = 0;
            _recoveryPending = false;
            _started = true;
            ESP_LOGW(Tag, "Controller recovered; ACK/reply slots restored, pending TX discarded");
            return;
        }
    }
    // Leave a persistently faulty device unavailable; retries are rate limited
    // so SPI faults cannot create a priority-10 reset/logging loop.
    _nextRecoveryUs = esp_timer_get_time() + RecoveryRetryUs;
}

bool Tss463VanAdapter::EnterIdle()
{
    _spi.register_set(COMMANDREGISTER, 0x20);
    const int64_t deadline = esp_timer_get_time() + 5000;
    do
    {
        const uint8_t status = _spi.register_get(LINESTATUS);
        if (!Healthy()) return false;
        if ((status & 0x23) == 0x20) return true;
    } while (esp_timer_get_time() < deadline);
    _spi.register_set(COMMANDREGISTER, 0x10);
    ESP_LOGE(Tag, "Controller did not enter idle: line=%02X", _spi.register_get(LINESTATUS));
    return false;
}

bool Tss463VanAdapter::WaitLineQuiet()
{
    // The datasheet allows channel updates in active mode while TXG and RXG
    // are clear. WriteChannel disables the mailbox before rewriting it and
    // enables it with a single final status write.
    const int64_t deadline = esp_timer_get_time() + LineQuietTimeoutUs;
    do
    {
        const uint8_t status = _spi.register_get(LINESTATUS);
        if (!Healthy()) return false;
        if ((status & 0x03) == 0) return true;
    } while (esp_timer_get_time() < deadline);
    return false;
}

void Tss463VanAdapter::Activate()
{
    // Do not activate a partially programmed mailbox after a failed SPI write.
    if (!Healthy()) return;
    _spi.register_set(COMMANDREGISTER, 0x10);
    Healthy();
}

void Tss463VanAdapter::Start()
{
    if (!_valid)
    {
        ESP_LOGE(Tag, "Invalid channel map (incompatible shared channel, duplicate route/slot or RAM exceeds 128 bytes)");
        return;
    }
    Lock lock(_mutex);
    if (_started) return;
    // Do not silently attach to a bus initialized with unknown pins.
    spi_bus_config_t bus{};
    bus.miso_io_num = _miso;
    bus.mosi_io_num = _mosi;
    bus.sclk_io_num = _sck;
    bus.quadwp_io_num = -1;
    bus.quadhd_io_num = -1;
    esp_err_t result = spi_bus_initialize(_host, &bus, SPI_DMA_DISABLED);
    if (result != ESP_OK)
    {
        ESP_LOGE(Tag, "SPI bus initialization failed: %s", esp_err_to_name(result));
        return;
    }
    result = _spi.begin();
    if (result != ESP_OK)
    {
        ESP_LOGE(Tag, "SPI device initialization failed: %s", esp_err_to_name(result));
        _spi.end();
        spi_bus_free(_host);
        return;
    }
    _van.begin(); // Library owns reset, interface synchronization and VAN speed.
    _spi.register_set(TRANSMITCONTROL, TransmitControl);
    if (!Healthy() || !EnterIdle()) return;
    for (uint8_t channel = 0; channel < 14; ++channel) WriteChannel(channel, false);
    Activate();
    if (!Healthy()) return;
    _started = true;
    TaskHandle_t task = nullptr;
    if (xTaskCreate([](void* arg) {
        auto* adapter = static_cast<Tss463VanAdapter*>(arg);
        for (;;)
        {
            vTaskDelay(pdMS_TO_TICKS(10) > 0 ? pdMS_TO_TICKS(10) : 1);
            Lock lock(adapter->_mutex);
            if (adapter->_started || adapter->_recoveryPending) adapter->Service();
        }
    }, "TSS463-mailboxes", 3072, this, 3, &task) != pdPASS)
    {
        _started = false;
        ESP_LOGE(Tag, "Cannot start mailbox rearm task");
    }
}

void Tss463VanAdapter::WriteChannel(uint8_t number, bool arm)
{
    const auto& channel = _channels[number];
    MessageLengthAndStatusRegister status{};
    status.data.M_L = 1;
    status.data.CHTx = 1;
    status.data.CHRx = 1;
    if (!channel.configured)
    {
        _spi.register_set(CHANNEL_ADDR(number) + 3, status.Value);
        return;
    }
    const bool receiving = channel.config.mode == ChannelMode::Ack || (channel.command & 3) == 3;
    status.data.M_L = (receiving ? channel.config.payloadCapacity : channel.length) + 1;
    if (arm) status.data.CHTx = status.data.CHRx = 0;
    MessagePointerRegister pointer{};
    pointer.data.M_P = channel.memory;
    pointer.data.DRAK = receiving && (channel.config.mode != ChannelMode::Ack && !_requesterAck);
    const uint16_t id = channel.config.identifier;
    // Status is written last: never expose a half-written payload to VAN DMA.
    _spi.register_set(CHANNEL_ADDR(number) + 3, static_cast<uint8_t>(status.Value | 3));
    const uint8_t tag[] = { static_cast<uint8_t>(id >> 4),
        static_cast<uint8_t>((id << 4) | channel.command), pointer.Value };
    _spi.registers_set(CHANNEL_ADDR(number), tag, sizeof(tag));
    const uint8_t mask[] = { 0xFF, 0xF0 }; // Exact match, including identifier zero.
    _spi.registers_set(CHANNEL_ADDR(number) + 6, mask, sizeof(mask));
    if (!receiving && channel.length > 0)
        _spi.registers_set(GETMAIL(channel.memory + 1), channel.payload, channel.length);
    _spi.register_set(CHANNEL_ADDR(number) + 3, status.Value);
}

void Tss463VanAdapter::Service()
{
    if (_recoveryPending)
    {
        Recover();
        return;
    }
    if (!_started) return;
    if (!Healthy()) return;
    // Check before passive rearming: a failing ACK channel must not prevent
    // the pending-TX watchdog from running on a higher-numbered TX channel.
    if (_pending >= 0 && esp_timer_get_time() - _pendingSinceUs >= TxTimeoutUs)
    {
        const uint8_t status = _van.message_available(_pending).Value;
        if (!Healthy()) return;
        const bool receivedQuery = (_channels[_pending].command & 3) == 3 && (status & 1);
        if ((status & 0x06) == 0 && !receivedQuery)
        {
            const uint8_t line = _spi.register_get(LINESTATUS);
            const uint8_t transmit = _spi.register_get(TRANSMITSTATUS);
            const uint8_t last = _spi.register_get(LASTMESSAGESTATUS);
            const uint8_t error = _spi.register_get(LASTERRORSTATUS);
            const uint8_t interrupts = _spi.register_get(INTERRUPTSTATUS);
            if (!Healthy()) return;
            ESP_LOGW(Tag, "TX timeout: id=%03X channel=%d status=%02X line=%02X tx=%02X last=%02X error=%02X irq=%02X",
                     _channels[_pending].config.identifier, _pending, status, line, transmit, last, error, interrupts);
            RequestRecovery();
            return;
        }
    }
    bool lineBusy = false; // Bound the time spent under the mutex per pass.
    for (uint8_t number = 0; number < 14; ++number)
    {
        auto& channel = _channels[number];
        if (!channel.configured || !channel.enabled) continue;
        const auto status = _van.message_available(number);
        if (!Healthy()) return;
        const bool query = (channel.command & 3) == 3;
        const bool illegalQuery = query && status.data.CHRx && !status.data.CHTx;
        if (_pending == number && (status.data.CHTx || status.data.CHER || illegalQuery))
        {
            if (status.data.CHER)
                ESP_LOGW(Tag, "TX %03X failed: status=%02X last=%02X error=%02X", channel.config.identifier,
                         status.Value, _spi.register_get(LASTMESSAGESTATUS), _spi.register_get(LASTERRORSTATUS));
            if (illegalQuery)
                ESP_LOGW(Tag, "Query %03X received a competing reply before TX; disabling illegal channel state=%02X",
                         channel.config.identifier, status.Value);
            // Dedicated queries can keep a deferred listener (CHTx=1, CHRx=0).
            // Aliased TX/query mailboxes return to inactive after each operation;
            // their next route starts from a disabled, reconfigured channel.
            // An illegal query is received-before-transmitted (datasheet p45).
            if (!query || status.data.CHER || illegalQuery || channel.sharedRoutes)
            {
                WaitLineQuiet();
                WriteChannel(number, false);
                if (!Healthy()) return;
            }
            channel.enabled = false;
            _pending = -1;
        }
        else if ((channel.config.mode == ChannelMode::Ack || channel.config.mode == ChannelMode::Reply)
                 && (status.data.CHRx || status.data.CHER))
        {
            // RMT delivers the frame. Re-arm only after the hardware finished;
            // ACK and RTR takeover themselves always happen in the controller.
            // Never enter Idle here: Idle stops the line immediately and
            // aborts a local TX or in-frame reply already on the wire.
            // A busy line defers the re-arm to the next service pass.
            if (lineBusy || !WaitLineQuiet())
            {
                lineBusy = true;
                continue;
            }
            WriteChannel(number, true);
            if (!Healthy()) return;
        }
    }
}

int Tss463VanAdapter::FindTx(uint16_t identifier, ChannelMode mode) const
{
    int fallback = -1;
    for (size_t i = 0; i < _routeCount; ++i)
    {
        const auto& route = _routes[i];
        if (route.mode == mode && route.identifier == identifier) return static_cast<int>(i);
        if (route.mode == ChannelMode::SharedTx) fallback = static_cast<int>(i);
    }
    return fallback;
}

int Tss463VanAdapter::FindSlot(uint8_t slot, ChannelMode mode) const
{
    for (int i = 0; i < 14; ++i)
        if (_channels[i].configured && _channels[i].config.mode == mode && _channels[i].config.slot == slot) return i;
    return -1;
}

bool Tss463VanAdapter::IsTxPossible()
{
    if (!_valid) return false;
    Lock lock(_mutex);
    Service();
    return _started && _pending < 0;
}

void Tss463VanAdapter::Submit(uint16_t identifier, const uint8_t data[], uint8_t length, bool ack, bool query)
{
    if (!_valid || identifier > 0xFFF || length > 28 || (length && !data)) return;
    Lock lock(_mutex);
    Service();
    if (!_started || _pending >= 0) return;
    const int route = FindTx(identifier, query ? ChannelMode::Query : ChannelMode::Transmit);
    if (route < 0 || length > _routes[route].payloadCapacity)
    {
        ESP_LOGE(Tag, "No suitable TX channel for %03X, length=%u", identifier, length);
        return;
    }
    const uint8_t number = _routes[route].channel;
    // Submission only rewrites this disabled mailbox, so it proceeds even if
    // the line stays busy; waiting only avoids disabling a listener mid-frame.
    WaitLineQuiet();
    auto& channel = _channels[number];
    channel.config.identifier = identifier;
    channel.command = query ? 0xF : (ack ? 0xC : 0x8);
    channel.length = length;
    if (length) std::memcpy(channel.payload, data, length);
    WriteChannel(number, true);
    channel.enabled = true;
    _pending = number;
    _pendingSinceUs = esp_timer_get_time();
    Healthy();
}

void Tss463VanAdapter::SendNormalFrame(uint16_t identifier, const uint8_t data[], uint8_t length, bool requireAck)
{
    Submit(identifier, data, length, requireAck, false);
}

void Tss463VanAdapter::SendReplyRequestFrame(uint16_t identifier)
{
    Submit(identifier, nullptr, 0, true, true);
}

void Tss463VanAdapter::SetQueryRequesterAckEnabled(bool enabled)
{
    if (!_valid) return;
    Lock lock(_mutex);
    _requesterAck = enabled; // Applied to subsequent requests.
}

void Tss463VanAdapter::SetAckIdentifiers(const uint16_t identifiers[], uint8_t count)
{
    if (!_valid || (count && !identifiers)) return;
    for (unsigned slot = 0; slot < count; ++slot)
    {
        if (identifiers[slot] > 0xFFF || FindSlot(slot, ChannelMode::Ack) < 0)
        {
            ESP_LOGE(Tag, "ACK list cannot be represented by the channel map");
            return;
        }
    }
    for (const auto& channel : _channels)
    {
        if (!channel.configured || channel.config.mode != ChannelMode::Ack) continue;
        const uint8_t slot = channel.config.slot;
        SetAckIdentifier(slot, slot < count ? identifiers[slot] : 0, slot < count);
    }
}

void Tss463VanAdapter::SetAckIdentifier(uint8_t slot, uint16_t identifier, bool enabled)
{
    if (!_valid || identifier > 0xFFF) return;
    Lock lock(_mutex);
    const int number = FindSlot(slot, ChannelMode::Ack);
    if (!_started || number < 0)
    {
        ESP_LOGE(Tag, "ACK slot %u is unavailable", slot);
        return;
    }
    WaitLineQuiet();
    auto& channel = _channels[number];
    channel.config.identifier = identifier;
    channel.command = 0x9; // Normal receive; DRAK=0 allows requested ACK.
    channel.enabled = enabled;
    WriteChannel(number, enabled);
    Healthy();
}

void Tss463VanAdapter::SetRequestedReplyFrame(uint8_t slot, uint16_t identifier, const uint8_t data[], uint8_t length, bool enabled)
{
    if (!_valid || identifier > 0xFFF || length > 28 || (enabled && length && !data)) return;
    Lock lock(_mutex);
    const int number = FindSlot(slot, ChannelMode::Reply);
    if (!_started || number < 0 || length > _channels[number].config.payloadCapacity)
    {
        ESP_LOGE(Tag, "Reply slot %u unavailable or too small", slot);
        return;
    }
    WaitLineQuiet();
    auto& channel = _channels[number];
    channel.config.identifier = identifier;
    channel.command = 0xA; // Hardware immediate reply (RNW=1, RTR=0).
    channel.length = enabled ? length : 0;
    if (enabled && length) std::memcpy(channel.payload, data, length);
    channel.enabled = enabled;
    WriteChannel(number, enabled);
    Healthy();
}

#endif
