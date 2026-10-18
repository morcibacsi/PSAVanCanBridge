"""Run the head unit VIN read job (UDS step runner) against simulated replies.

Usage: python test/headunit_vin_read/run_tests.py
Requires Clang (the env:native toolchain).
"""
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[2]
os.chdir(root)
env = os.environ.copy()
if os.name == "nt":
    vswhere = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft Visual Studio/Installer/vswhere.exe"
    installation = subprocess.check_output([
        str(vswhere), "-latest", "-products", "*", "-requires",
        "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"
    ], text=True).strip()
    vcvars = Path(installation) / "VC/Auxiliary/Build/vcvars64.bat"
    output = subprocess.check_output(
        f'call "{vcvars}" -vcvars_ver=14.44 >nul && set', shell=True, text=True)
    for line in output.splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            env[key] = value

build = root / ".pio/headunit_vin_tests"
build.mkdir(parents=True, exist_ok=True)
env["TMP"] = env["TEMP"] = str(build)
exe = build / ("test.exe" if os.name == "nt" else "test")
subprocess.run([
    "clang++", "-std=c++17", "-g", "-DPLATFORM_NATIVE", "-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH",
    "-Isrc", "test/headunit_vin_read/test_headunit_vin_read.cpp",
    "src/Helpers/HeadUnitVin/HeadUnitVinJob.cpp", "src/Helpers/PSADiag/PsaSeedKey.cpp",
    "src/Protocol/Uds/UdsChannel.cpp", "src/Protocol/Uds/UdsScriptRunner.cpp",
    "src/Protocol/IsoTpFrame.cpp",
    "-o", str(exe)
], env=env, check=True)
subprocess.run([str(exe)], env=env, check=True)
