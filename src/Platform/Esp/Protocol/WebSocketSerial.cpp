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
    const int monitorFd = _monitorFd.exchange(-1);
    const int diagFd = _diagFd.exchange(-1);
    if (monitorFd >= 0)
    {
        httpd_sess_trigger_close(_server, monitorFd);
    }
    if (diagFd >= 0 && diagFd != monitorFd)
    {
        httpd_sess_trigger_close(_server, diagFd);
    }
}

int WebSocketSerial::MonitorTarget() const
{
    const int monitorFd = _monitorFd;
    return monitorFd >= 0 ? monitorFd : _diagFd.load();
}

void WebSocketSerial::OnClientConnected(int sockfd, bool monitor)
{
    if (monitor)
    {
        taskENTER_CRITICAL(&_monitorLock);
        // A new monitor starts empty; a batch still in flight finishes on its own.
        _monitor[_monitorFilling].length = 0;
        _monitorDropped = 0;
        taskEXIT_CRITICAL(&_monitorLock);
        _monitorFd = sockfd;
        printf("WebSocket monitor connected: %d\n", sockfd);
        return;
    }
    _diagFd = sockfd;
    printf("WebSocket connected: %d\n", sockfd);
    _carState->DiagConnected = true;
}

void WebSocketSerial::OnCommandReceived(int sockfd)
{
    if (_diagFd != sockfd)
    {
        _diagFd = sockfd;
        _carState->DiagConnected = true;
    }
}

void WebSocketSerial::OnClientDisconnected(int sockfd)
{
    const bool monitor = _monitorFd == sockfd;
    const bool diagnostics = _diagFd == sockfd;
    if (!monitor && !diagnostics)
    {
        return;
    }

    // Only the client that was receiving the monitor lines ends the monitoring.
    const bool receivedMonitor = MonitorTarget() == sockfd;
    if (monitor)
    {
        _monitorFd = -1;
    }
    if (diagnostics)
    {
        _diagFd = -1;
        _carState->DiagConnected = false;
    }
    if (receivedMonitor)
    {
        _carState->LogNetwork = 0;
        _carState->LogDirection = 0;
    }
    printf("WebSocket disconnected: %d\n", sockfd);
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
    _monitorFd = -1;
    _diagFd = -1;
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

    // Diagnostic replies go only to the diagnostic client.
    const int diagFd = _diagFd;
    if (_server == nullptr || diagFd < 0)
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

    esp_err_t ret = httpd_ws_send_data_async(_server, diagFd, &frame,
        [](esp_err_t error, int sockfd, void* arg)
        {
            auto* buffer = static_cast<TxBuffer*>(arg);
            auto* owner = buffer->owner;
            if (error != ESP_OK)
            {
                owner->OnSendFailed(sockfd);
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

void WebSocketSerial::OnSendFailed(int sockfd)
{
    if ((_monitorFd == sockfd || _diagFd == sockfd) && _server != nullptr)
    {
        // Async sends still run on the HTTP task. Stop logging to a
        // failed client and make queued sends fail immediately rather
        // than repeatedly holding up page requests for the send timeout.
        OnClientDisconnected(sockfd);
        shutdown(sockfd, SHUT_RDWR);
        httpd_sess_trigger_close(_server, sockfd);
    }
}

namespace
{
    // Formats without snprintf, which must not run inside a critical section.
    size_t AppendDropNote(uint8_t* out, uint32_t dropped)
    {
        static constexpr char prefix[] = "# dropped ";
        char digits[10];
        size_t count = 0;
        do
        {
            digits[count++] = static_cast<char>('0' + dropped % 10);
            dropped /= 10;
        } while (dropped > 0 && count < sizeof(digits));

        size_t length = sizeof(prefix) - 1;
        memcpy(out, prefix, length);
        while (count > 0)
        {
            out[length++] = static_cast<uint8_t>(digits[--count]);
        }
        out[length++] = '\n';
        return length;
    }
}

int WebSocketSerial::WriteMonitorLine(const char* line, size_t length)
{
    static constexpr size_t DropNoteMaximum = 24;
    if (line == nullptr || length == 0 || length > MonitorBufferSize - DropNoteMaximum)
    {
        return -1;
    }
    if (_server == nullptr || MonitorTarget() < 0)
    {
        return -1;
    }

    int start = -1;
    bool queued = false;
    taskENTER_CRITICAL(&_monitorLock);
    MonitorBuffer& buffer = _monitor[_monitorFilling];
    const size_t note = _monitorDropped > 0 ? DropNoteMaximum : 0;
    if (buffer.length + note + length > MonitorBufferSize)
    {
        ++_monitorDropped;
    }
    else
    {
        if (_monitorDropped > 0)
        {
            buffer.length += AppendDropNote(buffer.data + buffer.length, _monitorDropped);
            _monitorDropped = 0;
        }
        memcpy(buffer.data + buffer.length, line, length);
        buffer.length += length;
        queued = true;
        if (!_monitorInFlight)
        {
            _monitorInFlight = true;
            start = _monitorFilling;
            _monitorFilling ^= 1;
        }
    }
    taskEXIT_CRITICAL(&_monitorLock);

    if (start >= 0)
    {
        SendMonitorBuffer(static_cast<uint8_t>(start));
    }
    return queued ? static_cast<int>(length) : -1;
}

void WebSocketSerial::SendMonitorBuffer(uint8_t index)
{
    MonitorBuffer& buffer = _monitor[index];
    buffer.owner = this;

    httpd_ws_frame_t frame = {};
    frame.type = HTTPD_WS_TYPE_TEXT;
    frame.payload = buffer.data;
    frame.len = buffer.length;
    frame.final = true;
    frame.fragmented = false;

    httpd_handle_t server = _server;
    const int clientFd = MonitorTarget();
    const esp_err_t ret = (server == nullptr || clientFd < 0) ? ESP_FAIL :
        httpd_ws_send_data_async(server, clientFd, &frame,
            [](esp_err_t error, int sockfd, void* arg)
            {
                auto* sent = static_cast<MonitorBuffer*>(arg);
                auto* owner = sent->owner;
                if (error != ESP_OK)
                {
                    owner->OnSendFailed(sockfd);
                }
                owner->FinishMonitorBuffer(static_cast<uint8_t>(sent - owner->_monitor), error == ESP_OK);
            }, &buffer);
    if (ret != ESP_OK)
    {
        FinishMonitorBuffer(index, false);
    }
}

void WebSocketSerial::FinishMonitorBuffer(uint8_t index, bool sent)
{
    // A batch that never left counts as dropped, one per line.
    uint32_t lost = 0;
    if (!sent)
    {
        const MonitorBuffer& buffer = _monitor[index];
        for (size_t i = 0; i < buffer.length; i++)
        {
            lost += buffer.data[i] == '\n';
        }
    }

    int next = -1;
    taskENTER_CRITICAL(&_monitorLock);
    _monitor[index].length = 0;
    _monitorDropped += lost;
    if (_monitor[_monitorFilling].length > 0 && MonitorTarget() >= 0)
    {
        next = _monitorFilling;
        _monitorFilling ^= 1;
    }
    else
    {
        _monitorInFlight = false;
    }
    taskEXIT_CRITICAL(&_monitorLock);

    if (next >= 0)
    {
        SendMonitorBuffer(static_cast<uint8_t>(next));
    }
}

int WebSocketSerial::writeByte(uint8_t byte)
{
    return write(&byte, 1);
}

void WebSocketSerial::flush()
{
    // Nothing required
}

