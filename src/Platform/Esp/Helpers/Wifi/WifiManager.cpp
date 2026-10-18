#include "Platform/Esp/Helpers/Wifi/WifiManager.hpp"
#include "esp_log.h"
#include "esp_wifi_default.h"
#include "mdns.h"
#include "nvs_flash.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <cstdio>
#include <cstring>

ESP_EVENT_DEFINE_BASE(STA_RECONNECT_EVENT);

#ifndef MIN
# define MIN(a,b) ((a) < (b) ? (a) : (b))
#endif

void WifiManager::Start()
{
    // Initialize NVS
    esp_err_t ret = nvs_flash_init();
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND)
    {
        ESP_ERROR_CHECK(nvs_flash_erase());
        ret = nvs_flash_init();
    }
    ESP_ERROR_CHECK(ret);

    // Initialize the Wi-Fi driver
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());

    const esp_timer_create_args_t reconnectTimerArgs = {
        .callback = &ReconnectTimerCallback,
        .arg = this,
        .name = "sta_reconnect"
    };
    ESP_ERROR_CHECK(esp_timer_create(&reconnectTimerArgs, &_reconnectTimer));
    ESP_ERROR_CHECK(esp_event_handler_instance_register(
                        STA_RECONNECT_EVENT,
                        ESP_EVENT_ANY_ID,
                        &EventHandler,
                        this,
                        NULL));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(
                        WIFI_EVENT,
                        ESP_EVENT_ANY_ID,
                        &EventHandler,
                        this,
                        NULL));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(
                        IP_EVENT,
                        IP_EVENT_STA_GOT_IP,
                        &EventHandler,
                        this,
                        NULL));

    if (!HasSavedStaCredentials())
    {
        printf("STA credentials are empty, starting in AP mode\n");
    }
    else
    {
        StartStationMode();
        StartRadio();

        const bool ssidFound = ScanForConfiguredStaNetwork();
        const bool connected = ssidFound && ConnectToStationWithTimeout(STA_CONNECT_TIMEOUT_MS);
        if (connected)
        {
            return;
        }

        printf("STA startup failed, switching to AP mode\n");
        Stop();
    }

    StartApMode();
    StartRadio();
}

void WifiManager::Stop()
{
    _apFallbackPending = false;
    _stationModeActive = false;
    if (_reconnectTimer != nullptr)
    {
        esp_timer_stop(_reconnectTimer);
    }
    _stationIpAcquired = false;
    _networkReady = false;
    const esp_err_t stopResult = esp_wifi_stop();
    if (stopResult != ESP_OK && stopResult != ESP_ERR_WIFI_NOT_INIT && stopResult != ESP_ERR_WIFI_NOT_STARTED)
    {
        ESP_LOGW(TAG, "esp_wifi_stop failed: %s", esp_err_to_name(stopResult));
    }

    const esp_err_t deinitResult = esp_wifi_deinit();
    if (deinitResult != ESP_OK && deinitResult != ESP_ERR_WIFI_NOT_INIT)
    {
        ESP_LOGW(TAG, "esp_wifi_deinit failed: %s", esp_err_to_name(deinitResult));
    }

    // Remove the old default interface and its Wi-Fi handlers before creating
    // the interface for the new mode.
    esp_netif_t* staNetif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
    if (staNetif != nullptr)
    {
        esp_netif_destroy_default_wifi(staNetif);
    }
    esp_netif_t* apNetif = esp_netif_get_handle_from_ifkey("WIFI_AP_DEF");
    if (apNetif != nullptr)
    {
        esp_netif_destroy_default_wifi(apNetif);
    }

    ESP_LOGI(TAG, "Wi-Fi stopped");
}

void WifiManager::StartRadio()
{
    ESP_ERROR_CHECK(esp_wifi_start());
    ESP_ERROR_CHECK(esp_wifi_set_max_tx_power(MAX_WIFI_POWER));
}

void WifiManager::StartApMode()
{
    printf("Starting Wi-Fi in AP mode\n");
    esp_netif_t *netif = esp_netif_create_default_wifi_ap();

    //Set the IP address of the AP
    ESP_ERROR_CHECK(esp_netif_dhcps_stop(netif));
    // Configure the static IP settings
    esp_netif_ip_info_t ip_info;
    ip_info.ip.addr = esp_ip4addr_aton("192.168.100.1");
    ip_info.netmask.addr = esp_ip4addr_aton("255.255.255.0");
    ip_info.gw.addr = esp_ip4addr_aton("192.168.100.1");

    // Set the IP information to the network interface
    ESP_ERROR_CHECK(esp_netif_set_ip_info(netif, &ip_info));

    // Restart the DHCP server (if required)
    ESP_ERROR_CHECK(esp_netif_dhcps_start(netif));

    // Initialize Wi-Fi
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    cfg.nvs_enable = true;
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    // Set Wi-Fi to access point mode
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_AP));

    // Configure the Wi-Fi connection
    wifi_config_t wifi_config = {};
    wifi_config = {
        .ap = {
            .ssid = "PSA VAN-CAN Bridge",
            .password = "123456789",
            .ssid_len = static_cast<uint8_t>(strlen("PSA VAN-CAN Bridge")),
            .channel = 1,
            .authmode = WIFI_AUTH_WPA_PSK,
            // Use WPA2/AES for compatibility with modern phones and tablets.
            //.authmode = WIFI_AUTH_WPA2_PSK,
            .max_connection = 4,
            //.pairwise_cipher = WIFI_CIPHER_TYPE_CCMP,
        }
    };

    // Set Wi-Fi configuration and start Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP, &wifi_config));
}

void WifiManager::StartStationMode()
{
    printf("Starting Wi-Fi in STA mode\n");
    esp_netif_t *netif = esp_netif_create_default_wifi_sta();
    esp_netif_set_hostname(netif, "psavancanbridge");

    mdns_init();
    mdns_hostname_set("psavancanbridge");
    mdns_instance_name_set("PSA VAN-CAN Bridge");
    mdns_service_add(NULL, "_http", "_tcp", 80, NULL, 0);

    // Initialize Wi-Fi
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    cfg.nvs_enable = true;
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    // Set Wi-Fi to station mode
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));

    // Configure the Wi-Fi connection
    wifi_config_t wifi_config = {};
    strncpy((char*)wifi_config.sta.ssid, reinterpret_cast<const char*>(_carState->STA_WIFI_SSID), sizeof(wifi_config.sta.ssid) - 1);
    strncpy((char*)wifi_config.sta.password, reinterpret_cast<const char*>(_carState->STA_WIFI_PASSWORD), sizeof(wifi_config.sta.password) - 1);

    // Set Wi-Fi configuration and start Wi-Fi
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi_config));
    _stationModeActive = true;
}

bool WifiManager::HasSavedStaCredentials() const
{
    if (_carState == nullptr)
    {
        return false;
    }

    const auto ssidLen = strnlen(reinterpret_cast<const char*>(_carState->STA_WIFI_SSID), sizeof(_carState->STA_WIFI_SSID));
    const auto passwordLen = strnlen(reinterpret_cast<const char*>(_carState->STA_WIFI_PASSWORD), sizeof(_carState->STA_WIFI_PASSWORD));
    return ssidLen > 0 && passwordLen > 0;
}

bool WifiManager::ScanForConfiguredStaNetwork()
{
    wifi_scan_config_t scanConfig = {};

    printf("Scanning nearby Wi-Fi networks...\n");
    esp_err_t scanErr = esp_wifi_scan_start(&scanConfig, true);
    if (scanErr != ESP_OK)
    {
        printf("Wi-Fi scan failed: %s\n", esp_err_to_name(scanErr));
        return false;
    }

    uint16_t accessPointCount = 0;
    ESP_ERROR_CHECK(esp_wifi_scan_get_ap_num(&accessPointCount));
    if (accessPointCount == 0)
    {
        printf("No nearby Wi-Fi networks found\n");
        return false;
    }

    constexpr uint16_t maxRecords = 20;
    wifi_ap_record_t records[maxRecords] = {};
    uint16_t recordsToRead = MIN(accessPointCount, maxRecords);
    ESP_ERROR_CHECK(esp_wifi_scan_get_ap_records(&recordsToRead, records));

    for (uint16_t i = 0; i < recordsToRead; i++)
    {
        if (strcmp(reinterpret_cast<const char*>(records[i].ssid), reinterpret_cast<const char*>(_carState->STA_WIFI_SSID)) == 0)
        {
            printf("Configured SSID found: %s\n", reinterpret_cast<const char*>(_carState->STA_WIFI_SSID));
            return true;
        }
    }

    printf("Configured SSID not found: %s\n", reinterpret_cast<const char*>(_carState->STA_WIFI_SSID));
    return false;
}

bool WifiManager::ConnectToStationWithTimeout(int timeoutMs)
{
    _stationIpAcquired = false;
    _stationConnectionFailed = false;

    printf("Connecting to SSID: %s\n", reinterpret_cast<const char*>(_carState->STA_WIFI_SSID));
    esp_err_t connectErr = esp_wifi_connect();
    if (connectErr != ESP_OK)
    {
        printf("esp_wifi_connect failed: %s\n", esp_err_to_name(connectErr));
        return false;
    }

    int elapsedMs = 0;
    constexpr int stepMs = 200;

    while (elapsedMs < timeoutMs)
    {
        if (_stationIpAcquired.load())
        {
            printf("STA connected and got IP\n");
            return true;
        }

        if (_stationConnectionFailed.load())
        {
            printf("STA connection failed\n");
            return false;
        }

        vTaskDelay(pdMS_TO_TICKS(stepMs));
        elapsedMs += stepMs;
    }

    printf("STA connection timed out after %d ms\n", timeoutMs);
    return false;
}

void WifiManager::ApFallbackTask(void* arg)
{
    auto* instance = static_cast<WifiManager*>(arg);
    if (instance->_apFallbackPending.exchange(false))
    {
        printf("STA reconnect attempts exhausted, switching to AP mode\n");
        instance->Stop();
        instance->StartApMode();
        instance->StartRadio();
        // The HTTP server already listens on all interfaces.
    }
    vTaskDelete(nullptr);
}

void WifiManager::AttemptStationReconnect()
{
    if (!_stationModeActive.load() || !_reconnectEnabled ||
        _reconnectAttempts >= MAX_STA_RECONNECT_ATTEMPTS)
    {
        return;
    }

    ++_reconnectAttempts;
    _lastReconnectTime = esp_timer_get_time();
    printf("STA reconnect attempt %u/%u\n", _reconnectAttempts, MAX_STA_RECONNECT_ATTEMPTS);
    const esp_err_t result = esp_wifi_connect();
    if (result != ESP_OK)
    {
        printf("STA reconnect failed: %s\n", esp_err_to_name(result));
        ScheduleStationReconnect();
    }
}

void WifiManager::ScheduleStationReconnect()
{
    if (!_stationModeActive.load() || !_reconnectEnabled)
    {
        return;
    }
    if (_reconnectAttempts >= MAX_STA_RECONNECT_ATTEMPTS)
    {
        // Disable STA events before handing the mode switch to a separate
        // task; Wi-Fi teardown must not block the event loop or bus tasks.
        _reconnectEnabled = false;
        _stationModeActive = false;
        _apFallbackPending = true;
        esp_timer_stop(_reconnectTimer);
        if (xTaskCreate(&ApFallbackTask, "wifi_ap_fallback", 4096, this, 1, nullptr) != pdPASS)
        {
            printf("Could not create Wi-Fi AP fallback task, retrying\n");
            _apFallbackPending = false;
            _stationModeActive = true;
            _reconnectEnabled = true;
            ESP_ERROR_CHECK(esp_timer_start_once(_reconnectTimer, 1000000));
        }
        return;
    }
    if (esp_timer_is_active(_reconnectTimer))
    {
        return;
    }

    // Enforce 30 seconds between attempts, including time spent connecting.
    const int64_t remainingUs = _lastReconnectTime + STA_RECONNECT_INTERVAL_US - esp_timer_get_time();
    ESP_ERROR_CHECK(esp_timer_start_once(_reconnectTimer, remainingUs > 0 ? remainingUs : 1));
}

void WifiManager::ReconnectTimerCallback(void* arg)
{
    // Keep connection calls and retry state on the Wi-Fi event loop.
    const esp_err_t result = esp_event_post(STA_RECONNECT_EVENT, 0, nullptr, 0, 0);
    if (result != ESP_OK)
    {
        // A full event queue must not block the shared timer task.
        esp_timer_start_once(static_cast<WifiManager*>(arg)->_reconnectTimer, 1000);
    }
}

void WifiManager::EventHandler(void* arg, esp_event_base_t eventBase, int32_t eventId, void* eventData)
{
    auto* instance = static_cast<WifiManager*>(arg);
    if (eventBase == STA_RECONNECT_EVENT)
    {
        instance->OnReconnectEvent();
    }
    else if (eventBase == WIFI_EVENT && eventId == WIFI_EVENT_STA_STOP)
    {
        instance->OnStationStopped();
    }
    else if (eventBase == WIFI_EVENT && eventId == WIFI_EVENT_STA_DISCONNECTED)
    {
        instance->OnStationDisconnected(static_cast<const wifi_event_sta_disconnected_t*>(eventData));
    }
    else if (eventBase == IP_EVENT && eventId == IP_EVENT_STA_GOT_IP)
    {
        instance->OnStationGotIp(static_cast<const ip_event_got_ip_t*>(eventData));
    }
}

void WifiManager::OnReconnectEvent()
{
    // Ignore a timer event queued just before a successful reconnection.
    if (_stationIpAcquired.load())
    {
        return;
    }

    if (_reconnectAttempts >= MAX_STA_RECONNECT_ATTEMPTS)
    {
        ScheduleStationReconnect();
    }
    else if (esp_timer_get_time() - _lastReconnectTime >= STA_RECONNECT_INTERVAL_US)
    {
        AttemptStationReconnect();
    }
    else
    {
        ScheduleStationReconnect();
    }
}

void WifiManager::OnStationStopped()
{
    _reconnectEnabled = false;
    _reconnectAttempts = 0;
    esp_timer_stop(_reconnectTimer);
}

void WifiManager::OnStationDisconnected(const wifi_event_sta_disconnected_t* event)
{
    _stationIpAcquired = false;
    _stationConnectionFailed = true;

    if (event)
    {
        printf("STA disconnected, reason=%d\n", event->reason);
    }
    if (_reconnectAttempts == 0)
    {
        AttemptStationReconnect();
    }
    else
    {
        ScheduleStationReconnect();
    }
}

void WifiManager::OnStationGotIp(const ip_event_got_ip_t* event)
{
    if (!_stationModeActive.load())
    {
        return;
    }

    printf("Got IP: " IPSTR "\n", IP2STR(&event->ip_info.ip));
    _stationIpAcquired = true;
    _stationConnectionFailed = false;
    _reconnectEnabled = true;
    _reconnectAttempts = 0;
    esp_timer_stop(_reconnectTimer);
    _networkReady = true;
}
