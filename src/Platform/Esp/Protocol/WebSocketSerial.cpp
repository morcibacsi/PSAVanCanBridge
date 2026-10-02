#include "Protocol/WebSocketSerial.hpp"
#include <cstring>
#include <cctype>
#include <cstdio>
#include "lwip/sockets.h"

WebSocketSerial::WebSocketSerial(CarState* carState)
{
    _carState = carState;
    _rxRing = xRingbufferCreate(4096, RINGBUF_TYPE_BYTEBUF);
    _txMutex = xSemaphoreCreateMutex();
}

WebSocketSerial::~WebSocketSerial()
{
    end();

    if (_rxRing)
        vRingbufferDelete(_rxRing);
    if (_txMutex)
        vSemaphoreDelete(_txMutex);
}

esp_err_t WebSocketSerial::begin(int)
{
    return ESP_OK;
}

void WebSocketSerial::end()
{
    if (_clientFd >= 0)
    {
        httpd_sess_trigger_close(_server, _clientFd);
        _clientFd = -1;
    }
}

void WebSocketSerial::OnClientConnected(int sockfd)
{
    _clientFd = sockfd;
    printf("WebSocket connected: %d\n", sockfd);
    _carState->DiagConnected = true;
}

void WebSocketSerial::OnClientDisconnected(int sockfd)
{
    if (_clientFd == sockfd)
    {
        _clientFd = -1;
        printf("WebSocket disconnected: %d\n", sockfd);
        _carState->DiagConnected = false;
        _carState->LogNetwork = 0;
        _carState->LogDirection = 0;
    }
}

void WebSocketSerial::OnFrameReceived(const uint8_t* data, size_t len)
{
    if (!_rxRing) return;

    xRingbufferSend(_rxRing, data, len, 0);
}

void WebSocketSerial::OnWebServerStarted(httpd_handle_t server)
{
    xSemaphoreTake(_txMutex, portMAX_DELAY);
    printf("WebSocketSerial: Web server started, server handle: %p\n", server);
    _server = server;
    xSemaphoreGive(_txMutex);
}

void WebSocketSerial::OnWebServerStopped()
{
    xSemaphoreTake(_txMutex, portMAX_DELAY);
    _server = nullptr;
    _clientFd = -1;
    xSemaphoreGive(_txMutex);
}

int WebSocketSerial::available()
{
    size_t itemsWaiting = 0;
    vRingbufferGetInfo(_rxRing, nullptr, nullptr, nullptr, nullptr, &itemsWaiting);
    return itemsWaiting;
}

int WebSocketSerial::read(uint8_t* buffer, size_t length, TickType_t timeout)
{
    size_t itemSize;
    uint8_t* data = (uint8_t*)xRingbufferReceiveUpTo(
        _rxRing,
        &itemSize,
        timeout,
        length
    );

    if (!data)
        return 0;

    memcpy(buffer, data, itemSize);
    vRingbufferReturnItem(_rxRing, data);

    return itemSize;
}

int WebSocketSerial::readByte(uint8_t* byte, TickType_t timeout)
{
    return read(byte, 1, timeout);
}

int WebSocketSerial::write(const uint8_t* data, size_t length)
{
    if (data == nullptr || length == 0)
    {
        return -1;
    }

    // Monitoring must not stall a protocol task behind another writer.
    if (xSemaphoreTake(_txMutex, 0) != pdTRUE)
    {
        return -1;
    }

    if (_server == nullptr || _clientFd < 0)
    {
        xSemaphoreGive(_txMutex);
        return -1;
    }

    TxBuffer* txBuffer = nullptr;
    for (auto& candidate : _txBuffers)
    {
        if (!candidate.inUse.exchange(true))
        {
            txBuffer = &candidate;
            break;
        }
    }

    if (txBuffer == nullptr)
    {
        xSemaphoreGive(_txMutex);
        return -1;
    }
    if (length > sizeof(txBuffer->data))
    {
        length = sizeof(txBuffer->data);
    }
    memcpy(txBuffer->data, data, length);
    txBuffer->owner = this;

    httpd_ws_frame_t frame = {};
    frame.type = HTTPD_WS_TYPE_TEXT;
    frame.payload = txBuffer->data;
    frame.len = length;
    frame.final = true;
    frame.fragmented = false;

    esp_err_t ret = httpd_ws_send_data_async(_server, _clientFd, &frame,
        [](esp_err_t error, int sockfd, void* arg)
        {
            auto* buffer = static_cast<TxBuffer*>(arg);
            auto* owner = buffer->owner;
            if (error != ESP_OK && owner->_clientFd == sockfd && owner->_server != nullptr)
            {
                // Async sends still run on the HTTP task. Stop logging to a
                // failed client and make queued sends fail immediately rather
                // than repeatedly holding up page requests for the send timeout.
                owner->OnClientDisconnected(sockfd);
                shutdown(sockfd, SHUT_RDWR);
                httpd_sess_trigger_close(owner->_server, sockfd);
            }
            buffer->inUse.store(false);
        }, txBuffer);
    if (ret != ESP_OK)
    {
        txBuffer->inUse.store(false);
    }

    xSemaphoreGive(_txMutex);

    return (ret == ESP_OK) ? length : -1;
}

int WebSocketSerial::writeByte(uint8_t byte)
{
    return write(&byte, 1);
}

void WebSocketSerial::flush()
{
    // Nothing required
}

