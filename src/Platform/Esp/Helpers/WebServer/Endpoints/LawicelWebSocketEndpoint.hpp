#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>

#include "esp_http_server.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Protocol/BusMessage.hpp"
#include "Protocol/ITransportLayer.hpp"
#include "Protocol/MutableTransportLayer.hpp"
#include "Protocol/Lawicel/LawicelSession.hpp"

// /slcan?bus=src|dst[&mute=1]: a Lawicel (SLCAN) adapter over WebSocket for one bus.
// One client at a time; a new one replaces the old. With mute=1 the bridge's
// own frames on that bus are dropped while the client is connected, so only
// the client drives it. Client text goes to
// LawicelSession on the HTTP task. Frames the client sends are queued and sent
// by that bus's send task (ProcessTransmit); bus frames are batched and sent
// to the client without blocking the bus tasks. See docs/LAWICEL-SLCAN.md.
class LawicelWebSocketEndpoint : public HttpEndpointGroup
{
  public:
    // The networks the transport loggers report: 1 source, 2 destination.
    static constexpr uint8_t SourceNetwork = 1;
    static constexpr uint8_t DestinationNetwork = 2;

    LawicelWebSocketEndpoint();

    // A transport whose Name() is not "CAN" refuses O and L. output is the
    // same bus as a MutableTransportLayer, or nullptr when it cannot be muted.
    void SetTransport(uint8_t network, ITransportLayer* transport, MutableTransportLayer* output);

    // From the transport loggers, on any bus task; never blocks.
    // direction: 1 received, 2 sent by the bridge.
    void OnBusFrame(uint8_t network, uint8_t direction, const BusMessage& message);

    // Sends the frames the client queued for this network: up to
    // MaxFramesPerPass per call and never two with the same ID.
    // Call from the task that sends that bus's scheduled messages, once per pass.
    void ProcessTransmit(uint8_t network);

    const HttpRoute* GetRoutes(size_t& count) const override;
    void OnServerStarted(httpd_handle_t server) override;
    void OnServerStopping() override;
    void OnSocketClosed(int sockfd) override;

  private:
    struct TxFrame
    {
        uint16_t id;
        uint8_t length;
        uint8_t data[8];
    };
    static constexpr size_t TxQueueLength = 64;
    // Frames sent per pass (one pass per 10 ms tick), at most one per ID, so
    // a capture replay keeps up with a busy bus (~250 frames/s) while ISO-TP
    // consecutive frames still leave 10 ms apart. The TWAI TX queue holds 10.
    static constexpr size_t MaxFramesPerPass = 4;
    static constexpr size_t MaxClientFrame = 4096;

    // Two batches: one fills while the other is being sent.
    static constexpr size_t RxBufferSize = 2048;
    struct RxBuffer
    {
        LawicelWebSocketEndpoint* owner = nullptr;
        size_t length = 0;
        char data[RxBufferSize];
    };

    httpd_handle_t _server = nullptr;
    std::atomic_int _clientFd{-1};
    // The bus the client asked for; 0 while none is connected.
    std::atomic<uint8_t> _network{0};
    // Mirrors of the session state for the bus tasks.
    std::atomic_bool _streaming{false};
    std::atomic_bool _timestamps{false};
    // The task sending a client frame, so its log call is not echoed back,
    // as a real adapter does not report its own frames.
    std::atomic<TaskHandle_t> _transmittingTask{nullptr};

    // Touched only on the HTTP task.
    LawicelSession _session;

    ITransportLayer* _transport[2] = {nullptr, nullptr};
    MutableTransportLayer* _output[2] = {nullptr, nullptr};
    // The network whose bridge output this client muted; 0 for none.
    std::atomic<uint8_t> _mutedNetwork{0};
    QueueHandle_t _txQueue[2] = {nullptr, nullptr};

    RxBuffer _rx[2];
    uint8_t _rxFilling = 0;
    bool _rxInFlight = false;
    uint32_t _rxDropped = 0;
    portMUX_TYPE _rxLock = portMUX_INITIALIZER_UNLOCKED;

    static bool QueueTransmit(void* context, uint16_t id, uint8_t length, const uint8_t* data);

    void SyncSessionState();
    void Disconnect(int sockfd);
    void ResetQueues();
    void Unmute();
    void SendRxBuffer(uint8_t index);
    void FinishRxBuffer(uint8_t index, bool sent);

    esp_err_t HandleFrame(httpd_req_t* req);
    esp_err_t OnConnected(httpd_req_t* req);
};
