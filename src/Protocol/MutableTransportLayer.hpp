#pragma once

#include <atomic>
#include <string>

#include "ITransportLayer.hpp"
#include "BusMessage.hpp"

// Wraps a bus transport so the bridge's own sending can be paused while
// another sender drives the bus (Lawicel with mute=1, see docs/LAWICEL-SLCAN.md).
// While muted, SendMessage drops the frame and reports success, so schedulers
// and retry loops carry on as if it was sent; SendUnmuted always sends.
// Receiving and logging are untouched.
class MutableTransportLayer : public ITransportLayer {
private:
    ITransportLayer* _inner;
    std::atomic_bool _muted{false};

public:
    explicit MutableTransportLayer(ITransportLayer* inner) : _inner(inner) {}

    void SetMuted(bool muted) { _muted = muted; }
    bool IsMuted() const { return _muted; }

    uint8_t SendUnmuted(const BusMessage& message, bool highPriority = false)
    {
        return _inner->SendMessage(message, highPriority);
    }

    std::string Name() override { return _inner->Name(); }

    uint8_t SendMessage(const BusMessage& message, bool highPriority = false) override
    {
        if (_muted)
        {
            return 1;
        }
        return _inner->SendMessage(message, highPriority);
    }

    bool ReceiveMessage(BusMessage& message) override { return _inner->ReceiveMessage(message); }

    bool IsBusAvailable() override { return _inner->IsBusAvailable(); }

    void SetLoggerFunction(const uint8_t network, void (*loggerFunction)(const uint8_t network, const uint8_t direction, const BusMessage& message)) override
    {
        _inner->SetLoggerFunction(network, loggerFunction);
    }
};
