#include "LawicelWebSocketEndpoint.hpp"

#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "esp_timer.h"
#include "lwip/sockets.h"

LawicelWebSocketEndpoint::LawicelWebSocketEndpoint()
    : _session(&LawicelWebSocketEndpoint::QueueTransmit, this)
{
    for (QueueHandle_t& queue : _txQueue)
    {
        queue = xQueueCreate(TxQueueLength, sizeof(TxFrame));
    }
}

const HttpRoute* LawicelWebSocketEndpoint::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/slcan", HTTP_GET,
          &DispatchToGroup<LawicelWebSocketEndpoint, &LawicelWebSocketEndpoint::HandleFrame>, true,
          &DispatchToGroup<LawicelWebSocketEndpoint, &LawicelWebSocketEndpoint::OnConnected> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

void LawicelWebSocketEndpoint::SetTransport(uint8_t network, ITransportLayer* transport, MutableTransportLayer* output)
{
    if (network == SourceNetwork || network == DestinationNetwork)
    {
        _transport[network - 1] = transport;
        _output[network - 1] = output;
    }
}

void LawicelWebSocketEndpoint::Unmute()
{
    const uint8_t network = _mutedNetwork.exchange(0);
    if (network != 0 && _output[network - 1] != nullptr)
    {
        _output[network - 1]->SetMuted(false);
        printf("Lawicel WebSocket: bridge output on the %s bus resumed\n", network == SourceNetwork ? "source" : "destination");
    }
}

void LawicelWebSocketEndpoint::OnServerStarted(httpd_handle_t server)
{
    _server = server;
}

void LawicelWebSocketEndpoint::OnServerStopping()
{
    _clientFd = -1;
    _network = 0;
    _streaming = false;
    _server = nullptr;
    ResetQueues();
    Unmute();
}

void LawicelWebSocketEndpoint::OnSocketClosed(int sockfd)
{
    if (_clientFd == sockfd)
    {
        Disconnect(sockfd);
    }
}

void LawicelWebSocketEndpoint::Disconnect(int sockfd)
{
    int expected = sockfd;
    if (!_clientFd.compare_exchange_strong(expected, -1))
    {
        return;
    }
    _streaming = false;
    _network = 0;
    ResetQueues();
    Unmute();
    printf("Lawicel WebSocket disconnected: %d\n", sockfd);
}

void LawicelWebSocketEndpoint::ResetQueues()
{
    for (QueueHandle_t queue : _txQueue)
    {
        if (queue)
        {
            xQueueReset(queue);
        }
    }
}

void LawicelWebSocketEndpoint::SyncSessionState()
{
    _timestamps = _session.TimestampsEnabled();
    _streaming = _session.IsStreaming();
}

esp_err_t LawicelWebSocketEndpoint::OnConnected(httpd_req_t* req)
{
    const int sockfd = httpd_req_to_sockfd(req);
    if (_clientFd == sockfd)
    {
        return ESP_OK;
    }

    // The destination bus is CAN on every board, so it is the default.
    uint8_t network = DestinationNetwork;
    bool mute = false;
    char query[48];
    char value[8];
    if (httpd_req_get_url_query_str(req, query, sizeof(query)) == ESP_OK)
    {
        if (httpd_query_key_value(query, "bus", value, sizeof(value)) == ESP_OK &&
            (strcmp(value, "src") == 0 || strcmp(value, "source") == 0 || strcmp(value, "1") == 0))
        {
            network = SourceNetwork;
        }
        mute = httpd_query_key_value(query, "mute", value, sizeof(value)) == ESP_OK &&
               (strcmp(value, "1") == 0 || strcmp(value, "true") == 0);
    }

    // One client at a time: the newest wins.
    const int previous = _clientFd.exchange(-1);
    _streaming = false;
    if (previous >= 0 && _server != nullptr)
    {
        httpd_sess_trigger_close(_server, previous);
    }
    ResetQueues();
    // The replaced client's mute ends with it; this one mutes only if it asks.
    Unmute();

    ITransportLayer* transport = _transport[network - 1];
    _session.Reset();
    _session.SetBusSupported(transport != nullptr && transport->Name() == "CAN");
    SyncSessionState();

    taskENTER_CRITICAL(&_rxLock);
    _rx[_rxFilling].length = 0;
    _rxDropped = 0;
    taskEXIT_CRITICAL(&_rxLock);

    MutableTransportLayer* output = _output[network - 1];
    if (mute && output != nullptr)
    {
        output->SetMuted(true);
        _mutedNetwork = network;
    }

    _network = network;
    _clientFd = sockfd;
    printf("Lawicel WebSocket connected: %d, bus %s%s\n", sockfd, network == SourceNetwork ? "source" : "destination",
           _mutedNetwork != 0 ? ", bridge output muted" : (mute ? ", mute not available" : ""));
    return ESP_OK;
}

esp_err_t LawicelWebSocketEndpoint::HandleFrame(httpd_req_t* req)
{
    if (req->method == HTTP_GET)
    {
        // Older ESP-IDF versions invoke the URI handler during the handshake.
        return OnConnected(req);
    }

    httpd_ws_frame_t frame = {};
    esp_err_t ret = httpd_ws_recv_frame(req, &frame, 0);
    if (ret != ESP_OK)
    {
        return ret;
    }
    if (frame.len == 0)
    {
        return ESP_OK;
    }
    if (frame.len > MaxClientFrame)
    {
        return ESP_FAIL;
    }

    // Each input byte yields at most 3 reply bytes ("V\r" -> "V1013\r").
    const size_t replyCapacity = frame.len * 3 + LawicelSession::MaxReplyLength;
    uint8_t* payload = static_cast<uint8_t*>(malloc(frame.len + replyCapacity));
    if (!payload)
    {
        return ESP_ERR_NO_MEM;
    }
    frame.payload = payload;
    ret = httpd_ws_recv_frame(req, &frame, frame.len);

    // A replaced client's late commands are ignored.
    if (ret == ESP_OK && httpd_req_to_sockfd(req) == _clientFd)
    {
        char* reply = reinterpret_cast<char*>(payload + frame.len);
        const size_t replyLength = _session.Feed(payload, frame.len, reply, replyCapacity);
        SyncSessionState();
        if (replyLength > 0)
        {
            httpd_ws_frame_t out = {};
            out.type = HTTPD_WS_TYPE_TEXT;
            out.payload = reinterpret_cast<uint8_t*>(reply);
            out.len = replyLength;
            out.final = true;
            ret = httpd_ws_send_frame(req, &out);
        }
    }

    free(payload);
    return ret;
}

bool LawicelWebSocketEndpoint::QueueTransmit(void* context, uint16_t id, uint8_t length, const uint8_t* data)
{
    auto* self = static_cast<LawicelWebSocketEndpoint*>(context);
    const uint8_t network = self->_network;
    if (network == 0 || length > 8)
    {
        return false;
    }
    QueueHandle_t queue = self->_txQueue[network - 1];
    if (queue == nullptr)
    {
        return false;
    }
    TxFrame frame{};
    frame.id = id;
    frame.length = length;
    memcpy(frame.data, data, length);
    return xQueueSend(queue, &frame, 0) == pdTRUE;
}

void LawicelWebSocketEndpoint::ProcessTransmit(uint8_t network)
{
    if (network != SourceNetwork && network != DestinationNetwork)
    {
        return;
    }
    ITransportLayer* transport = _transport[network - 1];
    QueueHandle_t queue = _txQueue[network - 1];
    if (transport == nullptr || queue == nullptr)
    {
        return;
    }

    TxFrame frame;
    // The send task runs every tick (10 ms). Frames of one ID leave a pass
    // apart: that meets the separation time ISO-TP receivers ask for (the
    // MATT asks for 10 ms on 0x229) however the WebSocket bunched them. The
    // frame order is kept: a repeated ID ends the pass.
    uint16_t sentIds[MaxFramesPerPass];
    size_t sent = 0;
    while (sent < MaxFramesPerPass && xQueuePeek(queue, &frame, 0) == pdTRUE)
    {
        bool repeated = false;
        for (size_t i = 0; i < sent; i++)
        {
            repeated |= sentIds[i] == frame.id;
        }
        if (repeated || xQueueReceive(queue, &frame, 0) != pdTRUE)
        {
            break;
        }
        sentIds[sent++] = frame.id;

        BusMessage message{};
        message.id = frame.id;
        message.dataLength = frame.length;
        memcpy(message.data, frame.data, frame.length);
        message.type = MessageType::Normal;
        message.isActive = true;

        _transmittingTask = xTaskGetCurrentTaskHandle();
        // Past the mute: the client's frames are the ones meant to reach the bus.
        MutableTransportLayer* output = _output[network - 1];
        if (output != nullptr)
        {
            output->SendUnmuted(message);
        }
        else
        {
            transport->SendMessage(message);
        }
        _transmittingTask = nullptr;
    }
}

void LawicelWebSocketEndpoint::OnBusFrame(uint8_t network, uint8_t direction, const BusMessage& message)
{
    if (network == 0 || network != _network || !_streaming || _clientFd < 0 || _server == nullptr)
    {
        return;
    }
    if (direction == 2 && _transmittingTask == xTaskGetCurrentTaskHandle())
    {
        return;
    }

    char line[LawicelSession::MaxFrameLineLength];
    const uint64_t nowMs = static_cast<uint64_t>(esp_timer_get_time() / 1000);
    const size_t length = LawicelSession::FormatFrame(
        message.id, message.dataLength, message.data, _timestamps, nowMs, line, sizeof(line));
    if (length == 0)
    {
        return;
    }

    int start = -1;
    taskENTER_CRITICAL(&_rxLock);
    RxBuffer& buffer = _rx[_rxFilling];
    if (buffer.length + length > RxBufferSize)
    {
        // Lawicel has no way to report this; the count is printed later.
        ++_rxDropped;
    }
    else
    {
        memcpy(buffer.data + buffer.length, line, length);
        buffer.length += length;
        if (!_rxInFlight)
        {
            _rxInFlight = true;
            start = _rxFilling;
            _rxFilling ^= 1;
        }
    }
    taskEXIT_CRITICAL(&_rxLock);

    if (start >= 0)
    {
        SendRxBuffer(static_cast<uint8_t>(start));
    }
}

void LawicelWebSocketEndpoint::SendRxBuffer(uint8_t index)
{
    RxBuffer& buffer = _rx[index];
    buffer.owner = this;

    httpd_ws_frame_t frame = {};
    frame.type = HTTPD_WS_TYPE_TEXT;
    frame.payload = reinterpret_cast<uint8_t*>(buffer.data);
    frame.len = buffer.length;
    frame.final = true;

    httpd_handle_t server = _server;
    const int clientFd = _clientFd;
    const esp_err_t ret = (server == nullptr || clientFd < 0) ? ESP_FAIL :
        httpd_ws_send_data_async(server, clientFd, &frame,
            [](esp_err_t error, int sockfd, void* arg)
            {
                auto* sent = static_cast<RxBuffer*>(arg);
                auto* owner = sent->owner;
                if (error != ESP_OK && owner->_clientFd == sockfd)
                {
                    // Runs on the HTTP task: stop streaming to a failed client.
                    httpd_handle_t failedServer = owner->_server;
                    owner->Disconnect(sockfd);
                    shutdown(sockfd, SHUT_RDWR);
                    if (failedServer != nullptr)
                    {
                        httpd_sess_trigger_close(failedServer, sockfd);
                    }
                }
                owner->FinishRxBuffer(static_cast<uint8_t>(sent - owner->_rx), error == ESP_OK);
            }, &buffer);
    if (ret != ESP_OK)
    {
        FinishRxBuffer(index, false);
    }
}

void LawicelWebSocketEndpoint::FinishRxBuffer(uint8_t index, bool sent)
{
    int next = -1;
    uint32_t dropped = 0;
    taskENTER_CRITICAL(&_rxLock);
    if (!sent)
    {
        for (size_t i = 0; i < _rx[index].length; i++)
        {
            _rxDropped += _rx[index].data[i] == '\r';
        }
    }
    _rx[index].length = 0;
    if (_rx[_rxFilling].length > 0 && _clientFd >= 0)
    {
        next = _rxFilling;
        _rxFilling ^= 1;
    }
    else
    {
        _rxInFlight = false;
        dropped = _rxDropped;
        _rxDropped = 0;
    }
    taskEXIT_CRITICAL(&_rxLock);

    if (dropped > 0)
    {
        printf("Lawicel WebSocket: %u frames dropped\n", static_cast<unsigned>(dropped));
    }
    if (next >= 0)
    {
        SendRxBuffer(static_cast<uint8_t>(next));
    }
}
