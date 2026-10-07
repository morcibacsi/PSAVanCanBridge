// Native ESP-IDF adapter; not an Arduino public header.
#ifndef TSS463_ESP_IDF_H
#define TSS463_ESP_IDF_H

// Arduino compiles all files under src, including on ESP32 (ESP_PLATFORM set).
#if defined(ESP_PLATFORM) && !defined(ARDUINO)
#include "tss463_spi.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_err.h"

class Tss463EspIdf : public Tss463Spi
{
private:
    spi_host_device_t _host;
    gpio_num_t _csPin;
    spi_device_handle_t _device;
    esp_err_t _lastError;
    bool _frameFailed;

    void record_error(esp_err_t result);
    bool begin_spi_transaction() override;
    void end_spi_transaction() override;
    uint8_t spi_transfer(uint8_t data) override;
    void delay_us(uint32_t duration) override;

public:
    // Application initializes/frees the bus; this adapter owns only its device.
    Tss463EspIdf(spi_host_device_t host, gpio_num_t csPin);
    ~Tss463EspIdf() override;
    Tss463EspIdf(const Tss463EspIdf&) = delete;
    Tss463EspIdf& operator=(const Tss463EspIdf&) = delete;

    // Attach device only; VAN.begin() later performs interface/controller init.
    esp_err_t begin();
    esp_err_t end();
    // First driver/GPIO failure since begin() or clear_error(), sticky on success.
    esp_err_t last_error() const { return _lastError; }
    void clear_error() { _lastError = ESP_OK; }
};
#endif

#endif
