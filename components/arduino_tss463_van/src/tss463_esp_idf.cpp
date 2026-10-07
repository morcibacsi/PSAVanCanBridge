// The guard is needed only for Arduino's recursive src compilation.
#if defined(ESP_PLATFORM) && !defined(ARDUINO)
#include "tss463_esp_idf.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"

Tss463EspIdf::Tss463EspIdf(spi_host_device_t host, gpio_num_t csPin)
    : _host(host), _csPin(csPin), _device(nullptr),
      _lastError(ESP_OK), _frameFailed(false)
{
}

Tss463EspIdf::~Tss463EspIdf()
{
    end();
}

void Tss463EspIdf::record_error(esp_err_t result)
{
    if (result != ESP_OK && _lastError == ESP_OK)
    {
        _lastError = result;
    }
}

esp_err_t Tss463EspIdf::begin()
{
    if (_device != nullptr)
    {
        record_error(ESP_ERR_INVALID_STATE);
        return ESP_ERR_INVALID_STATE;
    }
    clear_error();
    if (!GPIO_IS_VALID_OUTPUT_GPIO(_csPin))
    {
        record_error(ESP_ERR_INVALID_ARG);
        return ESP_ERR_INVALID_ARG;
    }

    // Set the inactive output latch before enabling the output driver.
    esp_err_t result = gpio_set_level(_csPin, 1);
    if (result == ESP_OK)
    {
        gpio_config_t config = {};
        config.pin_bit_mask = uint64_t(1) << _csPin;
        config.mode = GPIO_MODE_OUTPUT;
        result = gpio_config(&config);
    }
    if (result == ESP_OK)
    {
        spi_device_interface_config_t config = {};
        config.mode = 3;
        config.clock_speed_hz = 4000000;
        config.spics_io_num = -1; // Manual SS spans the byte transfers and gaps.
        config.queue_size = 1;
        // flags=0: MSB first, full duplex; no driver address/command/dummy bits.
        result = spi_bus_add_device(_host, &config, &_device);
    }
    record_error(result);
    return result;
}

esp_err_t Tss463EspIdf::end()
{
    if (_device == nullptr)
    {
        return ESP_OK;
    }
    esp_err_t result = spi_bus_remove_device(_device);
    if (result == ESP_OK)
    {
        _device = nullptr;
    }
    record_error(result);
    return result;
}

bool Tss463EspIdf::begin_spi_transaction()
{
    _frameFailed = false;
    if (_device == nullptr)
    {
        record_error(ESP_ERR_INVALID_STATE);
        return false;
    }
    esp_err_t result = spi_device_acquire_bus(_device, portMAX_DELAY);
    if (result != ESP_OK)
    {
        record_error(result);
        return false;
    }
    result = gpio_set_level(_csPin, 0);
    if (result != ESP_OK)
    {
        record_error(result);
        record_error(gpio_set_level(_csPin, 1));
        spi_device_release_bus(_device);
        return false;
    }
    return true;
}

void Tss463EspIdf::end_spi_transaction()
{
    record_error(gpio_set_level(_csPin, 1));
    spi_device_release_bus(_device);
}

uint8_t Tss463EspIdf::spi_transfer(uint8_t data)
{
    if (_frameFailed)
    {
        return 0;
    }
    spi_transaction_t transaction = {};
    transaction.flags = SPI_TRANS_USE_TXDATA | SPI_TRANS_USE_RXDATA;
    transaction.length = 8;
    transaction.tx_data[0] = data;
    esp_err_t result = spi_device_polling_transmit(_device, &transaction);
    if (result != ESP_OK)
    {
        record_error(result);
        _frameFailed = true;
        return 0;
    }
    return transaction.rx_data[0];
}

void Tss463EspIdf::delay_us(uint32_t duration)
{
    esp_rom_delay_us(duration);
}
#endif
