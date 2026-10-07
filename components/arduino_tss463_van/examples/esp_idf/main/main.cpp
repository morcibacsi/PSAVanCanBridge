#include "tss463_esp_idf.h"
#include "tss46x_van.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"

extern "C" void app_main()
{
    // Example pins for a classic ESP32; adapt to your board and wiring.
    spi_bus_config_t bus = {};
    bus.mosi_io_num = 33;
    bus.miso_io_num = 5;
    bus.sclk_io_num = 25;
    bus.quadwp_io_num = -1;
    bus.quadhd_io_num = -1;
    ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST, &bus, SPI_DMA_DISABLED));

    Tss463EspIdf sender(SPI2_HOST, GPIO_NUM_32);
    ESP_ERROR_CHECK(sender.begin()); // Device attachment, bus already initialized.
    TSS46X_VAN van(&sender, VAN_125KBPS);
    van.begin(); // Motorola reset and common controller initialization.
    ESP_ERROR_CHECK(sender.last_error());
    if (sender.synchronization_errors() != 0)
    {
        ESP_LOGE("van", "TSS463C synchronization failed; check wiring/clock");
        ESP_ERROR_CHECK(sender.end());
        ESP_ERROR_CHECK(spi_bus_free(SPI2_HOST));
        return;
    }

    // Legacy identifier zero matches all; 30 payload bytes; ACK suppressed.
    bool configured = van.set_channel_for_receive_message(1, 0x000, 30, 1);
    ESP_ERROR_CHECK(sender.last_error());
    if (!configured || sender.synchronization_errors() != 0)
    {
        ESP_LOGE("van", "Receive channel configuration failed");
        ESP_ERROR_CHECK(sender.end());
        ESP_ERROR_CHECK(spi_bus_free(SPI2_HOST));
        return;
    }

    for (;;)
    {
        uint8_t status = van.message_available(1).Value;
        ESP_ERROR_CHECK(sender.last_error());
        if (sender.synchronization_errors() != 0)
        {
            ESP_LOGE("van", "TSS463C synchronization lost");
            break;
        }
        if (status & 0x04) // CHER: mailbox is not a valid completed frame.
        {
            van.reactivate_channel(1);
        }
        else if (status & 0x01) // CHRx: copy before rearming.
        {
            uint8_t frame[32];
            uint8_t length = 0;
            van.read_message(1, &length, frame);
            ESP_ERROR_CHECK(sender.last_error());
            if (sender.synchronization_errors() != 0)
            {
                ESP_LOGE("van", "TSS463C synchronization lost");
                break;
            }
            ESP_LOG_BUFFER_HEX("van", frame, length);
            van.reactivate_channel(1);
        }
        ESP_ERROR_CHECK(sender.last_error());
        vTaskDelay(pdMS_TO_TICKS(10));
    }
    // Remove the owned device before freeing the application-owned bus.
    ESP_ERROR_CHECK(sender.end());
    ESP_ERROR_CHECK(spi_bus_free(SPI2_HOST));
}
