#include "CarStateEndpoints.hpp"
#include "Helpers/WebServer/CarStateJson.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>

const HttpRoute* CarStateEndpoints::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/setmonitor", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostNetworkMonitor> },
        { "/api/carstate.json", HTTP_GET, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::GetCarState> },
        { "/api/carstate", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostCarState> },
        { "/api/remotebutton", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostRemoteButton> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t CarStateEndpoints::GetCarState(httpd_req_t *req)
{
    cJSON* json = CarStateJson::Create(*_carState);
    if (json == nullptr)
    {
        return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
    }

    // Polled by the car state page, so the connection is kept alive.
    HttpUtils::SendJson(req, json, false);
    cJSON_Delete(json);

    return ESP_OK;
}

esp_err_t CarStateEndpoints::PostCarState(httpd_req_t *req)
{
    printf("POST /api/carstate\n");
    printf("Content length: %d\n", req->content_len);

    cJSON* root = HttpUtils::ReceiveJsonBody(req, req->content_len);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    CarStateJson::Apply(*_carState, root);
    cJSON_Delete(root);

    return HttpUtils::SendOkResponse(req, "CarState received");
}

// Emulated steering wheel / FMUX button press from the car state page, see CarStateJson::RequestRemoteButton.
esp_err_t CarStateEndpoints::PostRemoteButton(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, HttpUtils::MAX_SMALL_JSON_BODY_LENGTH);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    const char* error = CarStateJson::RequestRemoteButton(*_carState, root);
    cJSON_Delete(root);

    if (error != nullptr)
    {
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, error);
    }
    return HttpUtils::SendOkResponse(req, "Button press accepted");
}

esp_err_t CarStateEndpoints::PostNetworkMonitor(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, HttpUtils::MAX_SMALL_JSON_BODY_LENGTH);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    cJSON *jsonObj = cJSON_GetObjectItem(root, "network");
    double network = cJSON_GetNumberValue(jsonObj);

    jsonObj = cJSON_GetObjectItem(root, "direction");
    double direction = cJSON_GetNumberValue(jsonObj);

    printf("network: %d\n", (int)network);
    printf("direction: %d\n", (int)direction);

    cJSON_Delete(root);

    _carState->LogNetwork = (int)network;
    _carState->LogDirection = (int)direction;

    return HttpUtils::SendOkResponse(req, "Monitor set");
}

const ApiCommand* CarStateEndpoints::GetCommands(size_t& count) const
{
    static constexpr ApiCommand commands[] =
    {
        { "GET", "carstate.json", &DispatchCommandToGroup<CarStateEndpoints, &CarStateEndpoints::CommandGetCarState> }
    };
    count = sizeof(commands) / sizeof(commands[0]);
    return commands;
}

// Same JSON as GET /api/carstate.json; wide bitfields above 2^53 are strings.
const char* CarStateEndpoints::CommandGetCarState(const cJSON*, cJSON* reply)
{
    cJSON* json = CarStateJson::Create(*_carState);
    if (json == nullptr)
        return "Out of memory.";
    cJSON_AddItemToObject(reply, "data", json);
    return nullptr;
}
