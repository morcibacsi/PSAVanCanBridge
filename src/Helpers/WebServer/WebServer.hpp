#pragma once

#include "esp_log.h"
#include "esp_http_server.h"
#include "../../Protocol/WebSocketSerial.hpp"
#include "Platform/Esp/Helpers/Wifi/WifiManager.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/CarStateEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/DeviceApiEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/DiagWebSocketEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/FuelTrackerEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/LawicelWebSocketEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/NacUrlEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/OtaUpdateEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/StaticPageEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/WebAppEndpoints.hpp"
#include "Helpers/WebApp/WebAppStore.hpp"
#include "../CarState.hpp"
#include "../FuelRefillTracker.hpp"
#include "../PSADiag/PsaDiagLib.h"
#include "DeviceApi.hpp"

// Runs the HTTP server once the network is up and registers the routes of
// every endpoint group. The request handling lives in the groups.
class WebServer {
  private:
    WifiManager* _wifiManager = nullptr;
    // The web app on littlefs (mounted before the server is created).
    WebAppStore _webApp{"/littlefs/www"};

    DeviceApiEndpoints _deviceApiEndpoints;
    CarStateEndpoints _carStateEndpoints;
    FuelTrackerEndpoints _fuelTrackerEndpoints;
    NacUrlEndpoints _nacUrlEndpoints;

    // Features that also answer the app WebSocket API (/?api=1).
    ApiCommandGroup* const _apiCommandGroups[4] =
    {
        &_deviceApiEndpoints,
        &_carStateEndpoints,
        &_fuelTrackerEndpoints,
        &_nacUrlEndpoints
    };

    DiagWebSocketEndpoint _diagWebSocket;
    AppWebSocketEndpoint _appWebSocket;
    StaticPageEndpoints _staticPages;
    OtaUpdateEndpoint _otaUpdate;
    WebAppEndpoints _webAppEndpoints;

    HttpEndpointGroup* const _groups[9];

    bool _isRunning = false;

    httpd_handle_t server = nullptr;
    const char* TAG = "WebServer";

    size_t CountRoutes() const;
    void RegisterRoute(const HttpRoute& route, void* context);
    void RegisterEndpoints();
    void UnRegisterEndpoints();

    static void OnClose(httpd_handle_t hd, int sockfd);

  public:
    WebServer(
        CarState* carState,
        WifiManager* wifiManager,
        DeviceApi* deviceApi,
        FuelRefillTracker* fuelRefillTracker,
        WebSocketSerial* webSocketSerial,
        // Owned by the application: the bus tasks feed it frames.
        LawicelWebSocketEndpoint* lawicelWebSocket
    ) : _wifiManager(wifiManager),
        _deviceApiEndpoints(deviceApi),
        _carStateEndpoints(carState),
        _fuelTrackerEndpoints(fuelRefillTracker),
        _nacUrlEndpoints(carState),
        _diagWebSocket(carState, webSocketSerial),
        _appWebSocket(_apiCommandGroups, sizeof(_apiCommandGroups) / sizeof(_apiCommandGroups[0]), &_webApp),
        _webAppEndpoints(carState, &_webApp),
        _groups
        {
            &_diagWebSocket,
            lawicelWebSocket,
            &_appWebSocket,
            &_staticPages,
            &_deviceApiEndpoints,
            &_otaUpdate,
            &_webAppEndpoints,
            &_carStateEndpoints,
            &_fuelTrackerEndpoints
        }
    {
        _webApp.Load();
    }

    void CreateWebServer();
    esp_err_t StartWebServer();
    void StopWebServer();
    httpd_handle_t GetServerHandle();
    void SetPsaDiagLib(PsaDiagLib* psaDiag);
    void SetNacUrlJob(NacUrlJob* job) { _nacUrlEndpoints.SetNacUrlJob(job); }
    void Process();
};
