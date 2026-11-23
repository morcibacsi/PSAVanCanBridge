// USE_IGNITION_SIGNAL_FROM_SOURCE_BUS off: the car state says "key in contact", the same as the
// AEE2010 frames the bridge sends (src/Helpers/IgnitionEmulation.hpp). Run with
// python test/ignition_emulation/run_tests.py.
#include <cstdio>

#include "Helpers/CarState.hpp"
#include "Helpers/IgnitionEmulation.hpp"
#include "Protocol/AEE2010/Handlers/BSI/MessageHandler_0F6_2010.hpp"

static int failures = 0;
static void Check(bool ok, const char* what)
{
    if (!ok)
    {
        std::printf("FAIL: %s\n", what);
        failures++;
    }
}

int main()
{
    {
        // off: the source bus's key (out) is replaced by the emulated one (contact)
        CarState* s = new CarState{};
        s->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = false;
        s->KeyPosition = 0;
        s->Ignition = 0;
        ApplyIgnitionEmulation(s);
        Check(s->KeyPosition == 1 && s->Ignition == 1 && s->IgnitionMode == 1, "off: key in contact, ignition on");
        Check(s->CarSignalLights.data.cmb_active == 1 && s->CarIndicatorLights.data.authorize_vth == 1,
              "off: cluster active, VTH authorised");

        // what the NAC gets says the same, and reads back the same
        MessageHandler_0F6_2010 handler;
        BusMessage m = handler.Generate(s);
        Check(((m.data[0] >> 3) & 0x03) == 1, "off: 0x0F6 sends contact");
        CarState* back = new CarState{};
        handler.Parse(back, m);
        Check(back->KeyPosition == s->KeyPosition && back->Ignition == s->Ignition,
              "off: the bridge's car state matches what the head unit decodes");
        delete back;
        delete s;
    }
    {
        // on (in a car): the source bus's key stays
        CarState* s = new CarState{};
        s->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS = true;
        s->KeyPosition = 0;
        s->Ignition = 0;
        s->IgnitionMode = 0xFF;
        ApplyIgnitionEmulation(s);
        Check(s->KeyPosition == 0 && s->Ignition == 0 && s->IgnitionMode == 0xFF, "on: the source bus's key is kept");
        delete s;
    }
    if (failures)
    {
        std::printf("%d ignition emulation check(s) failed\n", failures);
        return 1;
    }
    std::printf("ignition emulation tests passed\n");
    return 0;
}
