#include "Helpers/WebServer/WebServer.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>
#include <unistd.h>

namespace
{
    esp_err_t HandleCorsPreflight(httpd_req_t* req)
    {
        HttpUtils::SendCorsPreflight(req);
        return ESP_OK;
    }

    constexpr HttpRoute CORS_PREFLIGHT_ROUTE = { "/*", HTTP_OPTIONS, &HandleCorsPreflight };
}

// Wi-Fi must already be started by WifiManager.
void WebServer::CreateWebServer()
{
    StartWebServer();
}

size_t WebServer::CountRoutes() const
{
    size_t total = 1; // CORS preflight
    for (const HttpEndpointGroup* group : _groups)
    {
        size_t count = 0;
        group->GetRoutes(count);
        total += count;
    }
    return total;
}

void WebServer::RegisterRoute(const HttpRoute& route, void* context)
{
    httpd_uri_t uri_t = {
        .uri = route.uri,
        .method = route.method,
        .handler = route.handler,
        .user_ctx = context,
        .is_websocket = route.isWebSocket,
        .handle_ws_control_frames = false,
        .supported_subprotocol = NULL
    };
#if CONFIG_HTTPD_WS_POST_HANDSHAKE_CB_SUPPORT
    if (route.isWebSocket)
    {
        uri_t.ws_post_handshake_cb = route.onWebSocketConnected;
    }
#endif
    httpd_register_uri_handler(server, &uri_t);
}

void WebServer::RegisterEndpoints()
{
    RegisterRoute(CORS_PREFLIGHT_ROUTE, nullptr);
    for (HttpEndpointGroup* group : _groups)
    {
        size_t count = 0;
        const HttpRoute* routes = group->GetRoutes(count);
        for (size_t i = 0; i < count; i++)
        {
            RegisterRoute(routes[i], group);
        }
    }
}

void WebServer::UnRegisterEndpoints()
{
    httpd_unregister_uri_handler(server, CORS_PREFLIGHT_ROUTE.uri, CORS_PREFLIGHT_ROUTE.method);
    for (const HttpEndpointGroup* group : _groups)
    {
        size_t count = 0;
        const HttpRoute* routes = group->GetRoutes(count);
        for (size_t i = 0; i < count; i++)
        {
            httpd_unregister_uri_handler(server, routes[i].uri, routes[i].method);
        }
    }
}

// Start web server
esp_err_t WebServer::StartWebServer()
{
    httpd_config_t config = HTTPD_DEFAULT_CONFIG();
    config.lru_purge_enable = true;
    config.uri_match_fn = httpd_uri_match_wildcard;
    config.stack_size = 8192;
    config.max_uri_handlers = CountRoutes();
    config.global_user_ctx = this;
    // WebServer is owned by the application and must survive httpd_stop() so it
    // can be started again. Without a callback, ESP-IDF calls free() on the
    // global user context while stopping the HTTP server.
    config.global_user_ctx_free_fn = [](void*) {};
    config.close_fn = WebServer::OnClose;

    if (httpd_start(&server, &config) == ESP_OK)
    {
        RegisterEndpoints();

        printf("Web server started\n");
        _isRunning = true;

        for (HttpEndpointGroup* group : _groups)
        {
            group->OnServerStarted(server);
        }
        // The server is up; drop a pending network-ready notification.
        _wifiManager->TakeNetworkReady();

        return ESP_OK;
    }
    ESP_LOGE(TAG, "Failed to start the web server");
    return ESP_FAIL;
}

// Stop web server
void WebServer::StopWebServer()
{
    _isRunning = false;

    if (server)
    {
        for (HttpEndpointGroup* group : _groups)
        {
            group->OnServerStopping();
        }
        UnRegisterEndpoints();
        httpd_stop(server);
        for (HttpEndpointGroup* group : _groups)
        {
            group->OnServerStopped(server);
        }
        server = nullptr;
        ESP_LOGI(TAG, "Web server stopped");
    }
}

httpd_handle_t WebServer::GetServerHandle()
{
    return server;
}

void WebServer::SetPsaDiagLib(PsaDiagLib* psaDiag)
{
    _diagWebSocket.SetPsaDiagLib(psaDiag);
}

void WebServer::Process()
{
    if (_wifiManager->TakeNetworkReady() && !_isRunning)
    {
        StartWebServer();
    }
}

void WebServer::OnClose(httpd_handle_t hd, int sockfd)
{
    auto *instance = static_cast<WebServer *>(httpd_get_global_user_ctx(hd));

    if (instance)
    {
        for (HttpEndpointGroup* group : instance->_groups)
        {
            group->OnSocketClosed(sockfd);
        }
    }
    close(sockfd);
}
