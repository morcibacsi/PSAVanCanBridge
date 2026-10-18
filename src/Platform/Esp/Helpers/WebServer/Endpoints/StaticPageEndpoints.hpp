#pragma once

#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"

// Plain HTTP pages that stay outside the WebSocket app: the car state and bus
// monitor pages and their stylesheet, embedded gzip-compressed from data/.
class StaticPageEndpoints : public HttpEndpointGroup
{
  public:
    const HttpRoute* GetRoutes(size_t& count) const override;

  private:
    esp_err_t GetPage(httpd_req_t* req);
    esp_err_t RedirectToApp(httpd_req_t* req);
};
