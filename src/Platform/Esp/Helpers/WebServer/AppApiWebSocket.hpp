#pragma once

#include "esp_http_server.h"
#include "Platform/Esp/Helpers/WebServer/ApiCommandGroup.hpp"
#include <cstddef>

// App WebSocket API (Setup and Dashboard pages): one JSON request
// {method, path, data} per socket on /?api=1, answered with {ok, data} or
// {ok:false, error}, then closed. The commands come from the registered
// command groups.
class AppApiWebSocket
{
  public:
    AppApiWebSocket(ApiCommandGroup* const* groups, size_t groupCount)
        : _groups(groups), _groupCount(groupCount) {}

    // Marks a newly connected socket as an API socket.
    static void BeginSession(httpd_req_t* req);
    static bool IsSession(httpd_req_t* req);

    // Runs on the HTTP task for the request frame of an API socket.
    esp_err_t HandleFrame(httpd_req_t* req);

  private:
    ApiCommandGroup* const* _groups = nullptr;
    size_t _groupCount = 0;

    const ApiCommand* FindCommand(const char* method, const char* path, ApiCommandGroup*& group) const;
};
