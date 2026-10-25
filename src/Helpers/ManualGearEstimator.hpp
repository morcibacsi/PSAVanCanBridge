#pragma once

#include <cstdint>

#include "CarState.hpp"
#include "../Protocol/AEE2004/Structs/CAN_128_2004.h"
#include "../Protocol/AEE2010/Structs/CAN_128_2010.h"

// Works out the engaged gear of a manual gearbox from engine speed and vehicle speed.
// With the clutch released, km/h per 1000 rpm is fixed by the gear ratio, so it is compared
// with the taught MANUAL_GEAR_RATIOS values (x10, 0 = gear not used).
// A gear is shown after the ratio has been steady for a while (clutch slip, coasting with
// the clutch pressed and gear changes sweep through other values) and kept while it matches.
class ManualGearEstimator
{
    private:
        static constexpr uint16_t MinRpmRaw     = 700 * 8;  // 0.125 rpm/bit
        static constexpr uint16_t MinSpeedRaw   = 5 * 100;  // 0.01 km/h/bit
        static constexpr uint16_t InvalidRaw    = 0xFFFF;
        static constexpr uint8_t SteadyPercent  = 4;
        static constexpr uint16_t SteadyMs      = 800;
        static constexpr uint8_t MatchPercent   = 8;
        static constexpr uint16_t DropMs        = 300;

        uint16_t _anchor = 0;
        uint64_t _anchorTime = 0;
        int32_t _average = 0;
        uint8_t _gear = 0;
        bool _mismatch = false;
        uint64_t _mismatchTime = 0;

        static bool Differs(uint32_t value, uint32_t reference, uint32_t percent)
        {
            const uint32_t difference = value > reference ? value - reference : reference - value;
            return difference * 100 > reference * percent;
        }

        // Nearest taught gear within MatchPercent, 0 when none matches.
        static uint8_t Match(const CarState* carState, uint16_t ratio)
        {
            uint8_t gear = 0;
            uint32_t bestDifference = 0;
            for (uint8_t i = 0; i < CarState::MANUAL_GEAR_COUNT; i++)
            {
                const uint16_t taught = carState->MANUAL_GEAR_RATIOS[i];
                if (taught == 0 || Differs(ratio, taught, MatchPercent))
                {
                    continue;
                }
                const uint32_t difference = ratio > taught ? ratio - taught : taught - ratio;
                // Compare relative differences: difference / taught
                if (gear == 0 || difference * carState->MANUAL_GEAR_RATIOS[gear - 1] < bestDifference * taught)
                {
                    gear = i + 1;
                    bestDifference = difference;
                }
            }
            return gear;
        }

        static void Show(CarState* carState, uint8_t gearPosition)
        {
            // The ratio is measured anyway so gears can be taught before the display is enabled
            if (!carState->ENABLE_MANUAL_GEARBOX_DISPLAY)
            {
                return;
            }
            // Reported as an automatic gearbox in manual (sequential) mode, so the CMB shows M1, M2...
            carState->GearBoxSelection = CAN_DASH_GEAR_SELECTION_BVA;
            carState->GearBoxMode      = CAN_DASH_GEAR_MODE_SEQUENTIAL;
            carState->GearPositionCmb  = gearPosition;
        }

        void Reset()
        {
            _anchor = 0;
            _gear = 0;
            _mismatch = false;
        }

    public:
        // Gear position code for "nothing to display" on the destination CMB
        static uint8_t NoGear(const CarState* carState)
        {
            return carState->DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2010)
                ? CAN_2010_DASH_GEAR_NONE
                : CAN_DASH_GEAR_INVALID;
        }

        void Update(CarState* carState)
        {
            const uint64_t now = carState->CurrenTime;
            const uint16_t rpmRaw = carState->Rpm.asUint16;
            const uint16_t speedRaw = carState->Speed.asUint16;

            if (carState->IsReverseEngaged)
            {
                Reset();
                carState->ManualGearRatio = 0;
                Show(carState, CAN_DASH_GEAR_R);
                return;
            }

            if (rpmRaw == InvalidRaw || speedRaw == InvalidRaw || rpmRaw < MinRpmRaw || speedRaw < MinSpeedRaw)
            {
                Reset();
                carState->ManualGearRatio = 0;
                Show(carState, NoGear(carState));
                return;
            }

            // km/h per 1000 rpm x10 = (speedRaw / 100) / (rpmRaw / 8) * 1000 * 10
            const uint16_t ratio = static_cast<uint16_t>(static_cast<uint32_t>(speedRaw) * 800 / rpmRaw);

            if (_anchor == 0 || Differs(ratio, _anchor, SteadyPercent))
            {
                _anchor = ratio;
                _anchorTime = now;
                _average = ratio;
            }
            else
            {
                _average += (static_cast<int32_t>(ratio) - _average) / 4;
            }

            const bool steady = now - _anchorTime >= SteadyMs;
            carState->ManualGearRatio = steady ? static_cast<uint16_t>(_average) : 0;

            if (_gear != 0)
            {
                if (Match(carState, ratio) == _gear)
                {
                    _mismatch = false;
                }
                else if (!_mismatch)
                {
                    _mismatch = true;
                    _mismatchTime = now;
                }
                else if (now - _mismatchTime >= DropMs)
                {
                    _gear = 0;
                    _mismatch = false;
                }
            }

            if (_gear == 0 && steady)
            {
                _gear = Match(carState, static_cast<uint16_t>(_average));
            }

            // CMB codes count down from 1st gear (9) to 6th gear (4)
            Show(carState, _gear == 0 ? NoGear(carState) : static_cast<uint8_t>(CAN_DASH_GEAR_1 + 1 - _gear));
        }
};
