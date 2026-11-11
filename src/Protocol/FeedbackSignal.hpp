#pragma once

enum class FeedbackSignal {
    None,
    GetTripComputerData,
    QueryParkingRadarData,
    QueryAirConData,
    IgnitionChanged,
    DisplayMessage,
    ServiceReminderReset,
    EmergencyBrakeActivated,
    ResetTripComputer,
    ClockSetByUser,
    CarSettingsChanged,
    VinReadComplete,
    TripComputerDataReceived
};

using FeedbackSignalCallback = void (*)(FeedbackSignal signal);
