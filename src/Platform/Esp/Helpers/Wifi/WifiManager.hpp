#pragma once

#include "esp_event.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "Helpers/CarState.hpp"
#include <atomic>
#include <cstdint>

// Owns the Wi-Fi driver: NVS and netif initialization, station mode with the
// saved credentials, the access point fallback and station reconnects.
class WifiManager
{
  public:
    // The bridge's own address while it runs the access point.
    static constexpr const char* AP_IP_ADDRESS = "192.168.100.1";

    explicit WifiManager(CarState* carState) : _carState(carState) {}

    // Connects to the saved network, or starts the access point when there are
    // no credentials or the connection fails. Blocks up to STA_CONNECT_TIMEOUT_MS.
    void Start();
    void Stop();

    // Returns true once each time the station gets an IP address.
    bool TakeNetworkReady() { return _networkReady.exchange(false); }

  private:
    static constexpr int STA_CONNECT_TIMEOUT_MS = 10000;
    static constexpr unsigned MAX_STA_RECONNECT_ATTEMPTS = 3;
    static constexpr int64_t STA_RECONNECT_INTERVAL_US = 30LL * 1000 * 1000;
    static constexpr int8_t MAX_WIFI_POWER = 52;

    CarState* _carState = nullptr;
    const char* TAG = "WifiManager";

    std::atomic_bool _networkReady{false};
    std::atomic_bool _stationIpAcquired{false};
    std::atomic_bool _stationConnectionFailed{false};
    std::atomic_bool _stationModeActive{false};
    std::atomic_bool _apFallbackPending{false};

    esp_timer_handle_t _reconnectTimer = nullptr;
    // Retry state is accessed only by handlers on the default event loop.
    bool _reconnectEnabled = false;
    unsigned _reconnectAttempts = 0;
    int64_t _lastReconnectTime = 0;

    void StartApMode();
    void StartStationMode();
    void StartRadio();
    bool HasSavedStaCredentials() const;
    bool ScanForConfiguredStaNetwork();
    bool ConnectToStationWithTimeout(int timeoutMs);

    void AttemptStationReconnect();
    void ScheduleStationReconnect();
    void OnReconnectEvent();
    void OnStationStopped();
    void OnStationDisconnected(const wifi_event_sta_disconnected_t* event);
    void OnStationGotIp(const ip_event_got_ip_t* event);

    static void EventHandler(void* arg, esp_event_base_t eventBase, int32_t eventId, void* eventData);
    static void ReconnectTimerCallback(void* arg);
    static void ApFallbackTask(void* arg);
};
