#pragma once

#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include "driver/gpio.h"
#include "driver/rtc_io.h"
#include "esp_sleep.h"
#include "soc/soc_caps.h"

#include "../BoardConfig.h"

class CanTransceiverControl
{
private:
    /* data */
public:
    CanTransceiverControl();
    ~CanTransceiverControl();
    void Sleep();
    void WakeUp();
};

void CanTransceiverControl::Sleep()
{
    if (CAN_TRANSCEIVER_CONTROL_ENABLED)
    {
        // Set HIGH (VCC)
        gpio_set_level(static_cast<gpio_num_t>(CAN_SLEEP_GPIO), 1);

        // Enable hold so it keeps state in deep sleep
        gpio_hold_en(static_cast<gpio_num_t>(CAN_SLEEP_GPIO));

        // Configure wake GPIO with pull-up and enable wakeup
        gpio_config_t wake_cfg = {
            .pin_bit_mask = (1ULL << CAN_WAKE_GPIO),
            .mode = GPIO_MODE_INPUT,
            .pull_up_en = GPIO_PULLUP_ENABLE,   // important!
            .pull_down_en = GPIO_PULLDOWN_DISABLE,
            .intr_type = GPIO_INTR_DISABLE
        };
        gpio_config(&wake_cfg);

#if SOC_PM_SUPPORT_EXT1_WAKEUP
#if CONFIG_IDF_TARGET_ESP32
        esp_sleep_enable_ext1_wakeup_io(BIT64(CAN_WAKE_GPIO), ESP_EXT1_WAKEUP_ALL_LOW);
#else
        esp_sleep_enable_ext1_wakeup_io(BIT64(CAN_WAKE_GPIO), ESP_EXT1_WAKEUP_ANY_LOW);
#endif
#elif SOC_GPIO_SUPPORT_DEEPSLEEP_WAKEUP
        esp_sleep_enable_gpio_wakeup_on_hp_periph_powerdown(
            BIT64(CAN_WAKE_GPIO), ESP_GPIO_WAKEUP_GPIO_LOW);
#endif

        // Enter deep sleep
        esp_deep_sleep_start();
    }
}

void CanTransceiverControl::WakeUp()
{
    if (CAN_TRANSCEIVER_CONTROL_ENABLED)
    {
        // Disable hold first
        gpio_hold_dis(static_cast<gpio_num_t>(CAN_SLEEP_GPIO));

        // Configure as output again (might be reset to input by wakeup)
        gpio_set_direction(static_cast<gpio_num_t>(CAN_SLEEP_GPIO), GPIO_MODE_OUTPUT);

        // Set LOW (GND)
        esp_err_t err = gpio_set_level(static_cast<gpio_num_t>(CAN_SLEEP_GPIO), 0);

        if (err != ESP_OK)
        {
            printf("Error setting CAN_SLEEP_GPIO level: %d\n", err);
        }
    }
}

CanTransceiverControl::CanTransceiverControl()
{

    if (CAN_TRANSCEIVER_CONTROL_ENABLED)
    {
        //gpio_set_direction(static_cast<gpio_num_t>(CAN_SLEEP_GPIO), GPIO_MODE_OUTPUT);


        // Configure as output
        gpio_config_t sleep_cfg = {
            .pin_bit_mask = (1ULL << CAN_SLEEP_GPIO),
            .mode = GPIO_MODE_OUTPUT,
            .pull_up_en = GPIO_PULLUP_DISABLE,
            .pull_down_en = GPIO_PULLDOWN_DISABLE,
            .intr_type = GPIO_INTR_DISABLE
        };
        printf("Configuring CAN_SLEEP_GPIO as output\n");
        esp_err_t err = gpio_config(&sleep_cfg);
        printf("gpio_config returned: %d\n", err);
        if (err != ESP_OK)
        {
            printf("Error configuring CAN_SLEEP_GPIO: %d\n", err);
        }
    }
}

CanTransceiverControl::~CanTransceiverControl()
{
}
