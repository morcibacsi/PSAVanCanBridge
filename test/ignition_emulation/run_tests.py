"""Run the ignition emulation tests (USE_IGNITION_SIGNAL_FROM_SOURCE_BUS off).

Usage: python test/ignition_emulation/run_tests.py
Requires Clang (the env:native toolchain); elsewhere $CXX, clang++ or g++.
"""
import os
from pathlib import Path
import shutil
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
    compiler = "clang++"
else:
    compiler = env.get("CXX") or shutil.which("clang++") or "g++"

build = root / ".pio/ignition_emulation_tests"
build.mkdir(parents=True, exist_ok=True)
env["TMP"] = env["TEMP"] = str(build)
exe = build / ("test.exe" if os.name == "nt" else "test")
subprocess.run([
    compiler, "-std=c++17", "-g", "-DPLATFORM_NATIVE", "-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH",
    "-Isrc", "test/ignition_emulation/test_ignition_emulation.cpp", "src/Protocol/AEE2010/Handlers/AAS/MessageHandler_0E1_2010.cpp",
    "-o", str(exe)
], env=env, check=True)
subprocess.run([str(exe)], env=env, check=True)
print("AEE2010 parse tests passed")
