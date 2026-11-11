#pragma once
#include "itss46x.h"
#include "tss46x_definitions.h"
#include <cassert>
#include <vector>
#include <utility>
using gpio_num_t = int;
using spi_host_device_t = int;
using esp_err_t = int;
constexpr int SPI2_HOST = 2, SPI_DMA_DISABLED = 0, ESP_OK = 0;
struct spi_bus_config_t { int miso_io_num, mosi_io_num, sclk_io_num, quadwp_io_num, quadhd_io_num; };
inline esp_err_t spi_bus_initialize(spi_host_device_t, const spi_bus_config_t*, int) { return ESP_OK; }
inline esp_err_t spi_bus_free(spi_host_device_t) { return ESP_OK; }
inline const char* esp_err_to_name(esp_err_t) { return "mock error"; }
class Tss463EspIdf : public ITss46x
{
public:
    inline static Tss463EspIdf* latest = nullptr;
    uint8_t registers[256]{};
    std::vector<std::pair<uint8_t, uint8_t>> writes;
    bool refuseIdle = false;
    bool busy = false;     // TXG while active: a frame is on the wire.
    int idleCommands = 0;  // Idle aborts frames on the wire.
    int error = 0;
    int syncErrors = 0;
    int resetCount = 0;
    bool failReset = false;
    Tss463EspIdf(spi_host_device_t, gpio_num_t) { latest = this; registers[LINESTATUS] = 0x20; }
    esp_err_t begin() { return ESP_OK; }
    esp_err_t end() { return ESP_OK; }
    esp_err_t last_error() const { return error; }
    void clear_error() { error = 0; }
    int synchronization_errors() const { return syncErrors; }
    void init() override
    {
        ++resetCount;
        registers[LINESTATUS] = 0x20;
        syncErrors = failReset ? 1 : 0;
    }
    void register_set(uint8_t address, uint8_t value) override
    {
        writes.emplace_back(address, value);
        if (address == COMMANDREGISTER)
        {
            if (value == 0x20)
            {
                ++idleCommands;
                if (!refuseIdle) registers[LINESTATUS] = 0x20;
            }
            if (value == 0x10) registers[LINESTATUS] = 0;
        }
        // In active mode only a channel's status byte may be written while
        // that channel is enabled; tag, mask and payload need it disabled.
        if (address >= 0x10 && (registers[LINESTATUS] & 0x20) == 0)
        {
            if (address < 0x80) assert((address & 7) == 3 || Disabled((address - 0x10) / 8));
            else
                for (int channel = 0; channel < 14; ++channel)
                {
                    const int start = registers[CHANNEL_ADDR(channel) + 2] & 0x7F;
                    const int length = registers[CHANNEL_ADDR(channel) + 3] >> 3;
                    if (address - 0x80 >= start && address - 0x80 < start + length) assert(Disabled(channel));
                }
        }
        registers[address] = value;
    }
    bool Disabled(int channel) const { return (registers[CHANNEL_ADDR(channel) + 3] & 3) == 3; }
    void registers_set(uint8_t address, const uint8_t values[], uint8_t count) override
    {
        assert(static_cast<unsigned>(address) + count <= 256);
        for (unsigned i = 0; i < count; ++i) register_set(address + i, values[i]);
    }
    uint8_t register_get(uint8_t address) override
    {
        if (address == LINESTATUS && busy && (registers[LINESTATUS] & 0x20) == 0) return 0x02;
        return registers[address];
    }
    uint8_t registers_get(uint8_t address, volatile uint8_t values[], uint8_t count) override
    {
        for (unsigned i = 0; i < count; ++i) values[i] = registers[address + i];
        return count;
    }
};
