Import("env")
import os
import sys
from pathlib import Path

# After every PlatformIO build of a board, writes a test zip of that build to
# firmware/dev/psa_van_can_bridge_<environment>_dev.zip: the same layout as a release
# (images, app-bundle.json from data/app.js, FLASHING.txt), so the bridge's /update page
# can install it as it is. Replaced by each build (pio run / Build, not Upload); firmware/
# is not tracked.
# Skipped on GitHub Actions, where the release workflow packages the release zips itself.

project_dir = env.subst("$PROJECT_DIR")
sys.path.insert(0, os.path.join(project_dir, "scripts"))
import package_firmware  # noqa: E402


def package_dev(target, source, env):
    environment = env.subst("$PIOENV")
    try:
        archive = package_firmware.package_dev(environment, Path(project_dir) / "firmware" / "dev")
        print("Test zip for /update: {}".format(archive))
    except Exception as error:  # A failed test zip must not fail the build.
        print("Test zip not written: {}".format(error))


# Runs on every build, also when the firmware is up to date: an app-only change
# (data/app.js) rebuilds nothing but still needs a new zip.
if not os.environ.get("GITHUB_ACTIONS"):
    test_zip = env.Alias("package_dev", "buildprog", package_dev)
    env.AlwaysBuild(test_zip)
    env.Default(test_zip)
