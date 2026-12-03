#pragma once

#include <cstdint>
#include <cstring>
#include <cstdio>

#include "../../../../Helpers/CarState.hpp"
#include "../../../../Helpers/TripResetRequest.hpp"
#include "../../../FeedbackSignal.hpp"

class TripComputerResetHelper
{
    CarState* _carState;
    FeedbackSignalCallback _feedbackSignalCallback;
    uint64_t _tripButtonPressedSince = 0;
    uint8_t _prevTripButtonState = 0;
    // RightStickButtonPushed only changes when a 564 reply arrives. If the BSI
    // misses the queries that would report the release, the last "pressed"
    // state goes stale and a short press would look like a 3 s hold. While the
    // button reads as pressed, keep re-querying 564 and reset only on a hold
    // confirmed by a recent reply.
    static constexpr uint64_t PressedRequeryMs = 250;
    static constexpr uint64_t MaxTripDataAgeMs = 750;
    uint64_t _lastTripDataTime = 0;
    uint64_t _lastRequeryTime = 0;

    public:

        TripComputerResetHelper(CarState* carState)
        {
            _carState = carState;
            _feedbackSignalCallback = nullptr;
        }

        void SetFeedbackSignalCallback(FeedbackSignalCallback feedbackSignalCallback) { _feedbackSignalCallback = feedbackSignalCallback; }

        // Called for every complete 564 reply (the only source of the button state).
        void OnTripComputerData() { _lastTripDataTime = _carState->CurrenTime; }

        void Process()
        {
            if (_carState->RightStickButtonPushed)
            {
                if (_prevTripButtonState == 0)
                {
                    _prevTripButtonState = 1;
                    _tripButtonPressedSince = _carState->CurrenTime;
                    _lastRequeryTime = _carState->CurrenTime;
                }

                if (_feedbackSignalCallback && _carState->CurrenTime >= _lastRequeryTime + PressedRequeryMs)
                {
                    _lastRequeryTime = _carState->CurrenTime;
                    _feedbackSignalCallback(FeedbackSignal::GetTripComputerData);
                }

                // CurrenTime is written by several tasks; a reply stamped slightly
                // ahead of this task's time is fresh, not an unsigned underflow.
                const uint64_t now = _carState->CurrenTime;
                const bool stateIsFresh = _lastTripDataTime >= now || now - _lastTripDataTime <= MaxTripDataAgeMs;
                if (_tripButtonPressedSince != 0 && stateIsFresh && _carState->CurrenTime - _tripButtonPressedSince > 3000)
                {
                    //printf("Trip button pressed for more than 3 seconds, resetting trip data\n");
                    _tripButtonPressedSince = 0;
                    switch (_carState->CurrentEmfMode)
                    {
                        case 2:
                            _carState->ResetTotals = 1;
                            break;
                        case 4:
                            _carState->ResetCumulative = 1;
                            break;
                        case 7:
                            _carState->ResetTotals = 1;
                            _carState->ResetCumulative = 1;
                            break;

                        default:
                            break;
                    }
                }
            }
            else
            {
                //
                /*
                if (_prevTripButtonState == 1)
                {
                    printf("Trip button released, resetting trip button state\n");
                }
                //*/
                _prevTripButtonState = 0;
                _tripButtonPressedSince = 0;
                _carState->ResetTotals = 0;
                _carState->ResetCumulative = 0;
            }

            // also for a request of the head unit
            if (TripResetRequest::Trip1(_carState) || TripResetRequest::Trip2(_carState))
            {
                if (_feedbackSignalCallback)
                {
                    _feedbackSignalCallback(FeedbackSignal::ResetTripComputer);
                }
            }
        }
};
