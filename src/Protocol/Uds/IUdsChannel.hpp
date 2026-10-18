#pragma once

#include <cstddef>
#include <cstdint>

// One UDS request/reply exchange at a time with one ECU. Non-blocking: the
// owner calls Poll from its loop until the request completes.
class IUdsChannel
{
  public:
    enum class Status : uint8_t
    {
        Idle,       // No request was sent since the last completed one.
        Waiting,    // The request is in flight.
        Reply,      // A positive or negative (7F, other than 78) reply arrived.
        Timeout,    // No final reply within the timeout.
        SendFailed  // The request could not be queued.
    };

    virtual ~IUdsChannel() = default;

    // Sets the request (tx) and reply (rx) identifiers; drops a pending request.
    virtual void Select(uint16_t txId, uint16_t rxId) = 0;

    // Sends a request. A 7F <svc> 78 (response pending) reply extends the timeout.
    virtual bool Request(const uint8_t* data, size_t length, uint32_t timeoutMs, uint64_t now) = 0;

    // Advances timers and transmission. Returns the state of the last request;
    // Reply, Timeout and SendFailed are returned once, then the channel is Idle.
    virtual Status Poll(uint64_t now) = 0;

    // The final reply of the last request (valid after Poll returned Reply).
    virtual const uint8_t* ReplyData() const = 0;
    virtual size_t ReplyLength() const = 0;

    // While open, tester present (3E 00) is sent between requests.
    virtual void SetSessionOpen(bool open, uint64_t now) = 0;
};
