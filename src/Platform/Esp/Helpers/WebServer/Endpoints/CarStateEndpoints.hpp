#pragma once

#include "Platform/Esp/Helpers/WebServer/ApiCommandGroup.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/CarState.hpp"

// Live car state for the car state page and the bus monitor selection.
class CarStateEndpoints : public HttpEndpointGroup, public ApiCommandGroup
{
  public:
    explicit CarStateEndpoints(CarState* carState) : _carState(carState) {}

    const HttpRoute* GetRoutes(size_t& count) const override;
    const ApiCommand* GetCommands(size_t& count) const override;

  private:
    CarState* _carState = nullptr;

    esp_err_t GetCarState(httpd_req_t* req);
    esp_err_t PostCarState(httpd_req_t* req);
    esp_err_t PostNetworkMonitor(httpd_req_t* req);
    esp_err_t PostRemoteButton(httpd_req_t* req);
    esp_err_t PostInject(httpd_req_t* req);

    const char* CommandGetCarState(const cJSON* data, cJSON* reply);
};
