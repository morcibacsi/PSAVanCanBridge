"""Exercise production Wi-Fi event handlers with a fake ESP timer and driver.

Run: python test/wifi_reconnect/run_tests.py (requires Clang and MSVC on Windows).
"""
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[2]
source = (root / "src/Platform/Esp/Helpers/Wifi/WifiManager.cpp").read_text()
# Compile the actual Stop(), retry helpers and event handlers without the
# driver setup (Start, StartApMode, StartStationMode, scan and connect).
event_base = "ESP_EVENT_DEFINE_BASE(STA_RECONNECT_EVENT);\n"
assert event_base in source
stop_wifi = source[source.index("void WifiManager::Stop()"):
                   source.index("void WifiManager::StartRadio()")]
handlers = source[source.index("void WifiManager::ApFallbackTask"):]

# Stand-ins for the ESP-IDF headers WifiManager.hpp includes.
esp_stubs = r'''
#pragma once
#include <atomic>
#include <cassert>
#include <cstdint>
#include <cstdio>
using esp_err_t = int;
using esp_event_base_t = const char*;
using esp_timer_handle_t = void*;
constexpr int ESP_OK = 0, WIFI_EVENT_STA_DISCONNECTED = 1;
constexpr int WIFI_EVENT_STA_STOP = 2, IP_EVENT_STA_GOT_IP = 3;
inline const char* WIFI_EVENT = "wifi";
inline const char* IP_EVENT = "ip";
#define ESP_EVENT_DEFINE_BASE(name) const char* name = #name
#define ESP_ERROR_CHECK(result) assert((result) == ESP_OK)
#define ESP_LOGW(...) ((void)0)
#define ESP_LOGI(...) ((void)0)
#define IPSTR "%d"
#define IP2STR(ip) *(ip)
struct wifi_event_sta_disconnected_t { int reason; };
struct ip_event_got_ip_t { struct { int ip; } ip_info; };
inline int64_t nowUs = 0, timerDue = 0;
inline bool timerActive = false;
inline int connectCalls = 0, connectResult = ESP_OK, postResult = ESP_OK;
constexpr int pdPASS = 1, ESP_ERR_WIFI_NOT_INIT = 2, ESP_ERR_WIFI_NOT_STARTED = 3;
inline int taskResult = pdPASS, apStarts = 0, wifiStarts = 0, wifiStops = 0;
inline void (*pendingTask)(void*) = nullptr;
inline void* pendingArg = nullptr;
struct esp_netif_t {};
inline esp_netif_t staNetif, apNetif;
inline bool staNetifExists = true, apNetifExists = false;
inline int xTaskCreate(void (*fn)(void*), const char*, int, void* arg, int priority, void*) {
    assert(priority == 1);
    if (taskResult == pdPASS) { assert(!pendingTask); pendingTask = fn; pendingArg = arg; }
    return taskResult;
}
inline void vTaskDelete(void*) {}
inline int esp_wifi_start() { ++wifiStarts; return ESP_OK; }
inline int esp_wifi_stop() { ++wifiStops; return ESP_OK; }
inline int esp_wifi_deinit() { return ESP_OK; }
inline esp_netif_t* esp_netif_get_handle_from_ifkey(const char* key) {
    return key[5] == 'S' ? (staNetifExists ? &staNetif : nullptr)
                         : (apNetifExists ? &apNetif : nullptr);
}
inline void esp_netif_destroy_default_wifi(esp_netif_t* netif) {
    if (netif == &staNetif) staNetifExists = false;
    else { assert(netif == &apNetif); apNetifExists = false; }
}
inline int64_t esp_timer_get_time() { return nowUs; }
inline bool esp_timer_is_active(esp_timer_handle_t) { return timerActive; }
inline int esp_timer_start_once(esp_timer_handle_t, int64_t delay) {
    assert(!timerActive && delay > 0);
    timerActive = true; timerDue = nowUs + delay; return ESP_OK;
}
inline int esp_timer_stop(esp_timer_handle_t) { timerActive = false; return ESP_OK; }
inline int esp_wifi_connect() { ++connectCalls; return connectResult; }
inline const char* esp_err_to_name(int) { return "fake error"; }
inline int esp_event_post(esp_event_base_t, int, void*, unsigned, int) { return postResult; }
'''

prologue = r'''
#include "esp_event.h"
// The test drives and inspects the manager's private retry state.
#define private public
#include "Platform/Esp/Helpers/Wifi/WifiManager.hpp"
#undef private
'''

# The driver setup is not under test: count the mode switches instead.
fakes = r'''
void WifiManager::StartApMode() { assert(!staNetifExists); ++apStarts; apNetifExists = true; }
void WifiManager::StartRadio() { ESP_ERROR_CHECK(esp_wifi_start()); }
'''

tests = r'''
#include <memory>
std::unique_ptr<WifiManager> manager;
void Disconnect() {
    WifiManager::EventHandler(manager.get(), WIFI_EVENT, WIFI_EVENT_STA_DISCONNECTED, nullptr);
}
void GotIp() {
    ip_event_got_ip_t event{};
    WifiManager::EventHandler(manager.get(), IP_EVENT, IP_EVENT_STA_GOT_IP, &event);
}
void ReconnectEvent() {
    WifiManager::EventHandler(manager.get(), STA_RECONNECT_EVENT, 0, nullptr);
}
void FireTimer() {
    assert(timerActive); nowUs = timerDue; timerActive = false;
    WifiManager::ReconnectTimerCallback(manager.get());
    ReconnectEvent();
}
void Reset() {
    nowUs = 100000000; timerActive = false; connectCalls = 0;
    connectResult = ESP_OK; postResult = ESP_OK;
    manager.reset(new WifiManager(nullptr));
    manager->_stationModeActive = true;
    manager->_reconnectTimer = reinterpret_cast<void*>(1);
    pendingTask = nullptr; taskResult = pdPASS;
    apStarts = wifiStarts = wifiStops = 0;
    staNetifExists = true; apNetifExists = false;
}
void RunFallbackTask() {
    assert(pendingTask);
    auto fn = pendingTask; pendingTask = nullptr; fn(pendingArg);
}
int main() {
    Reset(); Disconnect();
    assert(connectCalls == 0 && !timerActive); // Startup retains AP fallback.
    GotIp(); Disconnect();
    assert(connectCalls == 1 && !timerActive && !manager->_stationIpAcquired);
    assert(manager->TakeNetworkReady() && !manager->TakeNetworkReady()); // Once per IP.
    nowUs += 5000000; Disconnect(); Disconnect();
    assert(timerDue == 130000000 && connectCalls == 1);
    FireTimer(); assert(connectCalls == 2);
    nowUs += 5000000; Disconnect();
    assert(timerDue == 160000000);
    FireTimer();
    assert(connectCalls == 3 && !pendingTask); // Allow the third attempt to finish.
    Disconnect(); Disconnect();
    assert(connectCalls == 3 && !timerActive); // Exactly three retries.
    assert(pendingTask && !manager->_stationModeActive && apStarts == 0);
    RunFallbackTask();
    assert(apStarts == 1 && wifiStarts == 1 && wifiStops == 1 && !staNetifExists);
    Disconnect(); assert(connectCalls == 3 && !pendingTask);
    manager->Stop(); assert(!apNetifExists);

    Reset(); GotIp(); Disconnect(); Disconnect(); FireTimer();
    Disconnect(); FireTimer(); GotIp();
    assert(connectCalls == 3 && !pendingTask && !timerActive);
    Disconnect(); assert(connectCalls == 4); // Third attempt succeeded: no AP fallback.

    Reset(); GotIp(); Disconnect(); Disconnect(); FireTimer();
    assert(connectCalls == 2 && !pendingTask);
    GotIp(); Disconnect(); assert(connectCalls == 3); // Fresh budget after success.
    Disconnect(); GotIp();
    assert(!timerActive && !manager->_stationConnectionFailed);
    ReconnectEvent();
    assert(connectCalls == 3 && !pendingTask); // Stale timer event after success.
    Disconnect();
    ReconnectEvent();
    assert(connectCalls == 4 && timerDue == nowUs + 30000000);
    manager->_stationModeActive = false; // Stop() disables retries before driver shutdown.
    FireTimer(); Disconnect(); assert(connectCalls == 4 && !pendingTask);
    WifiManager::EventHandler(manager.get(), WIFI_EVENT, WIFI_EVENT_STA_STOP, nullptr);
    assert(!manager->_reconnectEnabled && !timerActive);
    GotIp(); assert(!manager->_reconnectEnabled); // Late IP event during shutdown.

    Reset(); GotIp(); connectResult = -1; Disconnect();
    assert(connectCalls == 1 && timerDue == nowUs + 30000000);
    FireTimer(); FireTimer();
    assert(connectCalls == 3 && !timerActive); // Synchronous driver errors.
    RunFallbackTask(); assert(apStarts == 1);

    Reset(); GotIp(); connectResult = -1; Disconnect(); FireTimer();
    taskResult = 0; FireTimer();
    assert(connectCalls == 3 && timerActive && !pendingTask);
    taskResult = pdPASS; FireTimer();
    assert(pendingTask && connectCalls == 3);
    manager->Stop(); RunFallbackTask();
    assert(apStarts == 0); // Intentional shutdown cancels queued fallback.

    Reset(); GotIp(); Disconnect(); nowUs += 40000000; Disconnect();
    assert(timerDue == nowUs + 1); // Long failed attempt already used the interval.
    timerActive = false; postResult = -1; WifiManager::ReconnectTimerCallback(manager.get());
    assert(timerActive && timerDue == nowUs + 1000); // Full event queue: retry posting.
    puts("Wi-Fi reconnect tests passed");
}
'''
build = root / ".pio/wifi_reconnect_tests"
stubs_dir = build / "stubs"
stubs_dir.mkdir(parents=True, exist_ok=True)
(stubs_dir / "esp_event.h").write_text(esp_stubs)
for header in ("esp_netif.h", "esp_timer.h", "esp_wifi.h"):
    (stubs_dir / header).write_text('#pragma once\n#include "esp_event.h"\n')
translation_unit = build / "test.cpp"
translation_unit.write_text(prologue + event_base + stop_wifi + fakes + handlers + tests)
env = os.environ.copy()
if os.name == "nt":
    vswhere = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft Visual Studio/Installer/vswhere.exe"
    installation = subprocess.check_output([
        str(vswhere), "-latest", "-products", "*", "-requires",
        "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"
    ], text=True).strip()
    vcvars = Path(installation) / "VC/Auxiliary/Build/vcvars64.bat"
    output = subprocess.check_output(
        f'call "{vcvars}" -vcvars_ver=14.44 >nul && set', shell=True, text=True)
    for line in output.splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            env[key] = value
env["TMP"] = env["TEMP"] = str(build)
exe = build / ("test.exe" if os.name == "nt" else "test")
subprocess.run(["clang++", "-std=c++17", "-DPLATFORM_NATIVE", "-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH",
                "-I" + str(stubs_dir), "-I" + str(root / "src"),
                str(translation_unit), "-o", str(exe)], env=env, check=True)
subprocess.run([str(exe)], check=True)
