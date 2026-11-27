#pragma once

#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/WebApp/WebAppStore.hpp"
#include "Helpers/CarState.hpp"

// The web app on littlefs:
//   POST /api/webapp?sha256=<64 hex>   the app-bundle envelope as the raw body; installed only
//                                      when its size, SHA-256 and shape match (no restart)
//   GET  /api/version                  firmware version, chip, API version and the app's state
// Used by the update page (/update, data/update.html), which uploads the app first and the
// firmware (/api/update) last.
class WebAppEndpoints : public HttpEndpointGroup
{
  public:
    // Bumped when the app and the firmware stop understanding each other.
    static constexpr int API_VERSION = 1;

    WebAppEndpoints(CarState* carState, WebAppStore* app) : _carState(carState), _app(app) {}

    const HttpRoute* GetRoutes(size_t& count) const override;

  private:
    CarState* _carState;
    WebAppStore* _app;

    esp_err_t PostWebApp(httpd_req_t* req);
    esp_err_t GetVersion(httpd_req_t* req);
};
