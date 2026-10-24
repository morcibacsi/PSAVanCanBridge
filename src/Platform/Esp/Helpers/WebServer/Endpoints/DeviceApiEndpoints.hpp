#pragma once

#include "Platform/Esp/Helpers/WebServer/ApiCommandGroup.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/WebServer/DeviceApi.hpp"

// Configuration, time, reboot and VIN read for the settings page (HTTP) and
// the app (WebSocket API).
class DeviceApiEndpoints : public HttpEndpointGroup, public ApiCommandGroup
{
  public:
    explicit DeviceApiEndpoints(DeviceApi* deviceApi) : _deviceApi(deviceApi) {}

    const HttpRoute* GetRoutes(size_t& count) const override;
    const ApiCommand* GetCommands(size_t& count) const override;

  private:
    DeviceApi* _deviceApi = nullptr;

    esp_err_t GetTime(httpd_req_t* req);
    esp_err_t PostTime(httpd_req_t* req);
    esp_err_t GetReboot(httpd_req_t* req);
    esp_err_t GetVin(httpd_req_t* req);
    esp_err_t GetConfig(httpd_req_t* req);
    esp_err_t PostConfig(httpd_req_t* req);

    const char* CommandGetConfig(const cJSON* data, cJSON* reply);
    const char* CommandSaveConfig(const cJSON* data, cJSON* reply);
    const char* CommandGetTime(const cJSON* data, cJSON* reply);
    const char* CommandSetTime(const cJSON* data, cJSON* reply);
    const char* CommandReboot(const cJSON* data, cJSON* reply);
    const char* CommandRequestVinRead(const cJSON* data, cJSON* reply);
    const char* CommandMultimediaControl(const cJSON* data, cJSON* reply);
    const char* CommandGetMultimedia(const cJSON* data, cJSON* reply);
};
