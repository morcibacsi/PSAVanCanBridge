#pragma once

#include "Platform/Esp/Helpers/WebServer/HttpEndpointGroup.hpp"
#include "Helpers/CarState.hpp"
#include "Helpers/PSADiag/PsaDiagLib.h"
#include "Protocol/WebSocketSerial.hpp"

// /ws: diagnostic commands go to PsaDiagLib; bus traffic goes back to the
// connected clients through WebSocketSerial.
class DiagWebSocketEndpoint : public HttpEndpointGroup
{
  public:
    DiagWebSocketEndpoint(CarState* carState, WebSocketSerial* webSocketSerial)
        : _carState(carState), _webSocketSerial(webSocketSerial) {}

    void SetPsaDiagLib(PsaDiagLib* psaDiag) { _psaDiag = psaDiag; }

    const HttpRoute* GetRoutes(size_t& count) const override;
    void OnServerStarted(httpd_handle_t server) override;
    void OnServerStopping() override;
    void OnSocketClosed(int sockfd) override;

  private:
    CarState* _carState = nullptr;
    WebSocketSerial* _webSocketSerial = nullptr;
    PsaDiagLib* _psaDiag = nullptr;

    esp_err_t HandleFrame(httpd_req_t* req);
    esp_err_t OnConnected(httpd_req_t* req);
};
