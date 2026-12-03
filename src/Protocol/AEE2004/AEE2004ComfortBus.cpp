#include <cstring>
#include <algorithm>
#include "../../Platform/PlatformAttributes.hpp"
#include "../../Helpers/MessageHandlerTupleTemplates.hpp"

#include "AEE2004ComfortBus.hpp"

AEE2004ComfortBus* AEE2004ComfortBus::_instance = nullptr;

AEE2004ComfortBus::AEE2004ComfortBus(
        CarState* carState,
        ITransportLayer* transport,
        MessageScheduler* scheduler,
        IConfigStore* configFile
        )
        : _tripComputerResetHelper(carState)
{
    _instance = this;
    _carState = carState;
    _transportLayer = transport;
    _scheduler = scheduler;
    _configFile = configFile;
    _feedbackSignalCallback = &FeedbackSignalTrampoline;
    _immediateSignalCallback = nullptr;
}

void AEE2004ComfortBus::RegisterMessageHandlers(ImmediateSignalCallback immediateSignalCallback)
{
    _immediateSignalCallback = immediateSignalCallback;

    std::get<MessageHandler_1A1>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_1A8>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_21F>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_128>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_168>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_220>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_221>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_221>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);

    std::get<MessageHandler_217>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_217>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);

    std::get<MessageHandler_15B_2004>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
}

bool IRAM_ATTR AEE2004ComfortBus::ReceiveMessage(BusMessage& message)
{
    message.protocol = ProtocolType::AEE2004;

    bool result = _transportLayer->ReceiveMessage(message);

    return result;
}

void IRAM_ATTR AEE2004ComfortBus::ParseMessage(const BusMessage& message)
{
    if (_carState == nullptr)
    {
        return;
    }
    processHandlersTuple(handlers, _carState, message);
}

void AEE2004ComfortBus::GenerateMessages(MessageDirection direction)
{
    // Generate messages based on the car state and send them via the transport layer.

    if (_carState == nullptr || _scheduler == nullptr)
    {
        return;
    }

    if (direction == MessageDirection::Source)
    {
        //GenerateMessagesForSource();

        //
        /*
        BusMessage msg_036 = { 0x036, 0x00, {0x0E, 0x00, 0x00, 0x21, 0x21, 0x80, 0x00, 0xA0}, 8, 0, false, ProtocolType::AEE2004, MessageType::Normal, 100, true };
        _transportLayer->SendMessage(msg_036);

        uint8_t temperature = _carState->ExternalTemperature;
        BusMessage msg_0f6 = { 0x0F6, 0x00, {0x8E, 0x71, 0x21, 0x8D, 0xF3, 0x65, temperature, 0x50}, 8, 0, false, ProtocolType::AEE2004, MessageType::Normal, 100, true };
        _transportLayer->SendMessage(msg_0f6);
        //*/

        // the bridge answers for the car's removed display, see the 167 handler for when it is sent
        BusMessage emfMessage = std::get<MessageHandler_167>(handlers).Generate(_carState);
        _scheduler->AddOrUpdateMessage(emfMessage, _carState->CurrenTime);

        if (_carState->EMULATE_DISPLAY_ON_SOURCE)
        {
            _tripComputerResetHelper.Process();
        }

        return;
    }

    if (direction == MessageDirection::Destination)
    {
        processGeneratorsTuple(handlers, _carState, _scheduler);
        return;
    }
}

void AEE2004ComfortBus::HandleFeedbackSignal(FeedbackSignal signal)
{
    // React to signals and send immediate messages via the transport layer.
    //printf("AEE2004ComfortBus::HandleFeedbackSignal: %d\n", (int)signal);
    switch (signal)
    {
        case FeedbackSignal::IgnitionChanged:
        {
            /*
            if (_carState->IsReverseEngaged)
            {
                auto aasHandler = _messageHandlersForSource.find(0xA68);
                if (aasHandler != _messageHandlersForSource.end())
                {
                    auto message = aasHandler->second->Generate(_carState);
                    _transportLayer->SendMessage(message, true);
                }
            }
            */

            //_canPopupHandler->SetIgnition(_carState->CurrenTime, _carState->Ignition);
            break;
        }
        case FeedbackSignal::CarSettingsChanged:
        {
            // Settings have changed, save to config file if needed.
            if (_carState->SAVE_CONFIG)
            {
                _configFile->Write();
                _carState->SAVE_CONFIG = false;
            }
            break;
        }
        case FeedbackSignal::TripComputerDataReceived:
        {
            _tripComputerResetHelper.OnTripComputerData();
            break;
        }
        default:
            break;
    }


    if (signal == FeedbackSignal::GetTripComputerData)
    {
        BusMessage immediateMsg;
        immediateMsg.id = 0x400;
        immediateMsg.data[0] = 0x01;
        immediateMsg.dataLength = 1;
        //_transportLayer->SendMessage(immediateMsg);
    }
}


bool AEE2004ComfortBus::CanAcceptMessage(const BusMessage& message)
{
    if (message.protocol == ProtocolType::AEE2004)
    {
        return true;
    }
    if (message.protocol == ProtocolType::AEE2010)
    {
        switch (message.id)
        {
            case 0x297://VTH
            //case 0x4B2://VTH
            case 0x530://VTH
            case 0x5F0://VTH

            case 0x31C://MATT
            //case 0x4B0://MATT
            case 0x532://MATT
            case 0x5F2://MATT
            return true;
            break;

        default:
            return false;
            break;
        }
    }
    return false;
}

void AEE2004ComfortBus::HandleForwardedMessage(const BusMessage& message)
{
    //printf("AEE2004ComfortBus::HandleForwardedMessage: %X\n", (unsigned int)message.id);
    _transportLayer->SendMessage(message);
}

void AEE2004ComfortBus::UpdateMessages(uint64_t currentTime)
{
    // Let the scheduler manage periodic sending.
    _scheduler->Update(currentTime, *_transportLayer);
}

void AEE2004ComfortBus::ProcessImmediateSignal(ImmediateSignal signal)
{
    switch (signal)
    {
        case ImmediateSignal::RadioRemote:
        {
            SendImmediateMessage(0x21F);
            if (_carState->EMULATE_STEERING_WHEEL_CONTROLS_WITH_STALK)
            {
                SendImmediateMessage(0x0A2);
            }
            break;
        }
        case ImmediateSignal::TripButtonPressed:
        {
            SendImmediateMessage(0x221);
            break;
        }
        case ImmediateSignal::ReverseChanged:
        {
            SendImmediateMessage(0x0F6);
            SendImmediateMessage(0x036);
            break;
        }
        case ImmediateSignal::CruiseControl:
        {
            SendImmediateMessage(0x1A8);
            SendImmediateMessage(0x228);
            SendImmediateMessage(0x128);
            SendImmediateMessage(0x168);
            break;
        }
        case ImmediateSignal::SpeedAndRpm:
        {
            SendImmediateMessage(0x0B6);
            SendImmediateMessage(0x297);
            break;
        }
        case ImmediateSignal::CarSettingsChanged:
        {
            SendImmediateMessage(0x15B);
            break;
        }
        case ImmediateSignal::PopupMessage:
        {
            SendImmediateMessage(0x1A1);
            break;
        }
        case ImmediateSignal::SteeringWheelRemote:
        {
            SendImmediateMessage(0x0A2);
            break;
        }
        default:
            break;
    }
}

void AEE2004ComfortBus::SendImmediateMessage(uint32_t id)
{
    //printf("AEEE2004 SendImmediateMessage: %X\n", (unsigned int)id);

    std::apply([&](auto&... handler) {
        (..., (std::remove_reference_t<decltype(handler)>::MessageId == id
            ? (
                _scheduler->AddOrUpdateMessage(handler.Generate(_carState), _carState->CurrenTime),
                _scheduler->SendImmedateMessage(id, _carState->CurrenTime, *_transportLayer),
                void()
            )
            : void()));
    }, handlers);
}

bool IRAM_ATTR AEE2004ComfortBus::CanParseMessage(const BusMessage& message)
{
    for (uint32_t id : SupportedMessageIds)
    {
        if (id == message.id)
        {
            return true;
        }
    }
    return false;
}
