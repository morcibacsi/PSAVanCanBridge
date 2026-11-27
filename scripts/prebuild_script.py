Import("env")
import os
import gzip
import re

# Embeds the web assets in data/ into src/Helpers/WebServer/gzipped_webpage_data.h:
# - bootloader.js: plain text (bootloader_js_raw), sent as one WebSocket message.
# - app.js is NOT embedded: the web app lives on littlefs (WebAppStore), installed through
#   /update from the release zip, which scripts/package_firmware.py builds.
# - every other .html/.css/.js file (wsloader.html, update.html, update.js, carstate.html,
#   monitor.html, styles.css): gzip, served over HTTP with Content-Encoding: gzip. The variable name is
#   the file name with non-word characters replaced by "_" (carstate.html -> carstate_html).
# Every asset also gets a <name>_size constant. The definitions are C++17 inline
# variables, so several source files can include the header without duplicating data.

BYTES_PER_LINE = 20
INDENT = "  "
INCLUDE_PATH = "src/Helpers/WebServer/gzipped_webpage_data.h"  # Output file path
STATIC_DIR = "data"  # Directory containing the web assets
# The firmware does not build without these.
REQUIRED_ASSETS = ("bootloader.js", "wsloader.html", "update.html", "update.js")
# In data/ but not built into the firmware.
NOT_EMBEDDED = ("app.js",)
ASSET_EXTENSIONS = (".html", ".css", ".js")


def get_files_recursive(directory):
    """Collect all files from the directory in a stable order."""
    files = []
    for root, _, filenames in os.walk(directory):
        for filename in filenames:
            files.append(os.path.join(root, filename))
    return sorted(files)


def embed(file_name, file_buffer):
    """Return (variable name, bytes to embed) for one asset."""
    if file_name == "bootloader.js":
        return "bootloader_js_raw", file_buffer
    return re.sub(r"\W", "_", file_name), gzip.compress(file_buffer, compresslevel=9, mtime=0)


def cpp_array(variable_name, data):
    """C++ definition of the byte array and its size constant."""
    hex_array = ", ".join(f"0x{byte:02X}" for byte in data)
    lines = [INDENT + hex_array[i:i + BYTES_PER_LINE * 6].rstrip()
             for i in range(0, len(hex_array), BYTES_PER_LINE * 6)]
    return ("inline const uint8_t {}[] = {{\n".format(variable_name) + "\n".join(lines) + "\n};\n" +
            "inline const size_t {}_size = {};\n".format(variable_name, len(data)))


def generate_byte_arrays_for_webpage():
    """Write the header with every web asset from STATIC_DIR."""
    files = [path for path in get_files_recursive(STATIC_DIR)
             if path.endswith(ASSET_EXTENSIONS) and os.path.basename(path) not in NOT_EMBEDDED]
    names = [os.path.basename(path) for path in files]
    missing = [name for name in REQUIRED_ASSETS if name not in names]
    if missing:
        raise RuntimeError("Missing web assets in {}/: {}".format(STATIC_DIR, ", ".join(missing)))

    parts = ["#pragma once\n\n#include <cstddef>\n#include <cstdint>\n\n"]
    for path in files:
        with open(path, "rb") as f:
            variable_name, data = embed(os.path.basename(path), f.read())
        parts.append(cpp_array(variable_name, data))
        print("Embedded {} as {} ({} bytes)".format(path, variable_name, len(data)))

    with open(INCLUDE_PATH, "w", newline="\r\n") as output_file:
        output_file.write("".join(parts))


print("Current CLI targets", COMMAND_LINE_TARGETS)
print("Current Build targets", BUILD_TARGETS)
generate_byte_arrays_for_webpage()
