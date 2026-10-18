#pragma once

#include "esp_http_server.h"
#include <cstddef>

using HttpHandler = esp_err_t (*)(httpd_req_t* req);

struct HttpRoute
{
    const char* uri;
    httpd_method_t method;
    HttpHandler handler;
    bool isWebSocket = false;
    // Called after the WebSocket handshake when ESP-IDF supports it.
    HttpHandler onWebSocketConnected = nullptr;
};

class HttpEndpointGroup;

// httpd entry point for a member handler: the group is the route's user_ctx.
// The cast goes through the base, so groups may have other base classes too.
template <typename Group, esp_err_t (Group::*Handler)(httpd_req_t*)>
esp_err_t DispatchToGroup(httpd_req_t* req)
{
    auto* group = static_cast<HttpEndpointGroup*>(req->user_ctx);
    return (static_cast<Group*>(group)->*Handler)(req);
}

// Related routes registered with the HTTP server as a unit, plus optional
// server lifecycle hooks.
class HttpEndpointGroup
{
  public:
    virtual ~HttpEndpointGroup() = default;

    virtual const HttpRoute* GetRoutes(size_t& count) const = 0;

    virtual void OnServerStarted(httpd_handle_t) {}
    // Before httpd_stop(); sockets are still open.
    virtual void OnServerStopping() {}
    // After httpd_stop(); every session is closed.
    virtual void OnServerStopped(httpd_handle_t) {}
    virtual void OnSocketClosed(int) {}
};
