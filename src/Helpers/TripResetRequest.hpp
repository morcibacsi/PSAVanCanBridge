#pragma once

#include <cstdint>

#include "CarState.hpp"

// The trip computer reset the bridge asks the car for, from either of two places: a long press
// of the stalk (ResetTotals / ResetCumulative, set by TripComputerResetHelper) or the head unit
// (AEE2010 0x1A9). Trip 1 is the "totals" reset, trip 2 the "cumulative" one.
namespace TripResetRequest
{
    // A head unit request lasts this long: enough for a single 0x1A9 frame, and it cannot stay
    // stuck when the head unit goes silent.
    inline constexpr uint64_t HeadUnitHoldMs = 500;

    inline bool FromHeadUnit(const CarState* carState, uint64_t requestTime)
    {
        // CurrenTime is written by several tasks, a request stamped slightly ahead is fresh
        return carState->EMULATE_DISPLAY_ON_SOURCE &&
               carState->Ignition &&
               requestTime != 0 &&
               (requestTime >= carState->CurrenTime || carState->CurrenTime - requestTime < HeadUnitHoldMs);
    }

    inline bool Trip1(const CarState* carState)
    {
        return carState->ResetTotals || FromHeadUnit(carState, carState->HeadUnitResetTrip1Time);
    }

    inline bool Trip2(const CarState* carState)
    {
        return carState->ResetCumulative || FromHeadUnit(carState, carState->HeadUnitResetTrip2Time);
    }
}
