#include "AppWebSocketEndpoint.hpp"
#include "Helpers/WebServer/WebSocketAppTransfer.hpp"
#include "Helpers/WebServer/gzipped_webpage_data.h"
#include <cstring>

namespace
{
    enum class AppResource { Bootloader, Application, AppApi, UnknownResource, Unsupported };

    AppResource GetAppResource(httpd_req_t* req)
    {
        if (httpd_req_get_url_query_len(req) == 0)
            return AppResource::Bootloader;

        char query[128];
        char resource[32];
        if (httpd_req_get_url_query_str(req, query, sizeof(query)) != ESP_OK)
            return AppResource::Unsupported;
        char report[2];
        if (httpd_query_key_value(query, "report", report, sizeof(report)) == ESP_OK &&
            strcmp(report, "1") == 0)
            return AppResource::Unsupported;
        char api[2];
        if (httpd_query_key_value(query, "api", api, sizeof(api)) == ESP_OK &&
            strcmp(api, "1") == 0)
            return AppResource::AppApi;
        const esp_err_t result = httpd_query_key_value(query, "resource", resource, sizeof(resource));
        if (result == ESP_ERR_NOT_FOUND)
            return AppResource::Bootloader;
        if (result == ESP_OK && strcmp(resource, "app-bundle") == 0)
            return AppResource::Application;
        return AppResource::UnknownResource;
    }
}

const HttpRoute* AppWebSocketEndpoint::GetRoutes(size_t& count) const
{
    static constexpr HttpHandler handleRequest = &DispatchToGroup<AppWebSocketEndpoint, &AppWebSocketEndpoint::HandleRequest>;
    static constexpr HttpHandler onConnected = &DispatchToGroup<AppWebSocketEndpoint, &AppWebSocketEndpoint::OnConnected>;
    static constexpr HttpRoute routes[] =
    {
        { "/", HTTP_GET, handleRequest, true, onConnected }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

void AppWebSocketEndpoint::OnServerStopped(httpd_handle_t server)
{
    WebSocketAppTransfer::OnServerStopped(server);
}

esp_err_t AppWebSocketEndpoint::OnConnected(httpd_req_t *req)
{
    switch (GetAppResource(req))
    {
        case AppResource::Bootloader:
            return WebSocketAppTransfer::Start(req, bootloader_js_raw, bootloader_js_raw_size);
        case AppResource::Application:
        {
            char query[128];
            char transfer[16];
            const bool chunks = httpd_req_get_url_query_str(req, query, sizeof(query)) == ESP_OK &&
                httpd_query_key_value(query, "transfer", transfer, sizeof(transfer)) == ESP_OK &&
                strcmp(transfer, "chunks-v1") == 0;
            size_t resumeOffset = 0;
            char offset[16];
            char bundleId[33];
            if (chunks)
            {
                const esp_err_t offsetResult = httpd_query_key_value(query, "offset", offset, sizeof(offset));
                bool valid = offsetResult == ESP_ERR_NOT_FOUND;
                if (offsetResult == ESP_OK)
                {
                    valid = offset[0] != '\0' &&
                        httpd_query_key_value(query, "bundleId", bundleId, sizeof(bundleId)) == ESP_OK;
                    for (const char* digit = offset; valid && *digit != '\0'; ++digit)
                    {
                        if (*digit < '0' || *digit > '9' || resumeOffset > 52428)
                        {
                            valid = false;
                        }
                        else
                        {
                            resumeOffset = resumeOffset * 10 + size_t(*digit - '0');
                        }
                    }
                    valid = valid && resumeOffset <= 524288;
                }
                if (!valid)
                {
                    static constexpr uint8_t error[] = "{\"ok\":false,\"error\":\"Invalid app resume request.\"}";
                    return WebSocketAppTransfer::Start(req, error, sizeof(error) - 1);
                }
                if (offsetResult != ESP_OK || strcmp(bundleId, _app->Id()) != 0)
                {
                    resumeOffset = 0;
                }
            }
            if (!_app->Installed())
            {
                // The loaders show "not installed" with the way to /update instead of retrying.
                static constexpr uint8_t missing[] = "{\"ok\":false,\"id\":\"app-bundle\",\"error\":\"app-missing\"}";
                return WebSocketAppTransfer::Start(req, missing, sizeof(missing) - 1);
            }
            return WebSocketAppTransfer::StartFile(req, _app, chunks, resumeOffset, _app->Id());
        }
        case AppResource::AppApi:
            // Wait for the request frame; HandleRequest answers it.
            AppApiWebSocket::BeginSession(req);
            return ESP_OK;
        case AppResource::UnknownResource:
        {
            static constexpr uint8_t error[] =
                "{\"ok\":false,\"id\":null,\"error\":\"Unknown app resource.\"}";
            return WebSocketAppTransfer::Start(req, error, sizeof(error) - 1);
        }
        default:
            return ESP_FAIL;
    }
}

esp_err_t AppWebSocketEndpoint::HandleRequest(httpd_req_t *req)
{
    if (req->method == HTTP_GET)
    {
#if !CONFIG_HTTPD_WS_POST_HANDSHAKE_CB_SUPPORT
        if (httpd_ws_get_fd_info(req->handle, httpd_req_to_sockfd(req)) == HTTPD_WS_CLIENT_WEBSOCKET)
            return OnConnected(req);
#endif
        if (GetAppResource(req) != AppResource::Bootloader)
            return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Use WebSocket resource=app-bundle for the application");
        httpd_resp_set_type(req, "text/html; charset=utf-8");
        httpd_resp_set_hdr(req, "Content-Encoding", "gzip");
        httpd_resp_set_hdr(req, "Connection", "close");
        return httpd_resp_send(req, reinterpret_cast<const char*>(wsloader_html), sizeof(wsloader_html));
    }

    // Incoming frames are accepted only on app API sockets (/?api=1). Never
    // route them to PsaDiagLib or register this socket with WebSocketSerial.
    if (AppApiWebSocket::IsSession(req))
        return _api.HandleFrame(req);
    return ESP_FAIL;
}
