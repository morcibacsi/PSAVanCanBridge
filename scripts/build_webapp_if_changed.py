Import("env")
import os
import shutil
import subprocess
import sys

# Before every PlatformIO build of a board: when the web app's sources in webapp/ are newer
# than data/app.js or data/bootloader.js, runs scripts/update_webapp.py (npm build, then copy
# into data/), so the firmware (bootloader.js) and the test zip (app.js, see
# package_after_build.py) never use a stale app. Commit data/ with the app change as before.
#
# Without Node.js it only warns and builds with the committed data/ files. Skipped on
# GitHub Actions, which has no Node and builds releases from the committed data/ files.
# A failing app build fails the firmware build, so a broken app is never packaged.

project_dir = env.subst("$PROJECT_DIR")
webapp = os.path.join(project_dir, "webapp")
OUTPUTS = [os.path.join(project_dir, "data", name) for name in ("app.js", "bootloader.js")]
INPUT_FILES = [os.path.join(webapp, name) for name in (
    "bootloader.js", "package.json", "package-lock.json",
    os.path.join("app", "webpack.config.js"), os.path.join("app", "check-bundle.cjs"))]
INPUT_DIRS = [os.path.join(webapp, "app", "src")]


def newest_input():
    newest = 0.0
    for path in INPUT_FILES:
        if os.path.isfile(path):
            newest = max(newest, os.path.getmtime(path))
    for directory in INPUT_DIRS:
        for root, _, files in os.walk(directory):
            for name in files:
                newest = max(newest, os.path.getmtime(os.path.join(root, name)))
    return newest


def outdated():
    if not all(os.path.isfile(path) for path in OUTPUTS):
        return True
    return newest_input() > min(os.path.getmtime(path) for path in OUTPUTS)


def build_webapp():
    if not outdated():
        return
    if not (shutil.which("npm") or shutil.which("npm.cmd")):
        print("Web app: webapp/ changed but Node.js (npm) was not found; building with the "
              "committed data/app.js and data/bootloader.js. Run build_webapp.bat after installing Node.js.")
        return
    print("Web app: webapp/ changed, building it into data/ (scripts/update_webapp.py)...")
    result = subprocess.run([sys.executable, os.path.join(project_dir, "scripts", "update_webapp.py")],
                            cwd=project_dir)
    if result.returncode != 0:
        sys.stderr.write("Web app build failed (scripts/update_webapp.py); fix it or run build_webapp.bat.\n")
        env.Exit(1)


if not os.environ.get("GITHUB_ACTIONS"):
    build_webapp()
