#include <string.h>
#include "../../Platform/PlatformAttributes.hpp"
#include "../../Helpers/MessageHandlerTupleTemplates.hpp"

#include "AEE2001ComfortBus.hpp"

AEE2001ComfortBus* AEE2001ComfortBus::_instance = nullptr;

AEE2001ComfortBus::AEE2001ComfortBus(
    CarState* carState,
    ITransportLayer* transport,
    MessageScheduler* scheduler
    )
{
    _instance = this;
    _transportLayer = transport;
    _schedulerForSourceNetwork = scheduler;
    _carState = carState;
    _feedbackSignalCallback = nullptr;
    _immediateSignalCallback = nullptr;

    _canPopupHandler = new CanDisplayPopupHandler3(_carState);
    _tripComputerResetHelper = new TripComputerResetHelper(_carState);
}

void AEE2001ComfortBus::RegisterMessageHandlers(ImmediateSignalCallback immediateSignalCallback)
{
    _feedbackSignalCallback = &FeedbackSignalTrampoline;
    _immediateSignalCallback = immediateSignalCallback;

    _tripComputerResetHelper->SetFeedbackSignalCallback(_feedbackSignalCallback);

    std::get<MessageHandler_4FC>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);

    std::get<MessageHandler_8A4>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_8A4>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);
    std::get<MessageHandler_8A4>(handlers).SetCanDisplayPopupHandler(_canPopupHandler);

    std::get<MessageHandler_8C4>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);

    std::get<MessageHandler_9C4>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);

    _canPopupHandler->SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_524>(handlers).SetCanDisplayPopupHandler(_canPopupHandler);

    std::get<MessageHandler_564>(handlers).SetCanDisplayPopupHandler(_canPopupHandler);
    std::get<MessageHandler_564>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);
    std::get<MessageHandler_564>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);

    std::get<MessageHandler_824>(handlers).SetImmediateSignalCallback(_immediateSignalCallback);

    std::get<MessageHandler_A68>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);
    std::get<MessageHandler_A5C>(handlers).SetFeedbackSignalCallback(_feedbackSignalCallback);
}

bool AEE2001ComfortBus::ReceiveMessage(BusMessage& message)
{
    message.protocol = ProtocolType::AEE2001;
    return _transportLayer->ReceiveMessage(message);
}

void AEE2001ComfortBus::ParseMessage(const BusMessage& message)
{
    if (_carState == nullptr)
    {
        return;
    }

    processHandlersTuple(handlers, _carState, message);
}

void AEE2001ComfortBus::GenerateMessages(MessageDirection direction)
{
    if (direction == MessageDirection::Source)
    {
        GenerateMessagesForSource();
        _canPopupHandler->Process(_carState->CurrenTime);
        _tripComputerResetHelper->Process();
        return;
    }

    if (direction == MessageDirection::Destination)
    {
        return;
    }
}

void AEE2001ComfortBus::GenerateMessagesForSource()
{
    if (_carState == nullptr || _schedulerForSourceNetwork == nullptr)
    {
        return;
    }

    // only for testing without BSI on bench
    //
    /*
    BusMessage ignitionMessage = std::get<MessageHandler_8A4>(handlers).Generate(_carState);;
    ignitionMessage.isActive = true;
    _schedulerForSourceNetwork->AddOrUpdateMessage(ignitionMessage, _carState->CurrenTime);
    //*/

    // only for testing the CDC response message, requires the original EMF + headunit for testing
    //
    /*
    BusMessage cdcMessage = std::get<MessageHandler_4EC>(handlers).Generate(_carState);
    cdcMessage.isActive = true;
    _schedulerForSourceNetwork->AddOrUpdateMessage(cdcMessage, _carState->CurrenTime);
    _transportLayer->SendMessage(cdcMessage, true);
    //*/

    BusMessage aasMessage = std::get<MessageHandler_A68>(handlers).Generate(_carState);
    _schedulerForSourceNetwork->AddOrUpdateMessage(aasMessage, _carState->CurrenTime);

    BusMessage acMessage = std::get<MessageHandler_A5C>(handlers).Generate(_carState);
    _schedulerForSourceNetwork->AddOrUpdateMessage(acMessage, _carState->CurrenTime);

    BusMessage emfMessage = std::get<MessageHandler_5E4>(handlers).Generate(_carState);
    _schedulerForSourceNetwork->AddOrUpdateMessage(emfMessage, _carState->CurrenTime);

    BusMessage emfMessage2 = std::get<MessageHandler_984>(handlers).Generate(_carState);
    _schedulerForSourceNetwork->AddOrUpdateMessage(emfMessage2, _carState->CurrenTime);
}

void AEE2001ComfortBus::HandleFeedbackSignal(FeedbackSignal signal)
{
    // React to signals and send immediate messages via the transport layer.
    switch (signal)
    {
        case FeedbackSignal::GetTripComputerData:
        {
            bool emulateDisplay = _carState->EMULATE_DISPLAY_ON_SOURCE;
            bool reverseNotEngaged = (_carState->IsReverseEngaged == 0);
            bool reverseEngagedButParkingAidIsNotVanBusType =
                (_carState->IsReverseEngaged == 1 && _carState->PARKING_AID_TYPE != 0x01);

            if (emulateDisplay && (reverseNotEngaged || reverseEngagedButParkingAidIsNotVanBusType))
            {
                BusMessage msgToSend = std::get<MessageHandler_564>(handlers).Generate(_carState);
                _transportLayer->SendMessage(msgToSend, true);
            }
            break;
        }
        case FeedbackSignal::QueryAirConData:
        {
            BusMessage msgToSend = std::get<MessageHandler_ADC>(handlers).Generate(_carState);
            _transportLayer->SendMessage(msgToSend, false);
            break;

        }
        case FeedbackSignal::QueryParkingRadarData:
        {
            BusMessage msgToSend = std::get<MessageHandler_AE8>(handlers).Generate(_carState);
            _transportLayer->SendMessage(msgToSend, true);
            break;
        }
        case FeedbackSignal::IgnitionChanged:
        {
            if (_carState->IsReverseEngaged)
            {
                BusMessage msgToSend = std::get<MessageHandler_A68>(handlers).Generate(_carState);

                if (msgToSend.isActive)
                {
                    _transportLayer->SendMessage(msgToSend, true);
                }
            }

            _canPopupHandler->SetIgnition(_carState->CurrenTime, _carState->Ignition);
            break;
        }
        case FeedbackSignal::ResetTripComputer:
        {
            // 5E4 is the display's frame, sent only when the bridge emulates the display
            if (_carState->EMULATE_DISPLAY_ON_SOURCE)
            {
                BusMessage msgToSend = std::get<MessageHandler_5E4>(handlers).Generate(_carState);
                _transportLayer->SendMessage(msgToSend, true);
            }
            break;
        }
        case FeedbackSignal::TripComputerDataReceived:
        {
            _tripComputerResetHelper->OnTripComputerData();
            break;
        }

        default:
            break;
    }
}

void AEE2001ComfortBus::UpdateMessages(uint64_t currentTime)
{
    // Let the scheduler manage periodic sending.
    //printf("AEE2001ComfortBus::UpdateMessages\n");
    _schedulerForSourceNetwork->Update(currentTime, *_transportLayer);
}

void AEE2001ComfortBus::ProcessImmediateSignal(ImmediateSignal signal)
{
    return;
}

bool IRAM_ATTR AEE2001ComfortBus::CanParseMessage(const BusMessage& message)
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
