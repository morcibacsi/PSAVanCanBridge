#include "BridgeRuntime.hpp"

#include "Helpers/IgnitionEmulation.hpp"

BridgeRuntime* BridgeRuntime::_instance = nullptr;

BridgeRuntime::BridgeRuntime(
    CarState* carState,
    IApplicationClock* clock,
    IProtocolHandler* source,
    IProtocolHandler* destination,
    IProtocolHandler* diagnostics,
    Hooks hooks)
    : _carState(carState),
      _clock(clock),
      _source(source),
      _destination(destination),
      _diagnostics(diagnostics),
      _hooks(hooks)
{
}

bool BridgeRuntime::Initialize()
{
    if (_carState == nullptr || _clock == nullptr || _source == nullptr || _destination == nullptr)
    {
        return false;
    }

    _instance = this;
    _destination->RegisterMessageHandlers(EmptyImmediateSignal);
    _source->RegisterMessageHandlers(ImmediateSignalTrampoline);
    if (_diagnostics != nullptr)
    {
        _diagnostics->RegisterMessageHandlers(ImmediateSignalTrampoline);
    }
    return true;
}

void BridgeRuntime::ImmediateSignalTrampoline(ImmediateSignal signal)
{
    if (_instance == nullptr)
    {
        return;
    }
    _instance->_destination->ProcessImmediateSignal(signal);
    if (_instance->_diagnostics != nullptr)
    {
        _instance->_diagnostics->ProcessImmediateSignal(signal);
    }
}

bool BridgeRuntime::ProcessSourceOnce()
{
    BusMessage message{};
    if (!_source->ReceiveMessage(message))
    {
        return false;
    }
    HandleSourceMessage(message);
    return true;
}

// Replayed capture frames (car state page) count as received from the source bus. They are taken
// on the source output task: the source-read task can block in its receive call (TWAI waits
// forever) while the source bus is silent, so it would never get to them.
void BridgeRuntime::ProcessInjectedSourceMessages()
{
    BusMessage message{};
    for (int i = 0; i < MaxInjectedPerCall && _carState->CaptureInjectionState.PopDue(_clock->NowMs(), message); i++)
    {
        message.protocol = static_cast<ProtocolType>(_carState->SOURCE_PROTOCOL);
        HandleSourceMessage(message);
    }
}

void BridgeRuntime::HandleSourceMessage(const BusMessage& message)
{
    if (message.id == 0)
    {
        return;
    }
    if (_hooks.sourceMessage != nullptr)
    {
        _hooks.sourceMessage(_hooks.context, message);
    }
    if (_destination->CanAcceptMessage(message))
    {
        _destination->HandleForwardedMessage(message);
    }
    else if (_source->CanParseMessage(message))
    {
        _source->ParseMessage(message);
        // the emulated key wins over the source bus's (USE_IGNITION_SIGNAL_FROM_SOURCE_BUS off)
        ApplyIgnitionEmulation(_carState);
    }
}

bool BridgeRuntime::ProcessDestinationOnce()
{
    BusMessage message{};
    if (!_destination->ReceiveMessage(message))
    {
        return false;
    }
    if (message.id == 0)
    {
        return true;
    }
    if (_hooks.destinationClaim != nullptr && _hooks.destinationClaim(_hooks.context, _clock->NowMs(), message))
    {
        return true;
    }
    if (_source->CanAcceptMessage(message))
    {
        _source->HandleForwardedMessage(message);
        return true;
    }
    if (_destination->CanParseMessage(message))
    {
        _destination->ParseMessage(message);
    }
    if (!_carState->DiagConnected && _diagnostics != nullptr && _diagnostics->CanParseMessage(message))
    {
        _diagnostics->ParseMessage(message);
    }
    else if (_carState->DiagConnected && _hooks.diagnostic != nullptr)
    {
        _hooks.diagnostic(_hooks.context, _clock->NowMs(), message);
    }
    return true;
}

void BridgeRuntime::ProcessDestinationOutputOnce()
{
    _carState->CurrenTime = _clock->NowMs();
    if (_hooks.periodic != nullptr)
    {
        _hooks.periodic(_hooks.context, _carState->CurrenTime);
    }
    ApplyIgnitionEmulation(_carState);  // also with a silent source bus
    _destination->GenerateMessages(IProtocolHandler::MessageDirection::Destination);
    if ((_carState->DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2004) ||
         _carState->DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2010)) &&
        _carState->MultimediaControlState.Update(_carState->CurrenTime))
    {
        _destination->ProcessImmediateSignal(ImmediateSignal::RadioRemote);
    }
    if (_carState->SteeringWheelControlState.Update(_carState->CurrenTime))
    {
        _destination->ProcessImmediateSignal(ImmediateSignal::SteeringWheelRemote);
    }
    if (_carState->TripButtonControlState.Update(_carState->CurrenTime))
    {
        _destination->ProcessImmediateSignal(ImmediateSignal::TripButtonPressed);
    }
    if (_carState->FrontPanelControlState.Update(_carState->CurrenTime))
    {
        _destination->ProcessImmediateSignal(ImmediateSignal::FrontPanelButtons);
    }
    _destination->UpdateMessages(_carState->CurrenTime);
}

void BridgeRuntime::ProcessSourceOutputOnce()
{
    ProcessInjectedSourceMessages();
    // A vehicle setting changed on the head unit goes to the source BSI as a change request
    // (AEE2004 0x15B). Single consumer, so a plain load/store is enough; a request raised in
    // between is sent on the next pass, and every send carries the newest settings anyway.
    if (_carState->CarSettingsChangeRequested.load())
    {
        _carState->CarSettingsChangeRequested.store(false);
        _source->ProcessImmediateSignal(ImmediateSignal::CarSettingsChanged);
    }
    _source->GenerateMessages(IProtocolHandler::MessageDirection::Source);
    _source->UpdateMessages(_carState->CurrenTime);
}

void BridgeRuntime::ProcessOnce()
{
    _carState->CurrenTime = _clock->NowMs();
    while (ProcessSourceOnce()) {}
    while (ProcessDestinationOnce()) {}
    ProcessDestinationOutputOnce();
    ProcessSourceOutputOnce();
}
