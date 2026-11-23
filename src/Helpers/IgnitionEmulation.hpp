#pragma once

#include "CarState.hpp"

// USE_IGNITION_SIGNAL_FROM_SOURCE_BUS off (bench testing without a car): the bridge emulates a
// car with the key turned to contact. This is the one place the setting acts: it puts the
// emulated key into the car state, and the generators send the car state as it is (0x0F6 key
// position, 0x036 ignition mode, 0x128 cmb_active, 0x168 authorize_vth), so carstate.json,
// everything that reads Ignition or KeyPosition and the head unit all see the same car.
// BridgeRuntime applies it after every source message and before every send to the
// destination, so it holds whether the source bus talks or not.
inline void ApplyIgnitionEmulation(CarState* carState)
{
    if (carState == nullptr || carState->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS)
    {
        return;
    }
    carState->KeyPosition = 1;  // contact (KEY_POSITION_2004_CONTACT, KEY_POSITION_2010_CONTACT)
    carState->Ignition = 1;
    carState->IgnitionMode = 1;
    carState->CarSignalLights.data.cmb_active = 1;
    carState->CarIndicatorLights.data.authorize_vth = 1;
}
