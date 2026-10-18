#include <cassert>

#include "Helpers/RadioRemoteVolumeControl.hpp"

namespace
{
CarRadioRemoteStruct Remote(uint8_t scrollPosition)
{
    CarRadioRemoteStruct remote{};
    remote.data.scroll_position = scrollPosition;
    return remote;
}
}

int main()
{
    {
        RadioRemoteVolumeControl control;
        auto input = Remote(254);
        auto result = control.Process(input, 0);
        assert(result.remote.data.scroll_position == 254);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::None);

        input.data.volume_plus = 1;
        result = control.Process(input, 100);
        assert(result.remote.data.volume_plus == 1);

        input.data.volume_plus = 0;
        control.Process(input, 110);

        input.data.scroll_position = 255;
        result = control.Process(input, 200);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);
        assert(result.remote.data.scroll_position == 254);

        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_positive = 1;
        result = control.Process(input, 300);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);
        assert(result.remote.data.scroll_position == 254);
        assert(result.remote.data.owerflow_scan_positive == 0);

        input.data.scroll_position = 0x7F;
        result = control.Process(input, 400);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumeMinus);
        assert(result.remote.data.scroll_position == 254);
        assert(result.remote.data.owerflow_scan_negative == 0);

        input.data.scroll_position = 0x80;
        result = control.Process(input, 500);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);
        assert(result.remote.data.scroll_position == 254);

        input.data.scroll_position = 0x81;
        result = control.Process(input, 3501);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::None);
        assert(result.remote.data.scroll_position == 255);

        input.data.scroll_position = 0x82;
        result = control.Process(input, 3600);
        assert(result.remote.data.scroll_position == 0x80);
        assert(result.remote.data.owerflow_scan_positive == 1);
    }

    {
        RadioRemoteVolumeControl control;
        auto input = Remote(10);
        control.Process(input, 0);

        input.data.volume_plus = 1;
        control.Process(input, 10);
        input.data.volume_plus = 0;
        control.Process(input, 20);

        input.data.scroll_position = 11;
        auto result = control.Process(input, 2900);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);

        input.data.scroll_position = 12;
        result = control.Process(input, 3500);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);

        input.data.scroll_position = 13;
        result = control.Process(input, 6501);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::None);
        assert(result.remote.data.scroll_position == 11);
    }

    {
        RadioRemoteVolumeControl control;
        auto input = Remote(0);
        control.Process(input, 0);

        input.data.volume_minus = 1;
        control.Process(input, 10);
        input.data.volume_minus = 0;
        control.Process(input, 20);

        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_negative = 1;
        const auto result = control.Process(input, 30);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumeMinus);
        assert(result.remote.data.scroll_position == 0);
        assert(result.remote.data.owerflow_scan_negative == 0);
    }

    {
        RadioRemoteVolumeControl positiveOverflowControl;
        auto input = Remote(0xFF);
        positiveOverflowControl.Process(input, 0);
        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_positive = 1;
        auto result = positiveOverflowControl.Process(input, 1);
        assert(result.remote.data.scroll_position == 0x80);
        assert(result.remote.data.owerflow_scan_positive == 1);
        input.data.scroll_position = 0xFF;
        positiveOverflowControl.Process(input, 2);
        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_positive = 0;
        result = positiveOverflowControl.Process(input, 3);
        assert(result.remote.data.scroll_position == 0x80);
        assert(result.remote.data.owerflow_scan_positive == 0);

        RadioRemoteVolumeControl negativeOverflowControl;
        input = Remote(0x00);
        negativeOverflowControl.Process(input, 0);
        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_negative = 1;
        result = negativeOverflowControl.Process(input, 1);
        assert(result.remote.data.scroll_position == 0x80);
        assert(result.remote.data.owerflow_scan_negative == 1);
        input.data.scroll_position = 0x00;
        negativeOverflowControl.Process(input, 2);
        input.data.scroll_position = 0x80;
        input.data.owerflow_scan_negative = 0;
        result = negativeOverflowControl.Process(input, 3);
        assert(result.remote.data.scroll_position == 0x80);
        assert(result.remote.data.owerflow_scan_negative == 0);
    }

    {
        RadioRemoteVolumeControl multiStepControl;
        auto input = Remote(10);
        multiStepControl.Process(input, 0);

        input.data.scroll_position = 13;
        auto result = multiStepControl.Process(input, 1);
        assert(result.remote.data.scroll_position == 13);

        input.data.volume_plus = 1;
        multiStepControl.Process(input, 2);
        input.data.volume_plus = 0;
        multiStepControl.Process(input, 3);

        input.data.scroll_position = 16;
        result = multiStepControl.Process(input, 4);
        assert(result.pulse == RadioRemoteVolumeControl::Pulse::VolumePlus);
        assert(result.remote.data.scroll_position == 13);
    }

    return 0;
}
