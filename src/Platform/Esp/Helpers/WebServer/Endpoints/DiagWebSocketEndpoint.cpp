#include "DiagWebSocketEndpoint.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>

const HttpRoute* DiagWebSocketEndpoint::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/ws", HTTP_GET,
          &DispatchToGroup<DiagWebSocketEndpoint, &DiagWebSocketEndpoint::HandleFrame>, true,
          &DispatchToGroup<DiagWebSocketEndpoint, &DiagWebSocketEndpoint::OnConnected> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

void DiagWebSocketEndpoint::OnServerStarted(httpd_handle_t server)
{
    if (_webSocketSerial)
    {
        _webSocketSerial->OnWebServerStarted(server);
    }
}

void DiagWebSocketEndpoint::OnServerStopping()
{
    if (_webSocketSerial)
    {
        _webSocketSerial->OnWebServerStopped();
    }
}

void DiagWebSocketEndpoint::OnSocketClosed(int sockfd)
{
    if (_webSocketSerial)
    {
        _webSocketSerial->OnClientDisconnected(sockfd);
    }
}

esp_err_t DiagWebSocketEndpoint::OnConnected(httpd_req_t *req)
{
    if (_webSocketSerial)
    {
        // The bus monitor page asks for its role; any other client is a diagnostic one.
        char query[32];
        char monitor[2];
        const bool isMonitor = httpd_req_get_url_query_str(req, query, sizeof(query)) == ESP_OK &&
            httpd_query_key_value(query, "monitor", monitor, sizeof(monitor)) == ESP_OK &&
            strcmp(monitor, "1") == 0;
        _webSocketSerial->OnClientConnected(httpd_req_to_sockfd(req), isMonitor);
    }
    return ESP_OK;
}

esp_err_t DiagWebSocketEndpoint::HandleFrame(httpd_req_t *req)
{
    if (req->method == HTTP_GET)
    {
        // Older ESP-IDF versions invoke the URI handler during the handshake.
        // Newer versions use ws_post_handshake_cb and skip this GET branch.
        return OnConnected(req);
    }

    httpd_ws_frame_t frame = {};
    frame.type = HTTPD_WS_TYPE_TEXT;

    esp_err_t ret = httpd_ws_recv_frame(req, &frame, 0);

    if (ret != ESP_OK)
        return ret;

    if (frame.len == 0)
        return ESP_OK;

    frame.payload = (uint8_t*)malloc(frame.len);
    if (!frame.payload)
        return ESP_ERR_NO_MEM;

    ret = httpd_ws_recv_frame(req, &frame, frame.len);

    for (size_t i = 0; i < frame.len; i++)
    {
        //printf("%02X ", frame.payload[i]);
        printf("%c", frame.payload[i]);
    }
    printf("\n");
    //printf("ret: %d, len: %d\n", ret, frame.len);

    if (ret == ESP_OK && _webSocketSerial)
    {
        _webSocketSerial->OnCommandReceived(httpd_req_to_sockfd(req));
    }
    if (ret == ESP_OK && _psaDiag)
    {
        _psaDiag->ParseCommand(_carState->CurrenTime, frame.payload, frame.len);
    }
    else
    {
        printf("psaDiag is null\n");
    }

    free(frame.payload);
    return ret;
}
