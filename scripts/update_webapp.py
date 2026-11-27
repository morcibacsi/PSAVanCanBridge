"""Build the NAC web app in webapp/ and copy its firmware assets into data/.

  python scripts/update_webapp.py           build, then copy app.js and bootloader.js into data/
  python scripts/update_webapp.py --check   build, then fail if data/ differs from the build

The firmware embeds data/bootloader.js (see scripts/prebuild_script.py); data/app.js goes
into the release zip as app-bundle.json (scripts/package_firmware.py) and is installed on
the bridge through /update. A PlatformIO build runs this itself when webapp/ changed
(scripts/build_webapp_if_changed.py); release builds on GitHub use the committed files.
Commit the updated data/ files together with the app sources. Requires Node.js and npm.
"""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
webapp = root / "webapp"
data = root / "data"
# Built file in webapp/ -> embedded copy in data/.
ASSETS = {
    webapp / "app" / "dist" / "app.js": data / "app.js",
    webapp / "bootloader.js": data / "bootloader.js",
}


def npm(*args):
    command = ["npm.cmd" if os.name == "nt" else "npm", *args]
    subprocess.run(command, cwd=webapp, check=True)


def normalized(path):
    # Checkouts with core.autocrlf may change line endings; the content is what matters.
    return path.read_bytes().replace(b"\r\n", b"\n")


def main():
    check = "--check" in sys.argv[1:]
    if not (webapp / "node_modules").is_dir():
        npm("ci", "--no-audit", "--no-fund")
    npm("run", "build")

    stale = []
    for built, embedded in ASSETS.items():
        if check:
            if not embedded.exists() or normalized(built) != normalized(embedded):
                stale.append(embedded.relative_to(root).as_posix())
        else:
            # LF line endings, so the embedded bytes do not depend on the checkout.
            embedded.write_bytes(normalized(built))
            print("Copied {} -> {}".format(built.relative_to(root).as_posix(), embedded.relative_to(root).as_posix()))

    if stale:
        print("Out of date with webapp/: {}. Run python scripts/update_webapp.py and commit data/."
              .format(", ".join(stale)))
        return 1
    if check:
        print("data/app.js and data/bootloader.js match the webapp/ build")
    return 0


if __name__ == "__main__":
    sys.exit(main())
