#pragma once

#include <atomic>

// One diagnostic job (NAC URL, head unit VIN read) owns the UDS channel at a
// time. While it is held, the job receives the channel's frames and
// PsaDiagLib stays quiet.
class UdsJobLock
{
  public:
    bool TryAcquire()
    {
        bool expected = false;
        return _busy.compare_exchange_strong(expected, true);
    }
    void Release() { _busy.store(false); }
    bool IsBusy() const { return _busy.load(); }

  private:
    std::atomic_bool _busy{false};
};
