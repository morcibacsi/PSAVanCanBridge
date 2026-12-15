#include "BoardConfig.h"

#include <stdio.h>
#include  <vector>
#include "esp_sleep.h"
#include "driver/gpio.h"
#include "driver/rtc_io.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_timer.h"

#include "Protocol/IProtocolHandler.hpp"
#include "Protocol/ITransportLayer.hpp"

#include "Protocol/VANTransportLayer.hpp"
#include "Protocol/VANTransportLayerOnSerial.hpp"
#include "Protocol/AEE2001/AEE2001ComfortBus.hpp"

#include "lib/IVanMessageSender.h"
#include "lib/esp32_hulp_van_tx/HulpVanTx.hpp"
#if BOARD_SECOND_CAN_TYPE == 4
#include "Platform/Esp/lib/Tss463VanAdapter.hpp"
#endif
#ifdef CONFIG_IDF_TARGET_ESP32C6
#include "Platform/Esp/lib/LpCoreVanAdapter.hpp"
#endif

#include "lib/CanMessageSender/CanMessageSenderEsp32Idf.h"
#include "lib/CanMessageSender/CanMessageSenderMcp2515Idf.h"

#include "Protocol/CANTransportLayer.hpp"
#include "Protocol/CANTransportLayerOnSerial.hpp"
#include "Protocol/MutableTransportLayer.hpp"
#include "Protocol/AEE2004/AEE2004ComfortBus.hpp"

#include "Protocol/AEE2010/AEE2010ComfortBus.hpp"

#include "Protocol/WebSocketSerial.hpp"
#include "Platform/Esp/Helpers/WebServer/Endpoints/LawicelWebSocketEndpoint.hpp"

#include "RgbLed.hpp"
#include "Platform/Esp/Helpers/TimeProvider.hpp"

#include "Helpers/CarState.hpp"
#include "Helpers/FileSystem.hpp"
#include "Helpers/ConfigFile.hpp"
#include "Helpers/CrcStore.hpp"
#include "Helpers/CpuConfig.h"
#include "Helpers/WebServer/WebServer.hpp"
#include "Helpers/PSADiag/PsaDiagLib.h"
#include "Helpers/NacUrl/NacUrlJob.hpp"
#include "Helpers/HeadUnitVin/HeadUnitVinJob.hpp"
#include "Protocol/Uds/UdsChannel.hpp"
#include "Helpers/FuelRefillTracker.hpp"
#include "Application/BridgeRuntime.hpp"
#include "Platform/Esp/EspDelayProvider.hpp"
#include "Helpers/CanTransceiverControl.hpp"

IVanMessageSender* sourceVanMessageSender = nullptr;
ICanMessageSender* sourceCanMessageSender = nullptr;
ICanMessageSender* destinationCanMessageSender = nullptr;

ITransportLayer* sourceTransportLayer = nullptr;
ITransportLayer* destinationTransportLayer = nullptr;
// The CAN transports, wrapped so Lawicel (mute=1) can pause the bridge's own sending.
MutableTransportLayer* sourceCanOutput = nullptr;
MutableTransportLayer* destinationCanOutput = nullptr;

IProtocolHandler* sourceProtocolHandler = nullptr;
IProtocolHandler* destinationProtocolHandler = nullptr;

PsaDiagLib* psaDiagLib = nullptr;
UdsChannel* udsChannel = nullptr;
UdsJobLock udsJobLock;
NacUrlJob* nacUrlJob = nullptr;
HeadUnitVinJob* headUnitVinJob = nullptr;
EspDelayProvider isoTpDelayProvider;

CarState* carState = nullptr;
CrcStore* crcStore = nullptr;

FileSystem* fileSystem = nullptr;
ConfigFile* configFile = nullptr;

TaskHandle_t ReadSourceTask = nullptr;
TaskHandle_t ReadDestinationTask = nullptr;
TaskHandle_t SendToSourceTask = nullptr;
TaskHandle_t SendToDestinationTask = nullptr;

RgbLed* led = nullptr;
TimeProvider* timeProvider = nullptr;
WifiManager* wifiManager = nullptr;
DeviceApi* deviceApi = nullptr;
WebServer* webServer = nullptr;
WebSocketSerial* webSocketSerial = nullptr;
LawicelWebSocketEndpoint* lawicelWebSocket = nullptr;
FuelRefillTracker* fuelRefillTracker = nullptr;
BridgeRuntime* bridgeRuntime = nullptr;
CanTransceiverControl* canTransceiverControl = nullptr;

std::vector<InitItem> crcStoreItems;
bool automaticallyStoreNewIds = false;

//#include "Helpers/Ble/NimBLE.h"
//NimBLE ble;

#define VAN_RX_PIN BOARD_CAN2_RX_PIN
#define VAN_TX_PIN BOARD_CAN2_TX_PIN
#define VAN_DATA_RX_LED_INDICATOR_PIN BOARD_LED_PIN

#define CAN1_RX_PIN BOARD_CAN1_RX_PIN
#define CAN1_TX_PIN BOARD_CAN1_TX_PIN

#define CAN2_RX_PIN BOARD_CAN2_RX_PIN
#define CAN2_TX_PIN BOARD_CAN2_TX_PIN

#define SDA_PIN BOARD_SDA_PIN
#define SCL_PIN BOARD_SCL_PIN

uint64_t IRAM_ATTR millis() {
    return (uint64_t)(esp_timer_get_time() / 1000ULL);
}

class EspApplicationClock final : public IApplicationClock
{
public:
    uint64_t NowMs() const override { return millis(); }
};

EspApplicationClock applicationClock;

void SendImmediateSignalToDestination(ImmediateSignal signal) {
    if (destinationProtocolHandler != nullptr)
    {
        destinationProtocolHandler->ProcessImmediateSignal(signal);
    }
    if (signal == ImmediateSignal::StartVinRead && headUnitVinJob != nullptr)
    {
        headUnitVinJob->Start(carState->RADIO_TYPE);
    }
}

void EmptyImmediateSignalCaller(ImmediateSignal signal) { }

void PrintMessage(const BusMessage& message)
{
    const size_t safeDataLength = (message.dataLength > sizeof(message.data)) ? sizeof(message.data) : message.dataLength;
    //if (message.id == 0x8C4 || message.id == 0x564)
    //if (message.id == 0x9C4)
    //if (message.id == 0x0F6 || message.id == 0x036)
    {
        //printf("printing message \n");
        printf("<< Id: %03X ", (unsigned int)(message.id));
        for (size_t i = 0; i < safeDataLength; i++)
        {
            if (i != safeDataLength - 1)
            {
                printf("%02X ", message.data[i]);
            }
            else
            {
                printf("%02X ", message.data[i]);
                printf("%04X", (unsigned int)(message.crc));
            }
        }
        printf("\n");
    }
}

void PrintMessageToWebSocket(const uint8_t network, const uint8_t direction, const BusMessage& message)
{
    // LogDirection: 1 incoming, 2 outgoing, 3 both (a bit mask)
    if (network == 0 || direction == 0 || network != carState->LogNetwork || (direction & carState->LogDirection) == 0)
    {
        return;
    }

    const size_t safeDataLength = (message.dataLength > sizeof(message.data)) ? sizeof(message.data) : message.dataLength;
    char buffer[256];
    int offset = 0;
    if (carState->LogDirection == 3)
    {
        // Both directions: "<" for a frame the bridge received, ">" for one it sent.
        // One direction alone keeps the plain "ID data" line.
        offset = sprintf(buffer, "%c ", direction == 1 ? '<' : '>');
    }
    //int offset = sprintf(buffer, "<< Id: %03X ", (unsigned int)(message.id));
    offset += sprintf(buffer + offset, "%03X ", (unsigned int)(message.id));
    for (size_t i = 0; i < safeDataLength; i++)
    {
        offset += sprintf(buffer + offset, "%02X ", message.data[i]);
    }
    //offset += sprintf(buffer + offset, "%04X", (unsigned int)(message.crc));
    offset += sprintf(buffer + offset, "\n");
    webSocketSerial->WriteMonitorLine(buffer, offset);
}

void ReadSourceFunction(void * parameter)
{
    do
    {
        if (bridgeRuntime->ProcessSourceOnce())
        {
            taskYIELD();
        }
        else
        {
            vTaskDelay(pdMS_TO_TICKS(10));
        }
    } while (1);
}

void ReadDestinationFunction(void * parameter)
{
    do
    {
        const bool received = bridgeRuntime->ProcessDestinationOnce();
        // The diagnostic jobs run on this task, which also passes them the frames.
        nacUrlJob->Process(millis());
        headUnitVinJob->Process(millis());
        if (received)
        {
            taskYIELD();
        }
        else
        {
            vTaskDelay(pdMS_TO_TICKS(10));
        }
    } while (1);
}

void SendToDestinationFunction(void * parameter)
{
    do
    {
        // Right after the wake-up, so client frames of one ID leave one tick (10 ms) apart.
        lawicelWebSocket->ProcessTransmit(LawicelWebSocketEndpoint::DestinationNetwork);
        bridgeRuntime->ProcessDestinationOutputOnce();
        vTaskDelay(pdMS_TO_TICKS(10));
    } while (1);
}

void SendToSourceFunction(void * parameter)
{
    do
    {
        lawicelWebSocket->ProcessTransmit(LawicelWebSocketEndpoint::SourceNetwork);
        bridgeRuntime->ProcessSourceOutputOnce();
        vTaskDelay(pdMS_TO_TICKS(10));
    } while (1);
}

void RuntimePeriodicHook(void*, uint64_t currentTime)
{
    timeProvider->Process(currentTime);
    webServer->Process();
    fuelRefillTracker->Process(currentTime);
}

void RuntimeDiagnosticHook(void*, uint64_t currentTime, const BusMessage& message)
{
    psaDiagLib->ProcessIncomingMessage(
        currentTime,
        message.id,
        message.dataLength,
        const_cast<uint8_t*>(message.data));
    psaDiagLib->Loop(currentTime);
}

// While a diagnostic job runs, its replies go only to the job.
bool RuntimeDestinationClaimHook(void*, uint64_t currentTime, const BusMessage& message)
{
    return udsJobLock.IsBusy() && udsChannel->Receive(currentTime, message);
}

bool IsUdsJobRunning(void*)
{
    return udsJobLock.IsBusy();
}

void HandleHeadUnitVinFeedback(FeedbackSignal signal)
{
    if (signal == FeedbackSignal::VinReadComplete && carState->SAVE_CONFIG)
    {
        configFile->Write();
        carState->SAVE_CONFIG = false;
    }
}

void RuntimeSourceMessageHook(void*, const BusMessage& message)
{
    PrintMessageToWebSocket(1, 1, message);
    if (sourceProtocolHandler->CanParseMessage(message))
    {
        PrintMessage(message);
    }
}

void LogSourceTransportMessage(const uint8_t network, const uint8_t direction, const BusMessage& message)
{
    lawicelWebSocket->OnBusFrame(network, direction, message);
    // Incoming source frames are already logged by RuntimeSourceMessageHook.
    if (direction == 2)
    {
        PrintMessageToWebSocket(network, direction, message);
    }
}

void LogDestinationTransportMessage(const uint8_t network, const uint8_t direction, const BusMessage& message)
{
    lawicelWebSocket->OnBusFrame(network, direction, message);
    PrintMessageToWebSocket(network, direction, message);
}

extern "C" void app_main(void)
{
    /* If user is using USB-serial-jtag then idf monitor needs some time to
    *  re-connect to the USB port. We wait 1 sec here to allow for it to make the reconnection
    *  before we print anything. Otherwise the chip will go back to sleep again before the user
    *  has time to monitor any output.
    */
    vTaskDelay(pdMS_TO_TICKS(2000));

    carState = new CarState();

    led = new RgbLed(BOARD_LED_PIN);

    fileSystem = new FileSystem();
    fileSystem->Init();

    configFile = new ConfigFile(carState);

    if (configFile->Read() == false)
    {
        configFile->Write();
    };

    printf("Firmware version: %s\n", carState->Version);
    printf("Source protocol: %d\n", carState->SOURCE_PROTOCOL);
    printf("Destination protocol: %d\n", carState->DESTINATION_PROTOCOL);

    timeProvider = new TimeProvider(SDA_PIN, SCL_PIN, carState);
    timeProvider->Start();

    fuelRefillTracker = new FuelRefillTracker(carState);

    printf("Create webserver\n");
    webSocketSerial = new WebSocketSerial(carState);
    lawicelWebSocket = new LawicelWebSocketEndpoint();
    wifiManager = new WifiManager(carState);
    wifiManager->Start();
    deviceApi = new DeviceApi(carState, configFile, timeProvider, SendImmediateSignalToDestination);
    webServer = new WebServer(carState, wifiManager, deviceApi, fuelRefillTracker, webSocketSerial, lawicelWebSocket);
    webServer->CreateWebServer();
    printf("Webserver created\n");

    canTransceiverControl = new CanTransceiverControl();
    canTransceiverControl->WakeUp();

    //if (carState->SOURCE_PROTOCOL == carState->DESTINATION_PROTOCOL)
    //{
        //led->setColor(255, 0, 0);
    //}

    if (carState->SOURCE_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2001))
    {
        printf("Source AEE2001\n");
        crcStoreItems = {
            {0x9C4},
            {0x824},
            {0x8FC},
            {0xE24},
            {0x4FC},
            {0x4DC, 0x8, false}, {0x4DC, 0xC, false},
            {0x464},
            {0x8A4},
            {0x524},
            {0x564},
            {0x664},
            {0x744},
            {0x5E4},
            {0x4D4},
            {0xADC}
        };

        #if BOARD_SECOND_CAN_TYPE == 4
            using VanChannelMode = Tss463VanAdapter::ChannelMode;
            // Fixed TSS463 mailbox layout: capacity + one status byte per channel.
            // Unlisted normal/query identifiers share channel 13. ACK/reply slots
            // are separate bridge indices and can be assigned any free channel.
            const Tss463VanAdapter::ChannelConfig vanChannels[] = {
                { 13, VanChannelMode::SharedTx, 0,     28 },
                { 10, VanChannelMode::Transmit, 0x5E4, 2 },
                { 10, VanChannelMode::Query,    0x564, 28 }, // Reuse 5E4 mailbox after disabling it.
                {  0, VanChannelMode::Ack,      0x8C4, 6, 0 },
                {  1, VanChannelMode::Ack,      0x9C4, 2,  1 },
                {  2, VanChannelMode::Ack,      0x744, 12, 2 },
                {  5, VanChannelMode::Reply,    0x4EC, 12, 0 },
            }; // 94 of 128 RAM bytes; channel 10 reserves max(2, 28) + 1 once.
            sourceVanMessageSender = new Tss463VanAdapter(
                BOARD_SPI_INSTANCE,
                static_cast<gpio_num_t>(BOARD_MISO_PIN),
                static_cast<gpio_num_t>(BOARD_MOSI_PIN),
                static_cast<gpio_num_t>(BOARD_SCK_PIN),
                static_cast<gpio_num_t>(BOARD_CS_PIN),
                VAN_125KBPS, vanChannels, sizeof(vanChannels) / sizeof(vanChannels[0]));
            auto* rmtReceiver = new ESP32_RMT_VAN_RX(VAN_RX_PIN, VAN_DATA_RX_LED_INDICATOR_PIN, VAN_LINE_LEVEL_HIGH, VAN_NETWORK_TYPE_COMFORT);
            rmtReceiver->Start();
            sourceTransportLayer = new VANTransportLayer(
                sourceVanMessageSender, rmtReceiver, new NullLpCoreVanDiagnostics());
        #elif CONFIG_IDF_TARGET_ESP32
            NullLpCoreVanDiagnostics* nullLpCoreVanDiagnostics = new NullLpCoreVanDiagnostics();

            sourceVanMessageSender = new HulpVanTx(VAN_RX_PIN, VAN_TX_PIN);
            auto* rmtReceiver = new ESP32_RMT_VAN_RX(VAN_RX_PIN, VAN_DATA_RX_LED_INDICATOR_PIN, VAN_LINE_LEVEL_HIGH, VAN_NETWORK_TYPE_COMFORT);
            rmtReceiver->Start();
            sourceTransportLayer = new VANTransportLayer(sourceVanMessageSender, rmtReceiver, nullLpCoreVanDiagnostics);
        #elif CONFIG_IDF_TARGET_ESP32C6
            auto* lpVanAdapter = new LpCoreVanAdapter(
                static_cast<gpio_num_t>(VAN_RX_PIN),
                static_cast<gpio_num_t>(VAN_TX_PIN),
                VanBusSpeed::Kts125);
            sourceVanMessageSender = lpVanAdapter;
            sourceTransportLayer = new VANTransportLayer(lpVanAdapter, lpVanAdapter, lpVanAdapter);
        #endif

        if (carState->EMULATE_DISPLAY_ON_SOURCE)
        {
            uint16_t ackIdentifiers[] = { 0x8C4, 0x9C4, 0x744 };
            sourceVanMessageSender->SetAckIdentifiers(ackIdentifiers, sizeof(ackIdentifiers) / sizeof(ackIdentifiers[0]));
        }

        //sourceTransportLayer = new VANTransportLayerOnSerial();
        sourceProtocolHandler = new AEE2001ComfortBus(
            carState,
            sourceTransportLayer,
            new MessageScheduler());
    }

    if (carState->SOURCE_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2004))
    {
        printf("Source AEE2004\n");

        crcStoreItems = {
            {0x036},
        };
        automaticallyStoreNewIds = true;

        #if BOARD_SECOND_CAN_TYPE == 1
            sourceCanMessageSender = new CanMessageSenderEsp32Idf(CAN2_RX_PIN, CAN2_TX_PIN, 1);
        #endif
        #if BOARD_SECOND_CAN_TYPE == 2
            sourceCanMessageSender = new CanMessageSenderMcp2515Idf(BOARD_MISO_PIN, BOARD_MOSI_PIN, BOARD_SCK_PIN, BOARD_CS_PIN, BOARD_SPI_INSTANCE);
        #endif

        sourceCanOutput = new MutableTransportLayer(new CANTransportLayer(sourceCanMessageSender));
        sourceTransportLayer = sourceCanOutput;
        //sourceTransportLayer = new CANTransportLayerOnSerial();
        sourceProtocolHandler = new AEE2004ComfortBus(
            carState,
            sourceTransportLayer,
            new MessageScheduler(),
            configFile
        );
    }

    if (carState->DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2004))
    {
        printf("Destination AEE2004\n");
        destinationCanMessageSender = new CanMessageSenderEsp32Idf(CAN1_RX_PIN, CAN1_TX_PIN, 0);
        destinationCanOutput = new MutableTransportLayer(new CANTransportLayer(destinationCanMessageSender));
        destinationTransportLayer = destinationCanOutput;

        destinationProtocolHandler = new AEE2004ComfortBus(
            carState,
            destinationTransportLayer,
            new MessageScheduler(),
            configFile
        );
    }

    if (carState->DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2010))
    {
        printf("Destination AEE2010\n");
        destinationCanMessageSender = new CanMessageSenderEsp32Idf(CAN1_RX_PIN, CAN1_TX_PIN, 0);
        destinationCanOutput = new MutableTransportLayer(new CANTransportLayer(destinationCanMessageSender));
        destinationTransportLayer = destinationCanOutput;

        destinationProtocolHandler = new AEE2010ComfortBus(
            carState,
            destinationTransportLayer,
            new MessageScheduler(),
            timeProvider,
            configFile
        );
    }

    if (sourceProtocolHandler == nullptr || destinationProtocolHandler == nullptr)
    {
        printf("Error: sourceProtocolHandler or destinationProtocolHandler is null\n");
        return;
    }

    sourceTransportLayer->SetLoggerFunction(1, LogSourceTransportMessage);
    destinationTransportLayer->SetLoggerFunction(2, LogDestinationTransportMessage);
    lawicelWebSocket->SetTransport(LawicelWebSocketEndpoint::SourceNetwork, sourceTransportLayer, sourceCanOutput);
    lawicelWebSocket->SetTransport(LawicelWebSocketEndpoint::DestinationNetwork, destinationTransportLayer, destinationCanOutput);

    psaDiagLib = new PsaDiagLib(destinationTransportLayer, webSocketSerial, isoTpDelayProvider);
    webServer->SetPsaDiagLib(psaDiagLib);

    udsChannel = new UdsChannel(destinationTransportLayer, isoTpDelayProvider);
    nacUrlJob = new NacUrlJob(*udsChannel, udsJobLock);
    headUnitVinJob = new HeadUnitVinJob(*udsChannel, udsJobLock, carState, HandleHeadUnitVinFeedback);
    psaDiagLib->SetBusBusyCheck(IsUdsJobRunning, nullptr);
    webServer->SetNacUrlJob(nacUrlJob);

    crcStore = new CrcStore(crcStoreItems, automaticallyStoreNewIds);

    BridgeRuntime::Hooks runtimeHooks{};
    runtimeHooks.periodic = RuntimePeriodicHook;
    runtimeHooks.diagnostic = RuntimeDiagnosticHook;
    runtimeHooks.sourceMessage = RuntimeSourceMessageHook;
    runtimeHooks.destinationClaim = RuntimeDestinationClaimHook;
    bridgeRuntime = new BridgeRuntime(
        carState,
        &applicationClock,
        sourceProtocolHandler,
        destinationProtocolHandler,
        nullptr,
        runtimeHooks);
    if (!bridgeRuntime->Initialize())
    {
        printf("Error: failed to initialize bridge runtime\n");
        return;
    }

    printf("Starting tasks\n");

    //ble.initBle("BLE_NAME");
    //ble.startAdv();
    //ble.setReaderHandler(&bleEvent);

    cpu_config_t ReadSourceTaskConfig        = { .cpu_core = 0, .priority = 5, .stack_size = 20000 };
    cpu_config_t ReadDestinationTaskConfig   = { .cpu_core = 0, .priority = 1, .stack_size = 20000 };
    cpu_config_t SendToSourceTaskConfig      = { .cpu_core = 0, .priority = 2, .stack_size = 20000 };
    cpu_config_t SendToDestinationTaskConfig = { .cpu_core = 0, .priority = 4, .stack_size = 20000 };

    xTaskCreatePinnedToCore(
        ReadSourceFunction,             // Function to implement the task
        "ReadSource",                   // Name of the task
        ReadSourceTaskConfig.stack_size,// Stack size in words
        NULL,                           // Task input parameter
        ReadSourceTaskConfig.priority,  // Priority of the task (higher the number, higher the priority)
        &ReadSourceTask,                // Task handle.
        ReadSourceTaskConfig.cpu_core); // Core where the task should run

    xTaskCreatePinnedToCore(
        ReadDestinationFunction,             // Function to implement the task
        "ReadDestination",                   // Name of the task
        ReadDestinationTaskConfig.stack_size,// Stack size in words
        NULL,                                // Task input parameter
        ReadDestinationTaskConfig.priority,  // Priority of the task (higher the number, higher the priority)
        &ReadDestinationTask,                // Task handle.
        ReadDestinationTaskConfig.cpu_core); // Core where the task should run

    xTaskCreatePinnedToCore(
        SendToSourceFunction,             // Function to implement the task
        "SendToSource",                   // Name of the task
        SendToSourceTaskConfig.stack_size,// Stack size in words
        NULL,                             // Task input parameter
        SendToSourceTaskConfig.priority,  // Priority of the task (higher the number, higher the priority)
        &SendToSourceTask,                // Task handle.
        SendToSourceTaskConfig.cpu_core); // Core where the task should run

      xTaskCreatePinnedToCore(
        SendToDestinationFunction,             // Function to implement the task
        "SendToDestination",                   // Name of the task
        SendToDestinationTaskConfig.stack_size,// Stack size in words
        NULL,                                  // Task input parameter
        SendToDestinationTaskConfig.priority,  // Priority of the task (higher the number, higher the priority)
        &SendToDestinationTask,                // Task handle.
        SendToDestinationTaskConfig.cpu_core); // Core where the task should run
}
