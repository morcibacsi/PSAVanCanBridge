#pragma once

#include "Platform/Esp/Helpers/WebServer/ApiCommandGroup.hpp"
#include "Helpers/CarState.hpp"
#include "Helpers/NacUrl/NacUrlJob.hpp"

// NAC URL_PSA telecoding and NAC restart for the app (WebSocket API only).
// POST nacUrl starts a job; GET nacUrl reports its progress and result.
class NacUrlEndpoints : public ApiCommandGroup
{
  public:
    explicit NacUrlEndpoints(CarState* carState) : _carState(carState) {}

    void SetNacUrlJob(NacUrlJob* job) { _job = job; }

    const ApiCommand* GetCommands(size_t& count) const override;

  private:
    CarState* _carState = nullptr;
    NacUrlJob* _job = nullptr;
    // "With loader" wizard hint, remembered in RAM so the NAC can resume the setup after the
    // step-1 restart (the bridge keeps running, so this survives a NAC restart but not a bridge
    // reboot). Set by step 1 (Connect), cleared on activation, restore, a plain direct write or
    // an explicit clear. Reported by GET nacUrl as result-independent status.
    bool _wizardPending = false;
    uint8_t _wizardIp[4] = {};

    const char* CommandStart(const cJSON* data, cJSON* reply);
    const char* CommandStatus(const cJSON* data, cJSON* reply);
};
