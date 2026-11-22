#pragma once

#include "cJSON.h"
#include "../CarState.hpp"

// JSON view of the live CarState used by the car state page
// (GET/POST /api/carstate). Both directions use the same field table.
namespace CarStateJson
{
    // The caller owns the result.
    cJSON* Create(const CarState& carState);

    // Writes every writable field; a field missing from the JSON is set to 0.
    void Apply(CarState& carState, cJSON* json);

    // Emulated steering wheel (0A2), FMUX front panel (122) or trip button (221) press, or knob step
    // (POST /api/remotebutton). Returns nullptr when accepted, otherwise the reason.
    //   {"target":"steeringWheel","button":"menu"}  {"target":"steeringWheel","scroll":"nav","step":1}
    //   {"target":"trip"}  {"target":"frontPanel","key":12}  {"target":"frontPanel","key":"bp"}  {"target":"frontPanel","knob":1,"step":-1}
    const char* RequestRemoteButton(CarState& carState, const cJSON* json);
}
