#include <cassert>
#include "Protocol/AEE2010/Handlers/BSI/MessageHandler_21F_2010.hpp"
#include "Protocol/AEE2004/Handlers/BSI/MessageHandler_21F_2004.hpp"

int main()
{
    using Action = MultimediaControl::Action;
    const Action actions[] = {Action::Previous, Action::Next, Action::VolumeDown,
        Action::VolumeUp, Action::Mute, Action::Source};
    const uint8_t masks[] = {0x40, 0x80, 0x04, 0x08, 0x0C, 0x00};
    for (int i = 0; i < 6; ++i)
    {
        CarState state;
        MessageHandler_21F_2010 handler;
        state.RadioRemote.data.scroll_position = 0x91;
        state.RadioRemote.data.owerflow_scan_positive = 1;
        // Source commands must also work with physical MODE remapping enabled.
        state.REPLACE_REMOTE_MODE_BTN_WITH_SRC = true;
        assert(state.MultimediaControlState.Request(actions[i]));
        assert(!state.MultimediaControlState.Request(Action::Next));
        assert(handler.Generate(&state).data[0] == 0x20);
        assert(state.MultimediaControlState.Update(1000));
        auto press = handler.Generate(&state);
        assert(press.id == 0x21F && press.dataLength == 3 && press.periodicityMs == 100);
        assert(press.data[0] == (0x20 | masks[i]));
        assert(press.data[1] == 0x91);
        assert(press.data[2] == (actions[i] == Action::Source ? 0x40 : 0));
        assert(state.RadioRemote.data.volume_plus == 0); // physical state is untouched
        assert(!state.MultimediaControlState.Update(1149));
        assert(state.MultimediaControlState.Update(1150));
        const auto release = handler.Generate(&state);
        assert(release.data[0] == 0x20 && release.data[1] == 0x91 && release.data[2] == 0);
        assert(!state.MultimediaControlState.Request(Action::Next));
        assert(!state.MultimediaControlState.Update(1299));
        assert(!state.MultimediaControlState.Request(Action::Next));
        assert(!state.MultimediaControlState.Update(1300));
        assert(state.MultimediaControlState.Request(Action::Next));
    }
    {
        CarState state;
        MessageHandler_21F_2010 handler;
        assert(state.MultimediaControlState.Request(Action::Mute));
        assert(state.MultimediaControlState.Update(100));
        state.RadioRemote.data.seek_up = 1;
        assert(handler.Generate(&state).data[0] == 0x80);
        state.RadioRemote.data.seek_up = 0;
        assert(handler.Generate(&state).data[0] == 0); // cancelled, never resumes
        assert(state.MultimediaControlState.Update(10000)); // cancellation sends release
        assert(handler.Generate(&state).data[0] == 0);
        assert(!state.MultimediaControlState.Request(Action::VolumeUp));
        state.MultimediaControlState.Update(10150);
        assert(state.MultimediaControlState.Request(Action::VolumeUp));
        assert(state.MultimediaControlState.Update(10151));
        assert(state.MultimediaControlState.Update(20000));
        assert(handler.Generate(&state).data[0] == 0);
    }
    {
        // AEE2004 uses the same bits; Source follows the configured MODE/SRC remapping.
        const uint8_t masks2004[] = {0x40, 0x80, 0x04, 0x08, 0x0C, 0x00};
        for (int remap = 0; remap < 2; ++remap)
        {
            for (int i = 0; i < 6; ++i)
            {
                CarState state;
                MessageHandler_21F handler;
                state.RadioRemote.data.scroll_position = 0x91;
                state.REPLACE_REMOTE_MODE_BTN_WITH_SRC = remap == 1;
                assert(state.MultimediaControlState.Request(actions[i]));
                assert(state.MultimediaControlState.Update(1000));
                const auto press = handler.Generate(&state);
                assert(press.id == 0x21F && press.dataLength == 3 && press.periodicityMs == 100);
                const bool source = actions[i] == Action::Source;
                assert(press.data[0] == (masks2004[i] | (source && remap ? 0x02 : 0)));
                assert(press.data[1] == 0x91);
                assert(press.data[2] == (source && !remap ? 0x40 : 0));
                assert(state.MultimediaControlState.Update(1150));
                const auto release = handler.Generate(&state);
                assert(release.data[0] == 0 && release.data[2] == 0);
            }
        }
    }
}
