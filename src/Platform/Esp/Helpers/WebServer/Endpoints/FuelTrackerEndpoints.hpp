#pragma once

#include "Platform/Esp/Helpers/WebServer/ApiCommandGroup.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/FuelRefillTracker.hpp"

// Reads and deletes the persisted fuel refill tracker data.
class FuelTrackerEndpoints : public HttpEndpointGroup, public ApiCommandGroup
{
  public:
    explicit FuelTrackerEndpoints(FuelRefillTracker* fuelRefillTracker) : _fuelRefillTracker(fuelRefillTracker) {}

    const HttpRoute* GetRoutes(size_t& count) const override;
    const ApiCommand* GetCommands(size_t& count) const override;

  private:
    FuelRefillTracker* _fuelRefillTracker = nullptr;

    esp_err_t GetData(httpd_req_t* req);
    esp_err_t DeleteData(httpd_req_t* req);

    const char* CommandGetData(const cJSON* data, cJSON* reply);
    const char* CommandDeleteData(const cJSON* data, cJSON* reply);
};
