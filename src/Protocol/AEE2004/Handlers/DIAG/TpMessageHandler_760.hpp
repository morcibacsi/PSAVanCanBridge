#pragma once

#ifndef _TpMessageHandler_760_h
    #define _TpMessageHandler_760_h

#include "../../../IsoTpFrame.hpp"
#include "../../../ITransportLayer.hpp"
#include "../../../FeedbackSignal.hpp"
#include "../../../../Helpers/CarState.hpp"
#include <stdint.h>

const uint8_t CAN_DIAG_RADIO_RD4_RD43 = 0xCC;
const uint8_t CAN_DIAG_RADIO_RD45     = 0xB0;

/*
    Diag data for the radio
*/
class TpMessageHandler_760 : public IsoTpFrame
{
    static constexpr uint8_t VIN_LENGTH = 17;

    struct DeviceProfile
    {
        uint8_t radioType;
        uint16_t txId;
        uint16_t rxId;
        uint8_t session;
        uint8_t vinRequest[3];
        uint8_t vinRequestLength;
    };

    static const DeviceProfile DeviceProfiles[4];
    const DeviceProfile* _device = &DeviceProfiles[0];

    CarState* _carState;

    const uint8_t MODE_READ  = 0x21;
    const uint8_t MODE_WRITE = 0x3B;

    const uint8_t ADDRESS_OPTIONS = 0xC0;

    // Auxiliary operations retain their RD4/RD43/RD45 diagnostic services.
    void SendLegacy(uint8_t* data, size_t length);

    FeedbackSignalCallback _feedbackSignalCallback = nullptr;

    protected:
    void InternalProcess() override;

    public:
    static constexpr uint8_t RadioTypeRd4Rd43 = 1;
    static constexpr uint8_t RadioTypeRd45 = 2;
    static constexpr uint8_t RadioTypeRd45_2010 = 3;
    static constexpr uint8_t RadioTypeRtx = 4;
    static constexpr uint8_t RadioTypeNac = 5;
    TpMessageHandler_760(ITransportLayer* object, CarState* carState, IDelayProvider& delayProvider)
        : IsoTpFrame(object, 0x760, 0x660, 2000, delayProvider)
    {
         _carState = carState;
         SetRadioType(carState->RADIO_TYPE);
    };

    uint8_t VinNumber[VIN_LENGTH] = { 0 };

    void SetFeedbackSignalCallback(FeedbackSignalCallback feedbackSignalCallback) { _feedbackSignalCallback = feedbackSignalCallback; }

    void ReceiveFinished(unsigned long currentTime) override;

    void EnterDiagMode();
    void KeepAlive();
    void ClearFaults();
    void GetBrightnessLevels();
    void GetVinNumber();
    void SetVinNumber(uint8_t *vinNumber);
    void GetOptions();
    void SetOptions(uint8_t *options);
    void ExitDiagMode();

    void SetRadioType(uint8_t radioType);
    bool CanReceiveMessage(uint32_t id) const { return id == _device->rxId; }
};
#endif
