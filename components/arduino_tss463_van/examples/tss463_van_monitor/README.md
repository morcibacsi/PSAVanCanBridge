# PlatformIO project

Open this directory in VS Code with PlatformIO. The default environment is
`esp32dev`; `uno` is also available for the AVR boards tested by the library.

Use the PlatformIO toolbar or run:

```text
pio run -e esp32dev
pio run -e esp32dev -t upload
pio device monitor -b 500000
```

Select the `uno` environment for an Uno-compatible board. The project builds the
original `tss463_van_monitor.ino` and consumes the library directly from this
repository; no library installation or copied source tree is needed.
