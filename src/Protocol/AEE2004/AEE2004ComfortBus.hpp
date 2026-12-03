#pragma once

#include "../BusMessage.hpp"
#include "../IProtocolHandler.hpp"
#include "../ITransportLayer.hpp"
#include "../IMessageHandler.hpp"
#include "../MessageScheduler.hpp"
#include "../FeedbackSignal.hpp"
#include "../ImmediateSignal.hpp"
#include "../../Helpers/CarState.hpp"
#include "../../Helpers/SupportedMessageHelperTemplate.hpp"
#include "../../Helpers/IConfigStore.hpp"

#include "Handlers/AAS/MessageHandler_0E1_2004.hpp"

#include "Handlers/BSI/MessageHandler_0A2_2004.hpp"
#include "Handlers/BSI/MessageHandler_0B6_2004.hpp"
#include "Handlers/BSI/MessageHandler_0E6_2004.hpp"
#include "Handlers/BSI/MessageHandler_0E8_2004.hpp"
#include "Handlers/BSI/MessageHandler_0F6_2004.hpp"
#include "Handlers/BSI/MessageHandler_1A1_2004.hpp"
#include "Handlers/BSI/MessageHandler_1A8_2004.hpp"
#include "Handlers/BSI/MessageHandler_2A1_2004.hpp"
#include "Handlers/BSI/MessageHandler_2B6_2004.hpp"
#include "Handlers/BSI/MessageHandler_2E1_2004.hpp"
#include "Handlers/BSI/MessageHandler_3A7_2004.hpp"
#include "Handlers/BSI/MessageHandler_3B6_2004.hpp"
#include "Handlers/BSI/MessageHandler_10B_2004.hpp"
#include "Handlers/BSI/MessageHandler_21F_2004.hpp"
#include "Handlers/BSI/MessageHandler_036_2004.hpp"
#include "Handlers/BSI/MessageHandler_120_2004.hpp"
#include "Handlers/BSI/MessageHandler_126_2004.hpp"
#include "Handlers/BSI/MessageHandler_127_2004.hpp"
#include "Handlers/BSI/MessageHandler_128_2004.hpp"
#include "Handlers/BSI/MessageHandler_136_2004.hpp"
#include "Handlers/BSI/MessageHandler_161_2004.hpp"
#include "Handlers/BSI/MessageHandler_168_2004.hpp"
#include "Handlers/BSI/MessageHandler_220_2004.hpp"
#include "Handlers/BSI/MessageHandler_221_2004.hpp"
#include "Handlers/BSI/MessageHandler_227_2004.hpp"
#include "Handlers/BSI/MessageHandler_260_2004.hpp"
#include "Handlers/BSI/MessageHandler_261_2004.hpp"
#include "Handlers/BSI/MessageHandler_336_2004.hpp"
#include "Handlers/BSI/MessageHandler_361_2004.hpp"

#include "Handlers/BTEL/MessageHandler_15B_2004.hpp"

#include "Handlers/CLV/MessageHandler_1E3_2004.hpp"
#include "Handlers/CMB/MessageHandler_217_2004.hpp"

#include "Handlers/EMF/MessageHandler_167_2004.hpp"
#include "Handlers/EMF/MessageHandler_228_2004.hpp"

#include "Handlers/VTH/MessageHandler_297_2004.hpp"

#include "Handlers/RAD/MessageHandler_0A4_2004.hpp"
#include "Handlers/RAD/MessageHandler_165_2004.hpp"
#include "Handlers/RAD/MessageHandler_1A5_2004.hpp"
#include "Handlers/RAD/MessageHandler_225_2004.hpp"
#include "Handlers/RAD/MessageHandler_265_2004.hpp"
#include "Handlers/RAD/MessageHandler_2A5_2004.hpp"
#include "Handlers/RAD/MessageHandler_2E3_2004.hpp"
#include "Handlers/RAD/MessageHandler_323_2004.hpp"
#include "Handlers/RAD/MessageHandler_325_2004.hpp"
#include "Handlers/RAD/MessageHandler_363_2004.hpp"
#include "Handlers/RAD/MessageHandler_3A5_2004.hpp"

#include "Handlers/KML/MessageHandler_123_2004.hpp"
#include "Handlers/KML/MessageHandler_1A3_2004.hpp"
#include "Handlers/KML/MessageHandler_223_2004.hpp"

// The long press logic of the AEE2001 display emulation, shared with this bus
#include "../AEE2001/Handlers/EMF/TripComputerResetHelper.hpp"

class AEE2004ComfortBus : public IProtocolHandler
{
    private:

    CarState* _carState;  // Car state.
    ITransportLayer* _transportLayer;  // Transport layer (CAN, LIN, etc.)
    MessageScheduler* _scheduler;  // Message scheduler injected via constructor.

    IConfigStore* _configFile;

    TripComputerResetHelper _tripComputerResetHelper;

    ImmediateSignalCallback _immediateSignalCallback;
    FeedbackSignalCallback _feedbackSignalCallback;

    static AEE2004ComfortBus* _instance;
    static void FeedbackSignalTrampoline(FeedbackSignal signal)
    {
        if (_instance) _instance->HandleFeedbackSignal(signal);
    }

    void SendImmediateMessage(uint32_t id);

    public:
    std::tuple<
        MessageHandler_0E1,
        MessageHandler_0A2_2004,
        MessageHandler_0B6,
        MessageHandler_0E6,
        MessageHandler_0E8,
        MessageHandler_0F6,
        MessageHandler_1A1,
        MessageHandler_1A8,
        MessageHandler_2A1,
        MessageHandler_2B6,
        MessageHandler_2E1,
        MessageHandler_3A7,
        MessageHandler_3B6,
        MessageHandler_10B,
        MessageHandler_21F,
        MessageHandler_036,
        MessageHandler_120,
        MessageHandler_126,
        MessageHandler_127,
        MessageHandler_128,
        MessageHandler_136,
        MessageHandler_161,
        MessageHandler_168,
        MessageHandler_217,
        MessageHandler_220,
        MessageHandler_221,
        MessageHandler_227,
        MessageHandler_260_2004,
        MessageHandler_261,
        MessageHandler_336,
        MessageHandler_361,
        MessageHandler_15B_2004,
        MessageHandler_1E3,
        MessageHandler_167,
        MessageHandler_228_2004,
        MessageHandler_297,
        MessageHandler_0A4_2004,
        MessageHandler_165_2004,
        MessageHandler_1A5_2004,
        MessageHandler_225_2004,
        MessageHandler_265_2004,
        MessageHandler_2A5_2004,
        MessageHandler_2E3_2004,
        MessageHandler_323_2004,
        MessageHandler_325_2004,
        MessageHandler_363_2004,
        MessageHandler_3A5_2004,
        MessageHandler_123_2004,
        MessageHandler_1A3_2004,
        MessageHandler_223_2004
    > handlers;

    constexpr static auto SupportedMessageIds = ExtractMessageIds<decltype(handlers)>();

    AEE2004ComfortBus(
        CarState* carState,
        ITransportLayer* transport,
        MessageScheduler* scheduler,
        IConfigStore* configFile
    );

    void RegisterMessageHandlers(ImmediateSignalCallback immediateSignalCallback) override;

    bool ReceiveMessage(BusMessage& message) override;

    void ParseMessage(const BusMessage& message) override;

    void GenerateMessages(MessageDirection direction) override;

    void HandleFeedbackSignal(FeedbackSignal signal);

    bool CanAcceptMessage(const BusMessage& message) override;

    void HandleForwardedMessage(const BusMessage& message) override;

    void UpdateMessages(uint64_t currentTime) override;

    void ProcessImmediateSignal(ImmediateSignal signal) override;

    bool CanParseMessage(const BusMessage& message) override;
};
