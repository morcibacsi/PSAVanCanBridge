#include <algorithm>
#include <cstring>

#include "Protocol/VANTransportLayer.hpp"

// Temporary HP-side completion tracing for the trip-computer request.
// Override with -DVAN_LP_TRACE_QUERY_ID=0 to disable, or another VAN ID.
#ifndef VAN_LP_TRACE_QUERY_ID
//#define VAN_LP_TRACE_QUERY_ID 0x564
#define VAN_LP_TRACE_QUERY_ID 0
#endif

// Temporary diagnostics for the two normal frames reported as SOF-only.
// Runs on HP after completion; no extra instructions in the LP transmit loop.
#ifndef VAN_LP_TRACE_NORMAL_TX
//#define VAN_LP_TRACE_NORMAL_TX 1
#define VAN_LP_TRACE_NORMAL_TX 0
#endif

static const char* VanQueryResultName(VanLpResult result)
{
    switch (result)
    {
        case VAN_LP_NORMAL_TX_COMPLETED: return "NORMAL_TX_COMPLETED";
        case VAN_LP_QUERY_NO_RESPONSE: return "NO_IMMEDIATE_RESPONSE";
        case VAN_LP_QUERY_RESPONSE_ACKED: return "RESPONSE_ACK_SENT";
        case VAN_LP_QUERY_RESPONSE_RECEIVED: return "RESPONSE_RECEIVED_ACK_DISABLED";
        case VAN_LP_ARBITRATION_LOST: return "ARBITRATION_LOST";
        case VAN_LP_ABORT: return "PROTOCOL_OR_TIMING_ABORT";
        default: return "UNEXPECTED_RESULT";
    }
}

static const char* VanAbortStageName(uint32_t detail)
{
    switch (static_cast<VanLpAbortStage>(detail >> 16))
    {
        case VAN_LP_ABORT_TX_LENGTH: return "TX_LENGTH";
        case VAN_LP_ABORT_TX_EDGE_DEADLINE: return "TX_EDGE_DEADLINE";
        case VAN_LP_ABORT_TX_SAMPLE_DEADLINE: return "TX_SAMPLE_DEADLINE";
        case VAN_LP_ABORT_TX_DOMINANT_NOT_SEEN: return "TX_DOMINANT_NOT_SEEN";
        case VAN_LP_ABORT_RTR_INVERSE_TIMING: return "RTR_INVERSE_TIMING";
        case VAN_LP_ABORT_RTR_INVERSE_INVALID: return "RTR_INVERSE_INVALID";
        case VAN_LP_ABORT_RX_SAMPLE_DEADLINE: return "RX_SAMPLE_DEADLINE";
        case VAN_LP_ABORT_RX_INVERSE_TIMING: return "RX_INVERSE_TIMING";
        case VAN_LP_ABORT_RX_EOD_INVALID: return "RX_EOD_INVALID";
        case VAN_LP_ABORT_RX_SCAN_LIMIT: return "RX_SCAN_LIMIT";
        case VAN_LP_ABORT_ACK_FIRST_DEADLINE: return "ACK_FIRST_DEADLINE";
        case VAN_LP_ABORT_ACK_FIRST_DOMINANT: return "ACK_FIRST_DOMINANT";
        case VAN_LP_ABORT_ACK_DRIVE_DEADLINE: return "ACK_DRIVE_DEADLINE";
        case VAN_LP_ABORT_ACK_RELEASE_DEADLINE: return "ACK_RELEASE_DEADLINE";
        case VAN_LP_ABORT_TX_END_DEADLINE: return "TX_END_DEADLINE";
        default: return "UNSPECIFIED";
    }
}
VANTransportLayer::VANTransportLayer(IVanMessageSender* vanMessageSender,
                                     IVanMessageReceiver* vanMessageReceiver,
                                     ILpCoreVanDiagnostics* lpCoreDiagnostics)
    : _lpCoreDiagnostics(lpCoreDiagnostics)
{
    _vanMessageSender = vanMessageSender;
    _vanRx = vanMessageReceiver;
    _crcCalculator = new VanCrcCalculator();

    _vanMessageSender->Start();

    _txQueue = xQueueCreate(TX_QUEUE_LENGTH, TX_QUEUE_ITEM_SIZE);
    xTaskCreate([](void* arg) {
        static_cast<VANTransportLayer*>(arg)->TxTask();
    }, "VAN-TxTask", 4096, this, 10, &_txTaskHandle);
}

uint8_t VANTransportLayer::SendMessage(const BusMessage& message, bool highPriority)
{
    BaseType_t queued;
    if (highPriority)
    {
        // Send to the front of the queue
        queued = xQueueSendToFront(_txQueue, &message, 0);
    }
    else
    {
        // Send to the back of the queue
        queued = xQueueSendToBack(_txQueue, &message, 0);
    }

    if (queued == pdTRUE && _loggerFunction)
    {
        _loggerFunction(_network, 2, message);
    }

    return 1;
}

bool VANTransportLayer::ReceiveMessage(BusMessage& message)
{
    uint8_t vanMessageLength;
    uint8_t vanMessage[VAN_RX_MAX_MESSAGE_BYTES];

    _vanRx->ReceiveData(&vanMessageLength, vanMessage);

    if (vanMessageLength == 0)
    {
        return false;
    }

    if (vanMessageLength < 5 || vanMessageLength > VAN_RX_MAX_MESSAGE_BYTES)
    {
        return false;
    }

    if (!_crcCalculator->IsCrcOk(vanMessage, vanMessageLength))
    {
        return false;
    }

    message.id = (vanMessage[1] << 8 | vanMessage[2]) >> 4;
    message.command = vanMessage[2] & 0x0F;

    std::memcpy(message.data, vanMessage + 3, vanMessageLength - 5);
    message.dataLength = vanMessageLength - 5; // -5 to remove SOF, IDEN, COM, CRC from the data
    message.crc = vanMessage[vanMessageLength - 2] << 8 | vanMessage[vanMessageLength - 1] << 0; // last two bytes of the data

    if (_loggerFunction)
    {
        _loggerFunction(_network, 1, message);
    }

    return true;
}

bool VANTransportLayer::IsBusAvailable()
{
    bool result = _vanMessageSender->IsTxPossible();

    if (!result)
    {
        printf("VAN TX is not possible\n");
    }

    return result;
}

void VANTransportLayer::TxTask()
{
    BusMessage message;
    bool queryResultPending = false;
    bool normalResultPending = false;
    uint16_t normalResultId = 0;
    // C6 supplies LpCoreVanAdapter; other targets supply the null object.
    // This TX task owns submission: read the completed result before it can
    // submit another frame and allow LP to overwrite VAN_TX_RESULT.
    auto reportCompletedTx = [&]()
    {
        if (normalResultPending && _vanMessageSender->IsTxPossible())
        {
            const VanLpResult result = _lpCoreDiagnostics->GetLastTxResult();
            normalResultPending = false;
            if (result == VAN_LP_ABORT)
            {
                const uint32_t detail = _lpCoreDiagnostics->GetLastTxAbortDetail();
                printf("VAN normal %03X completed: result=%u (%s) stage=%s raw_ts=%u\n",
                       static_cast<unsigned>(normalResultId), static_cast<unsigned>(result),
                       VanQueryResultName(result), VanAbortStageName(detail),
                       static_cast<unsigned>(detail & 0xffffu));
            }
            else if (result == VAN_LP_ARBITRATION_LOST)
            {
                VanLpArbitrationTrace trace;
                if (_lpCoreDiagnostics->GetLastTxArbitrationTrace(trace))
                    printf("VAN normal %03X completed: result=%u (%s) raw_ts=%u sample_offset=%u tx_before=%u tx_read_offset=%u release_offset=%u rx_after=%u read_offset=%u tx_latch=%u rx_recessive_offset=%u\n",
                           static_cast<unsigned>(normalResultId), static_cast<unsigned>(result), VanQueryResultName(result),
                           static_cast<unsigned>(trace.rawTs), static_cast<unsigned>(trace.sampleOffset),
                           static_cast<unsigned>(trace.outputBeforeRelease), static_cast<unsigned>(trace.outputReadOffset),
                           static_cast<unsigned>(trace.releaseOffset),
                           static_cast<unsigned>(trace.rxAfterRelease), static_cast<unsigned>(trace.readOffset),
                           static_cast<unsigned>(trace.outputAfterRelease), static_cast<unsigned>(trace.rxRecessiveOffset));
            }
            else
            {
                VanLpGpioState gpio;
                _lpCoreDiagnostics->GetGpioState(gpio);
                printf("VAN normal %03X completed: result=%u (%s) gpio_oe=%08X gpio_out=%08X gpio_in=%08X gpio_mux=%08X tx_cfg=%08X rx_cfg=%08X\n",
                       static_cast<unsigned>(normalResultId), static_cast<unsigned>(result), VanQueryResultName(result),
                       static_cast<unsigned>(gpio.outputEnable), static_cast<unsigned>(gpio.outputData),
                       static_cast<unsigned>(gpio.inputData), static_cast<unsigned>(gpio.gpioMux),
                       static_cast<unsigned>(gpio.txConfig), static_cast<unsigned>(gpio.rxConfig));
            }
        }
        if (queryResultPending && _vanMessageSender->IsTxPossible())
        {
            const VanLpResult result = _lpCoreDiagnostics->GetLastTxResult();
            queryResultPending = false;
            if (result == VAN_LP_ABORT)
            {
                const uint32_t detail = _lpCoreDiagnostics->GetLastTxAbortDetail();
                printf("VAN query %03X completed: result=%u (%s) stage=%s raw_ts=%u\n",
                       static_cast<unsigned>(VAN_LP_TRACE_QUERY_ID), static_cast<unsigned>(result),
                       VanQueryResultName(result), VanAbortStageName(detail),
                       static_cast<unsigned>(detail & 0xffffu));
            }
            else if (result == VAN_LP_QUERY_RESPONSE_ACKED || result == VAN_LP_QUERY_RESPONSE_RECEIVED)
            {
                const uint32_t eodTs = _lpCoreDiagnostics->GetLastTxEodTs();
                printf("VAN query %03X completed: result=%u (%s) eod_ts=%u\n",
                       static_cast<unsigned>(VAN_LP_TRACE_QUERY_ID), static_cast<unsigned>(result),
                       VanQueryResultName(result), static_cast<unsigned>(eodTs));
            }
            else
            {
                printf("VAN query %03X completed: result=%u (%s)\n",
                       static_cast<unsigned>(VAN_LP_TRACE_QUERY_ID),
                       static_cast<unsigned>(result), VanQueryResultName(result));
            }
            VanLpRxTrace trace;
            for (uint8_t i = 0; _lpCoreDiagnostics->GetLastTxRxTrace(i, trace); ++i)
                printf("VAN RX ts=%u pair=%u%u center=%u shift=%ld dlate=%ld ilate=%ld\n",
                       static_cast<unsigned>(trace.rawTs), static_cast<unsigned>((trace.pair >> 2) & 3),
                       static_cast<unsigned>(trace.pair & 3), static_cast<unsigned>(trace.centerOffset),
                       static_cast<long>(trace.correction), static_cast<long>(trace.fourthLate),
                       static_cast<long>(trace.inverseLate));
        }
    };

    while (true)
    {
        TickType_t queueWait = portMAX_DELAY;
        reportCompletedTx();
        // A traced TX can complete while the queue is empty. Yield for one tick
        // rather than waiting forever for a subsequent queued message.
        if (queryResultPending || normalResultPending)
        {
            queueWait = 1;
        }
        if (xQueueReceive(_txQueue, &message, queueWait) == pdTRUE)
        {
            if (!IsBusAvailable()) {
                // A 2 ms delay rounds to zero at 100 Hz. Block for at least
                // one tick so this priority-10 task lets HTTP and bridge tasks run.
                vTaskDelay(std::max<TickType_t>(1, pdMS_TO_TICKS(2)));

                message.retryCount++;

                if (message.retryCount <= MAX_RETRY_COUNT) {
                    xQueueSendToFront(_txQueue, &message, 0);
                } else {
                    printf("Message %03X dropped after %u retries\n", (unsigned int) message.id, message.retryCount);
                }

                continue;
            }

            // Completion may also occur during xQueueReceive/IsBusAvailable.
            reportCompletedTx();
            switch (message.type)
            {
                case MessageType::Query:
                    //printf("Send query message: %03X\n", (unsigned int) message.id);
                    _vanMessageSender->SendReplyRequestFrame(message.id);
                    queryResultPending = VAN_LP_TRACE_QUERY_ID != 0
                                         && message.id == VAN_LP_TRACE_QUERY_ID;
                    break;
                case MessageType::Normal:
                    //printf("Send normal message: %03X\n", (unsigned int) message.id);
                    // Availability was checked immediately before submission.
                    // Track the result before this task can submit another
                    // frame and overwrite the completion slot.
                    _vanMessageSender->SendNormalFrame(message.id, message.data, message.dataLength, message.ack);
                    normalResultPending = VAN_LP_TRACE_NORMAL_TX
                        && (message.id == 0x5e4 || message.id == 0x8a4);
                    normalResultId = message.id;
                    break;
                case MessageType::Response:
                    //printf("Send response message: %03X\n", (unsigned int) message.id);
                    _vanMessageSender->SetRequestedReplyFrame(message.slot, message.id, message.data, message.dataLength, message.isActive);
                    break;
                case MessageType::AckOnly:
                    _vanMessageSender->SetAckIdentifier(message.slot, message.id, message.isActive);
                    break;
                default:
                    break;
            }
        }
    }
}
