#include "Protocol/AEE2004/Handlers/DIAG/TpMessageHandler_760.hpp"
#include "Protocol/AEE2004/Structs/CAN_760_RD4_RD43.h"
#include <string.h>

const TpMessageHandler_760::DeviceProfile TpMessageHandler_760::DeviceProfiles[4] =
{
    // RADIO_TYPE, TX, RX, diagnostic session, VIN request, request length
    {RadioTypeRd4Rd43, 0x760, 0x660, 0xC0, {0x21, CAN_DIAG_RADIO_RD4_RD43, 0}, 2},
    {RadioTypeRd45, 0x760, 0x660, 0xC0, {0x21, CAN_DIAG_RADIO_RD45, 0}, 2},
    {RadioTypeRd45_2010, 0x760, 0x660, 0xC0, {0x21, CAN_DIAG_RADIO_RD45, 0}, 2},
    {RadioTypeNac, 0x764, 0x664, 0x03, {0x22, 0xF1, 0x90}, 3},
};

void TpMessageHandler_760::InternalProcess()
{
    //this keeps the diag mode alive

    /*
    // TODO this should be using the send_sf or the Send method somehow
    uint8_t data[] = { 0x01, 0x3E };
    _canInterface->SendMessage(0x760, 0, 2, data);
    */
}

void TpMessageHandler_760::ReceiveFinished(unsigned long currentTime)
{
    // Entered diag mode
    if (_rxMsg.len >= 2 && _rxMsg.Buffer[0] == 0x50 && _rxMsg.Buffer[1] == _device->session)
    {
        GetVinNumber();
    }

    // Finished reading  VIN number
    const uint8_t vinOffset = _device->vinRequestLength;
    if (_rxMsg.len == vinOffset + VIN_LENGTH &&
        _rxMsg.Buffer[0] == _device->vinRequest[0] + 0x40 &&
        memcmp(_rxMsg.Buffer + 1, _device->vinRequest + 1, vinOffset - 1) == 0)
    {
        memcpy(_carState->VIN_FOR_HEADUNIT, _rxMsg.Buffer + vinOffset, VIN_LENGTH);

        if (_feedbackSignalCallback != nullptr)
        {
            _carState->SAVE_CONFIG = true;
            _feedbackSignalCallback(FeedbackSignal::VinReadComplete);
        }
    }

    // Finished reading Options
    if (_rxMsg.len >= 2 + sizeof(CAN_760_RD4_RD43_OptionsStruct) &&
        _rxMsg.Buffer[0] == 0x61 && _rxMsg.Buffer[1] == 0xC0)
    {
        CAN_760_RD4_RD43_OptionsStruct options;
        memcpy(&options, _rxMsg.Buffer+2, sizeof(options));

        //
        /*
        debug_print("options.Field1.data.cd_changer_or_usb_enabled: "),debug_println(options.Field1.data.cd_changer_or_usb_enabled);
        debug_print("options.Field2.data.amplifier_enabled: "),debug_println(options.Field2.data.amplifier_enabled);
        debug_print("options.Field4.data.is_amplifier_multiplexed: "),debug_println(options.Field4.data.is_amplifier_multiplexed);

        debug_print("Field1: "),debug_println(options.Field1.asByte, HEX);
        debug_print("Field2: "),debug_println(options.Field2.asByte, HEX);
        debug_print("Field3: "),debug_println(options.Field3.asByte, HEX);
        debug_print("Field4: "),debug_println(options.Field4.asByte, HEX);
        debug_print("Field5: "),debug_println(options.Field5.asByte, HEX);
        //*/
    }
//
/*
    for (uint8_t i = 0; i < _rxMsg.len; i++)
    {
        debug_print(_rxMsg.Buffer[i], HEX);debug_print(' ');
    }
    debug_println();
//*/
}

void TpMessageHandler_760::EnterDiagMode()
{
    uint8_t data[] = { 0x10, _device->session };
    Send(data, 2);
}

void TpMessageHandler_760::KeepAlive()
{
    uint8_t data[] = { 0x3E };
    SendLegacy(data, 1);
}

void TpMessageHandler_760::ClearFaults()
{
    uint8_t data[] = { 0x14, 0xFF, 0x00 };
    SendLegacy(data, 3);
}

void TpMessageHandler_760::GetBrightnessLevels()
{
    uint8_t data[] = { MODE_READ, 0xB0 };
    SendLegacy(data, 2);
}

void TpMessageHandler_760::GetVinNumber()
{
    uint8_t data[3];
    memcpy(data, _device->vinRequest, sizeof(data));
    Send(data, _device->vinRequestLength);
}

void TpMessageHandler_760::SetVinNumber(uint8_t *vinNumber)
{
    uint8_t data[19];

    data[0] = MODE_WRITE;
    data[1] = _device->vinRequest[1];

    for (size_t i = 0; i < 17; i++)
    {
        data[i+2] = vinNumber[i];
    }

    SendLegacy(data, 19);
}

void TpMessageHandler_760::GetOptions()
{
    uint8_t data[] = { MODE_READ, ADDRESS_OPTIONS };
    SendLegacy(data, 2);
}

void TpMessageHandler_760::SetOptions(uint8_t *options)
{
    uint8_t data[7];

    data[0] = MODE_WRITE;
    data[1] = ADDRESS_OPTIONS;

    for (size_t i = 0; i < 5; i++)
    {
        data[i+2] = options[i];
    }

    SendLegacy(data, 7);
}

void TpMessageHandler_760::ExitDiagMode()
{
    uint8_t data[] = { 0x10, 0x81 };
    SendLegacy(data, 2);
}

void TpMessageHandler_760::SetRadioType(uint8_t radioType)
{
    _device = &DeviceProfiles[0];
    for (const auto& device : DeviceProfiles)
    {
        if (device.radioType == radioType)
        {
            _device = &device;
            break;
        }
    }
    SetIds(_device->txId, _device->rxId);
}

void TpMessageHandler_760::SendLegacy(uint8_t* data, size_t length)
{
    if (_device->vinRequest[0] == MODE_READ)
    {
        Send(data, length);
    }
}
