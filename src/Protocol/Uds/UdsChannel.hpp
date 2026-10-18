#pragma once

#include "Protocol/IsoTpFrame.hpp"
#include "Protocol/Uds/IUdsChannel.hpp"

// IUdsChannel on ISO-TP over a CAN transport. Frames of the selected rx id are
// passed in with Receive; Poll must run from the same task.
class UdsChannel : public IsoTpFrame, public IUdsChannel
{
  public:
    static constexpr uint32_t RESPONSE_PENDING_TIMEOUT_MS = 5000;
    static constexpr uint32_t TESTER_PRESENT_INTERVAL_MS = 2000;

    UdsChannel(ITransportLayer* transport, IDelayProvider& delayProvider)
        : IsoTpFrame(transport, 0, 0, TESTER_PRESENT_INTERVAL_MS, delayProvider) {}

    void Select(uint16_t txId, uint16_t rxId) override;
    bool Request(const uint8_t* data, size_t length, uint32_t timeoutMs, uint64_t now) override;
    Status Poll(uint64_t now) override;
    const uint8_t* ReplyData() const override { return _reply; }
    size_t ReplyLength() const override { return _replyLength; }
    void SetSessionOpen(bool open, uint64_t now) override;

    // Returns true when the frame belongs to the selected rx id.
    bool Receive(uint64_t now, const BusMessage& message);
    uint16_t RxId() const { return static_cast<uint16_t>(_rxMsg.rx_id); }

  private:
    using IsoTpFrame::Receive;

    Status _status = Status::Idle;
    uint8_t _service = 0;
    uint64_t _deadline = 0;
    bool _sessionOpen = false;
    uint64_t _lastActivity = 0;
    uint64_t _receiveTime = 0;
    uint8_t _reply[MAX_MSGBUF] = {};
    size_t _replyLength = 0;

    void ReceiveFinished(unsigned long currentTime) override;
};
