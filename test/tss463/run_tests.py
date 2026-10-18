"""Test production wrapper/library initialization against a register mock."""
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[2]
os.chdir(root)
if os.name == "nt":
    vswhere = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft Visual Studio/Installer/vswhere.exe"
    installation = subprocess.check_output([
        str(vswhere), "-latest", "-products", "*", "-requires",
        "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"
    ], text=True).strip()
    vcvars = Path(installation) / "VC/Auxiliary/Build/vcvars64.bat"
    output = subprocess.check_output(f'call "{vcvars}" -vcvars_ver=14.44 >nul && set', shell=True, text=True)
    for line in output.splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            os.environ[key] = value
    bundled_clang = Path(installation) / "VC/Tools/Llvm/x64/bin"
    if (bundled_clang / "clang++.exe").exists():
        os.environ["PATH"] = str(bundled_clang) + os.pathsep + os.environ["PATH"]

build = root / ".pio/tss463_tests"
build.mkdir(parents=True, exist_ok=True)
executable = build / ("test.exe" if os.name == "nt" else "test")
subprocess.run([
    "clang++", "-std=c++17", "-O2", "-Wall", "-Wextra", "-Wno-unknown-pragmas",
    "-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH", "-DPIO_INI_BOARD_ESP32_v14_VAN",
    "-Itest/tss463/stubs", "-Isrc", "-Icomponents/arduino_tss463_van/src",
    "test/tss463/test_tss463.cpp", "src/Platform/Esp/lib/Tss463VanAdapter.cpp",
    "components/arduino_tss463_van/src/tss46x_van.cpp", "-o", str(executable)
], check=True)
subprocess.run([str(executable)], check=True)
