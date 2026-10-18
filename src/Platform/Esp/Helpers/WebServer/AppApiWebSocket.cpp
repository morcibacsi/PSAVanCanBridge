#include "AppApiWebSocket.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace
{
    constexpr size_t MAX_APP_API_REQUEST_LENGTH = 16 * 1024;

    // The session context only marks the socket; there is nothing to free.
    int appApiSession = 0;
    void KeepAppApiSession(void*) {}

    esp_err_t SendReply(httpd_req_t* req, cJSON* reply)
    {
        char* text = cJSON_PrintUnformatted(reply);
        esp_err_t result = ESP_ERR_NO_MEM;
        if (text != nullptr)
        {
            httpd_ws_frame_t frame = {};
            frame.type = HTTPD_WS_TYPE_TEXT;
            frame.payload = reinterpret_cast<uint8_t*>(text);
            frame.len = strlen(text);
            result = httpd_ws_send_frame(req, &frame);
            cJSON_free(text);
        }

        uint8_t normalClosure[] = { 0x03, 0xE8 }; // 1000
        httpd_ws_frame_t closeFrame = {};
        closeFrame.type = HTTPD_WS_TYPE_CLOSE;
        closeFrame.payload = normalClosure;
        closeFrame.len = sizeof(normalClosure);
        httpd_ws_send_frame(req, &closeFrame);
        httpd_sess_trigger_close(req->handle, httpd_req_to_sockfd(req));
        return result;
    }

    esp_err_t SendError(httpd_req_t* req, const char* message)
    {
        cJSON* reply = cJSON_CreateObject();
        if (reply == nullptr)
            return ESP_ERR_NO_MEM;
        cJSON_AddBoolToObject(reply, "ok", false);
        cJSON_AddStringToObject(reply, "error", message);
        const esp_err_t result = SendReply(req, reply);
        cJSON_Delete(reply);
        return result;
    }
}

void AppApiWebSocket::BeginSession(httpd_req_t* req)
{
    req->sess_ctx = &appApiSession;
    req->free_ctx = KeepAppApiSession;
}

bool AppApiWebSocket::IsSession(httpd_req_t* req)
{
    return req->sess_ctx == &appApiSession;
}

const ApiCommand* AppApiWebSocket::FindCommand(const char* method, const char* path, ApiCommandGroup*& group) const
{
    for (size_t i = 0; i < _groupCount; i++)
    {
        size_t count = 0;
        const ApiCommand* commands = _groups[i]->GetCommands(count);
        for (size_t j = 0; j < count; j++)
        {
            if (strcmp(commands[j].method, method) == 0 && strcmp(commands[j].path, path) == 0)
            {
                group = _groups[i];
                return &commands[j];
            }
        }
    }
    return nullptr;
}

esp_err_t AppApiWebSocket::HandleFrame(httpd_req_t* req)
{
    httpd_ws_frame_t frame = {};
    esp_err_t ret = httpd_ws_recv_frame(req, &frame, 0);
    if (ret != ESP_OK)
        return ret;
    if (frame.type != HTTPD_WS_TYPE_TEXT || frame.len == 0 || frame.len > MAX_APP_API_REQUEST_LENGTH)
        return SendError(req, "Expected one JSON request up to 16 KiB.");

    frame.payload = static_cast<uint8_t*>(malloc(frame.len + 1));
    if (frame.payload == nullptr)
        return SendError(req, "Out of memory.");
    ret = httpd_ws_recv_frame(req, &frame, frame.len);
    if (ret != ESP_OK)
    {
        free(frame.payload);
        return ret;
    }
    frame.payload[frame.len] = '\0';
    cJSON* request = cJSON_Parse(reinterpret_cast<const char*>(frame.payload));
    free(frame.payload);
    if (request == nullptr)
        return SendError(req, "Invalid JSON request.");

    const char* method = cJSON_GetStringValue(cJSON_GetObjectItem(request, "method"));
    const char* path = cJSON_GetStringValue(cJSON_GetObjectItem(request, "path"));
    const cJSON* data = cJSON_GetObjectItem(request, "data");
    if (method == nullptr || path == nullptr)
    {
        cJSON_Delete(request);
        return SendError(req, "Request needs a method and a path.");
    }
    printf("App API %s %s\n", method, path);

    ApiCommandGroup* group = nullptr;
    const ApiCommand* command = FindCommand(method, path, group);
    if (command == nullptr)
    {
        cJSON_Delete(request);
        return SendError(req, "Unknown command.");
    }

    cJSON* reply = cJSON_CreateObject();
    if (reply == nullptr)
    {
        cJSON_Delete(request);
        return SendError(req, "Out of memory.");
    }
    cJSON_AddBoolToObject(reply, "ok", true);
    const char* error = command->handler(group, data, reply);
    cJSON_Delete(request);

    if (error != nullptr)
    {
        cJSON_Delete(reply);
        return SendError(req, error);
    }
    ret = SendReply(req, reply);
    cJSON_Delete(reply);
    if (command->restartAfterReply)
    {
        HttpUtils::RestartAfterResponse();
    }
    return ret;
}
