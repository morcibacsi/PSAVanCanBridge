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
}
