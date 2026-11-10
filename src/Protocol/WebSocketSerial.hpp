#pragma once

#include "ISerial.hpp"
#include "IsoTpFrame.hpp"
#include "../Helpers/CarState.hpp"
#include "esp_http_server.h"
#include "freertos/ringbuf.h"
#include "freertos/semphr.h"
#include <atomic>

class WebSocketSerial : public ISerial
{
private:
    httpd_handle_t _server = nullptr;
    // /ws has two kinds of client: the bus monitor page, which connects with ?monitor=1 and
    // only receives, and diagnostic clients, which send commands and expect one reply per
    // message. Each gets only its own traffic, and a disconnect ends only its own part.
    std::atomic_int _monitorFd{-1};
    std::atomic_int _diagFd{-1};
    struct TxBuffer
    {
        std::atomic_bool inUse{false};
        WebSocketSerial* owner = nullptr;
        uint8_t data[2 * MAX_MSGBUF + 2];
    };
    // Async sends retain their payload until the HTTP server completes them.
    TxBuffer _txBuffers[8];

    // Bus monitor lines are batched: one buffer collects lines while the other is being
    // sent. The HTTP server task also serves the NAC app, so it can be busy for a while;
    // with one message per frame, eight queued frames were enough to start dropping.
    static constexpr size_t MonitorBufferSize = 4096;
    struct MonitorBuffer
    {
        WebSocketSerial* owner = nullptr;
        size_t length = 0;
        uint8_t data[MonitorBufferSize];
    };
    MonitorBuffer _monitor[2];
    uint8_t _monitorFilling = 0;
    bool _monitorInFlight = false;
    uint32_t _monitorDropped = 0;
    portMUX_TYPE _monitorLock = portMUX_INITIALIZER_UNLOCKED;

    void SendMonitorBuffer(uint8_t index);
    void FinishMonitorBuffer(uint8_t index, bool sent);
    void OnSendFailed(int sockfd);
    // The monitor page, or else a diagnostic client, as older monitoring tools expect.
    int MonitorTarget() const;

    RingbufHandle_t _rxRing;
    SemaphoreHandle_t _txMutex;
    CarState* _carState;

public:
    explicit WebSocketSerial(CarState* carState);
    ~WebSocketSerial();

    esp_err_t begin(int unused) override;
    void end() override;

    int available() override;
    int read(uint8_t* buffer, size_t length, TickType_t timeout) override;
    int readByte(uint8_t* byte, TickType_t timeout) override;

    int write(const uint8_t* data, size_t length) override;
    int writeByte(uint8_t byte) override;

    void flush() override;

    // Queues one bus monitor line (ending in a newline) without blocking. Lines that do not
    // fit are counted, and the next message starts with "# dropped <count>".
    int WriteMonitorLine(const char* line, size_t length);

    // Called by WebServer
    void OnClientConnected(int sockfd, bool monitor);
    // A client that sends a command is a diagnostic client and receives the replies.
    void OnCommandReceived(int sockfd);
    void OnClientDisconnected(int sockfd);
    void OnFrameReceived(const uint8_t* data, size_t len);
    void OnWebServerStarted(httpd_handle_t server);
    void OnWebServerStopped();
};
