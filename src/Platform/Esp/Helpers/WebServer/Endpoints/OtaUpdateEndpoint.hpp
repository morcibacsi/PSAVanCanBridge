#pragma once

#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"

// Firmware upload: writes the image to the next OTA partition and restarts.
class OtaUpdateEndpoint : public HttpEndpointGroup
{
  public:
    const HttpRoute* GetRoutes(size_t& count) const override;

  private:
    esp_err_t PostUpdate(httpd_req_t* req);
};
