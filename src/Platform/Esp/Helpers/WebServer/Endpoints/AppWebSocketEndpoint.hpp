#pragma once

#include "Platform/Esp/Helpers/WebServer/AppApiWebSocket.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/WebApp/WebAppStore.hpp"

// /: serves the WebSocket loader page, streams the bootloader and the app
// bundle over WebSocket, and hands API sockets (/?api=1) to AppApiWebSocket.
// The app comes from littlefs (WebAppStore); without one the bundle request is
// answered {"ok":false,"error":"app-missing"} and the loaders point to /update.
class AppWebSocketEndpoint : public HttpEndpointGroup
{
  public:
    AppWebSocketEndpoint(ApiCommandGroup* const* apiCommandGroups, size_t apiCommandGroupCount, WebAppStore* app)
        : _api(apiCommandGroups, apiCommandGroupCount), _app(app) {}

    const HttpRoute* GetRoutes(size_t& count) const override;
    void OnServerStopped(httpd_handle_t server) override;

  private:
    AppApiWebSocket _api;
    WebAppStore* _app;

    esp_err_t HandleRequest(httpd_req_t* req);
    esp_err_t OnConnected(httpd_req_t* req);
};
