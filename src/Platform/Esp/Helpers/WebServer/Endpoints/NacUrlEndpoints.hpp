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

    const char* CommandStart(const cJSON* data, cJSON* reply);
    const char* CommandStatus(const cJSON* data, cJSON* reply);
};
