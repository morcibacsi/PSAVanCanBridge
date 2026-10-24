"""Test the production WebSocket transfer using a fake HTTP task/socket layer."""
import os
from pathlib import Path
import subprocess
import gzip
import json
import re
import runpy
import random
import zlib
import hashlib

root = Path(__file__).resolve().parents[2]
build = root / ".pio/websocket_app_tests"
build.mkdir(parents=True, exist_ok=True)

# The firmware uses the ROM tinfl. On the host, use the miniz bundled with
# PlatformIO's esptool flasher stub, or MINIZ_DIR containing miniz.c and include/miniz.h.
def find_miniz():
    if os.environ.get("MINIZ_DIR"):
        return Path(os.environ["MINIZ_DIR"])
    for core in (Path("C:/.platformio"), Path.home() / ".platformio"):
        for stub in sorted(core.glob("packages/tool-esptoolpy*/flasher_stub"), reverse=True):
            if (stub / "miniz.c").exists() and (stub / "include/miniz.h").exists():
                return stub
    raise SystemExit("miniz.c not found; set MINIZ_DIR")
miniz = find_miniz()

# Gzip fixtures with the firmware's 8 KiB window, generated like the app bundle.
def gzip_window(data, bits=13):
    compressor = zlib.compressobj(9, zlib.DEFLATED, 16 + bits, 9)
    return compressor.compress(data) + compressor.flush()
def c_bytes(data):
    return "{" + ",".join(str(b) for b in data) + "}"
rng = random.Random(1)
gzip_sources = [bytes(i % 251 for i in range(size)) for size in (1, 8191, 8192, 8193, 65537, 196625)]
gzip_sources.append(bytes(rng.getrandbits(8) for _ in range(100000)))  # Stored blocks.
gzip_sources.append(("ÃƒÂ¡rvÃƒÂ­ztÃ…Â±rÃ…â€˜ \"quoted\" " * 9000).encode("utf-8"))
bad_size = bytearray(gzip_window(gzip_sources[4]))
bad_size[-4] ^= 1
bad_header = b"\x1f\x8b\x08\x08" + gzip_window(b"abc")[4:]
(build / "gzip_fixtures.h").write_text(
    "#include <cstdint>\n#include <vector>\n"
    "const std::vector<std::vector<uint8_t>> gzipSources = {" + ",\n".join(map(c_bytes, gzip_sources)) + "};\n"
    "const std::vector<std::vector<uint8_t>> gzipAssets = {" + ",\n".join(c_bytes(gzip_window(s)) for s in gzip_sources) + "};\n"
    "const std::vector<uint8_t> gzipBadSize = " + c_bytes(bad_size) + ";\n"
    "const std::vector<uint8_t> gzipBadHeader = " + c_bytes(bad_header) + ";\n")
(build / "sys").mkdir(exist_ok=True)
(build / "sys/socket.h").write_text("#pragma once\n#include <cstddef>\nint send(int, const void*, size_t, int);\n")
(build / "esp_log.h").write_text('#pragma once\n#define ESP_LOGE(...) ((void)0)\n')
(build / "esp_http_server.h").write_text(r'''
#pragma once
#include <cstddef>
#include <cstdint>
using esp_err_t = int;
using httpd_handle_t = void*;
constexpr int ESP_OK = 0, ESP_FAIL = -1, ESP_ERR_NO_MEM = -2;
enum { HTTPD_WS_TYPE_TEXT = 1, HTTPD_WS_TYPE_CONTINUE = 0, HTTPD_WS_TYPE_CLOSE = 8 };
struct httpd_req_t {
    httpd_handle_t handle;
    int fd;
    void* sess_ctx = nullptr;
    void (*free_ctx)(void*) = nullptr;
};
struct httpd_ws_frame_t {
    bool final = false, fragmented = false;
    int type = 0;
    uint8_t* payload = nullptr;
    size_t len = 0;
};
using httpd_send_func_t = int (*)(httpd_handle_t, int, const char*, size_t, int);
int httpd_sess_set_send_override(httpd_handle_t, int, httpd_send_func_t);
int httpd_req_to_sockfd(httpd_req_t* req) { return req->fd; }
int httpd_queue_work(httpd_handle_t, void (*)(void*), void*);
int httpd_ws_send_frame_async(httpd_handle_t, int, httpd_ws_frame_t*);
int httpd_ws_send_frame(httpd_req_t* req, httpd_ws_frame_t* frame) {
    return httpd_ws_send_frame_async(req->handle, req->fd, frame);
}
int httpd_sess_trigger_close(httpd_handle_t, int);
''')
(build / "test.cpp").write_text(r'''
#include "Helpers/WebServer/WebSocketAppTransfer.hpp"
#include "gzip_fixtures.h"
#include <cassert>
#include <deque>
#include <map>
#include <vector>
#include <cstdio>
#include <string>
struct Work { void (*fn)(void*); void* arg; };
struct Sent { int fd, type; bool final, fragmented; std::vector<uint8_t> bytes; };
std::deque<Work> work;
std::vector<Sent> sent;
std::vector<int> closed;
bool failQueue = false, failSend = false;
std::map<int, httpd_send_func_t> senders;
std::vector<uint8_t> wire;
size_t maxWrite = 1000000;
int sendCalls = 0, interruptWrites = 0, failWrite = -2;
int send(int, const void* bytes, size_t size, int) {
    ++sendCalls;
    if (interruptWrites > 0) { --interruptWrites; errno = EINTR; return -1; }
    if (failWrite >= -1) { errno = EAGAIN; return failWrite; }
    size_t count = size < maxWrite ? size : maxWrite;
    auto* data = static_cast<const uint8_t*>(bytes);
    wire.insert(wire.end(), data, data + count);
    return int(count);
}
int httpd_sess_set_send_override(httpd_handle_t, int fd, httpd_send_func_t fn) {
    senders[fd] = fn; return ESP_OK;
}
int httpd_queue_work(httpd_handle_t, void (*fn)(void*), void* arg) {
    if (failQueue) return ESP_FAIL;
    work.push_back({fn, arg}); return ESP_OK;
}
int httpd_ws_send_frame_async(httpd_handle_t server, int fd, httpd_ws_frame_t* frame) {
    if (failSend) return ESP_FAIL;
    // Model IDF's one-call header and payload writes through the override.
    if (senders.count(fd)) {
        const char header[] = {char(frame->type), char(frame->final)};
        if (senders[fd](server, fd, header, sizeof(header), 0) < 0 ||
            senders[fd](server, fd, reinterpret_cast<const char*>(frame->payload), frame->len, 0) < 0) return ESP_FAIL;
    }
    sent.push_back({fd, frame->type, frame->final, frame->fragmented,
        std::vector<uint8_t>(frame->payload, frame->payload + frame->len)});
    return ESP_OK;
}
int httpd_sess_trigger_close(httpd_handle_t, int fd) { closed.push_back(fd); return ESP_OK; }
void Step() { auto item = work.front(); work.pop_front(); item.fn(item.arg); }
void Close(httpd_req_t& req) {
    if (req.sess_ctx) { req.free_ctx(req.sess_ctx); req.sess_ctx = nullptr; }
}
void Reset() { assert(work.empty()); sent.clear(); closed.clear(); failQueue = failSend = false;
    maxWrite = 1000000; sendCalls = interruptWrites = 0; failWrite = -2; wire.clear(); senders.clear(); }
int main() {
    auto server = reinterpret_cast<void*>(1);
    for (size_t size : {1u, 65535u, 65536u, 65537u, 131072u, 196625u}) {
        Reset();
        // Include arbitrary byte boundaries, including UTF-8 split over frames.
        std::vector<uint8_t> source(size);
        for (size_t i = 0; i < size; ++i) source[i] = static_cast<uint8_t>(i % 251);
        httpd_req_t req{server, 7};
        assert(WebSocketAppTransfer::Start(&req, source.data(), source.size()) == ESP_OK);
        assert(sent.empty() && work.size() == 1);
        std::vector<uint8_t> reconstructed;
        while (!work.empty()) {
            const size_t before = sent.size(); Step();
            assert(sent.size() > before);
            auto& frame = sent[before];
            assert(frame.fd == 7 && frame.bytes.size() <= 65536);
            assert(frame.type == (reconstructed.empty() ? HTTPD_WS_TYPE_TEXT : HTTPD_WS_TYPE_CONTINUE));
            assert(frame.fragmented);
            reconstructed.insert(reconstructed.end(), frame.bytes.begin(), frame.bytes.end());
            assert(frame.final == (reconstructed.size() == size));
        }
        assert(reconstructed == source);
        assert(sent.back().type == HTTPD_WS_TYPE_CLOSE);
        assert(sent.back().bytes == std::vector<uint8_t>({3, 232}));
        assert(closed == std::vector<int>({7})); Close(req);
    }
    std::vector<uint8_t> source(131073, 'a');
    Reset(); httpd_req_t a{server, 7}, b{server, 8};
    assert(WebSocketAppTransfer::Start(&a, source.data(), source.size()) == ESP_OK);
    assert(WebSocketAppTransfer::Start(&b, source.data(), source.size()) == ESP_OK);
    Step(); Step(); assert(sent[0].fd == 7 && sent[1].fd == 8);
    Close(a); // Old queued transfer must not write to a reused descriptor.
    const auto before = sent.size(); Step(); assert(sent.size() == before);
    while (!work.empty()) Step();
    assert(closed == std::vector<int>({8})); Close(b);

    Reset(); httpd_req_t missing{server, 7};
    assert(WebSocketAppTransfer::Start(&missing, source.data(), 0) == ESP_FAIL);
    assert(work.empty() && !missing.sess_ctx);
    assert(sent.back().bytes == std::vector<uint8_t>({3, 243}));

    Reset(); httpd_req_t q{server, 7}; failQueue = true;
    assert(WebSocketAppTransfer::Start(&q, source.data(), source.size()) == ESP_FAIL);
    assert(work.empty()); Close(q);

    Reset(); httpd_req_t s{server, 7};
    assert(WebSocketAppTransfer::Start(&s, source.data(), source.size()) == ESP_OK);
    failSend = true; Step(); assert(work.empty() && closed.size() == 1); Close(s);

    Reset(); httpd_req_t mid{server, 7};
    assert(WebSocketAppTransfer::Start(&mid, source.data(), source.size()) == ESP_OK);
    failQueue = true; Step(); assert(work.empty() && closed.size() == 1); Close(mid);

    Reset(); httpd_req_t stopped{server, 7};
    assert(WebSocketAppTransfer::Start(&stopped, source.data(), source.size()) == ESP_OK);
    Close(stopped); work.clear(); // httpd_stop discards pending work.
    WebSocketAppTransfer::OnServerStopped(server);
    WebSocketAppTransfer::OnServerStopped(server); // No stale transfer remains.

    // Gzip assets are inflated into window-sized text fragments.
    for (size_t i = 0; i < gzipAssets.size(); ++i) {
        Reset(); httpd_req_t req{server, 7};
        assert(WebSocketAppTransfer::StartGzip(&req, gzipAssets[i].data(), gzipAssets[i].size()) == ESP_OK);
        assert(sent.empty() && work.size() == 1);
        std::vector<uint8_t> reconstructed;
        bool first = true, final = false;
        while (!work.empty()) {
            const size_t before = sent.size(); Step();
            assert(sent.size() > before);
            auto& frame = sent[before];
            assert(frame.fd == 7 && frame.fragmented && frame.bytes.size() <= WebSocketAppTransfer::WINDOW_SIZE);
            assert(frame.type == (first ? HTTPD_WS_TYPE_TEXT : HTTPD_WS_TYPE_CONTINUE));
            first = false; final = frame.final;
            reconstructed.insert(reconstructed.end(), frame.bytes.begin(), frame.bytes.end());
        }
        assert(final && reconstructed == gzipSources[i]);
        assert(sent.back().type == HTTPD_WS_TYPE_CLOSE);
        assert(sent.back().bytes == std::vector<uint8_t>({3, 232}));
        assert(closed == std::vector<int>({7})); Close(req);
    }

    // A size mismatch is detected at the end and the message is not completed.
    Reset(); httpd_req_t badSize{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&badSize, gzipBadSize.data(), gzipBadSize.size()) == ESP_OK);
    while (!work.empty()) Step();
    for (auto& frame : sent) assert(!frame.final && frame.type != HTTPD_WS_TYPE_CLOSE);
    assert(closed == std::vector<int>({7})); Close(badSize);

    // Unsupported headers are rejected like a missing asset.
    Reset(); httpd_req_t badHeader{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&badHeader, gzipBadHeader.data(), gzipBadHeader.size()) == ESP_FAIL);
    assert(work.empty() && !badHeader.sess_ctx);
    assert(sent.back().bytes == std::vector<uint8_t>({3, 243}));

    // Each chunk is a complete text message following metadata; no browser
    // continuation-frame buffering hides progress. Force short writes throughout.
    Reset(); httpd_req_t chunks{server, 7}; maxWrite = 7; interruptWrites = 2;
    assert(WebSocketAppTransfer::StartGzip(&chunks, gzipAssets[5].data(), gzipAssets[5].size(), true) == ESP_OK);
    Step();
    std::string metadata(sent.front().bytes.begin(), sent.front().bytes.end());
    assert(metadata.find("chunks-v1") != std::string::npos);
    assert(metadata.find(std::to_string(gzipSources[5].size())) != std::string::npos);
    std::vector<uint8_t> assembled;
    while (!work.empty()) {
        size_t before = sent.size(); Step();
        const auto& frame = sent[before];
        assert(frame.type == HTTPD_WS_TYPE_TEXT && !frame.fragmented && frame.final);
        assembled.insert(assembled.end(), frame.bytes.begin(), frame.bytes.end());
    }
    assert(assembled == gzipSources[5]);
    std::vector<uint8_t> expectedWire;
    for (const auto& frame : sent) {
        expectedWire.push_back(uint8_t(frame.type)); expectedWire.push_back(uint8_t(frame.final));
        expectedWire.insert(expectedWire.end(), frame.bytes.begin(), frame.bytes.end());
    }
    assert(wire == expectedWire && sendCalls > 1000); Close(chunks);
    for (size_t i = 0; i < gzipAssets.size(); ++i) {
        Reset(); httpd_req_t boundary{server, 7};
        assert(WebSocketAppTransfer::StartGzip(&boundary, gzipAssets[i].data(), gzipAssets[i].size(), true) == ESP_OK);
        Step();
        std::vector<uint8_t> bytes;
        while (!work.empty()) {
            size_t before = sent.size(); Step();
            const auto& frame = sent[before];
            assert(frame.type == HTTPD_WS_TYPE_TEXT && frame.final && !frame.fragmented && !frame.bytes.empty());
            bytes.insert(bytes.end(), frame.bytes.begin(), frame.bytes.end());
        }
        assert(bytes == gzipSources[i]); Close(boundary);
    }
    Reset(); httpd_req_t corruptChunks{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&corruptChunks, gzipBadSize.data(), gzipBadSize.size(), true) == ESP_OK);
    while (!work.empty()) Step();
    assert(sent.back().type == HTTPD_WS_TYPE_CLOSE && sent.back().bytes[0] == 3 && sent.back().bytes[1] == 243);
    assert(std::string(sent.back().bytes.begin() + 2, sent.back().bytes.end()) == "App decompression failed.");
    Close(corruptChunks);
    // Resume at arbitrary received-byte offsets, including inside a window.
    for (size_t i = 1; i < gzipAssets.size(); ++i) {
        const auto& expected = gzipSources[i];
        for (size_t resume : {size_t(1), size_t(8191), size_t(8192), size_t(8193),
                expected.size() * 15 / 100, expected.size() * 76 / 100, expected.size() - 1}) {
            if (resume >= expected.size()) { continue; }
            Reset(); httpd_req_t resumed{server, 7};
            assert(WebSocketAppTransfer::StartGzip(&resumed, gzipAssets[i].data(), gzipAssets[i].size(),
                true, resume, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") == ESP_OK);
            Step();
            std::string header(sent.front().bytes.begin(), sent.front().bytes.end());
            assert(header.find("\"offset\":" + std::to_string(resume)) != std::string::npos);
            assert(header.find("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") != std::string::npos);
            std::vector<uint8_t> suffix;
            while (!work.empty()) {
                size_t before = sent.size(); Step();
                for (size_t n = before; n < sent.size(); ++n) {
                    const auto& frame = sent[n];
                    if (frame.type == HTTPD_WS_TYPE_CLOSE) { continue; }
                    assert(frame.type == HTTPD_WS_TYPE_TEXT && frame.final && !frame.fragmented);
                    assert(!frame.bytes.empty() && frame.bytes.size() <= WebSocketAppTransfer::WINDOW_SIZE);
                    suffix.insert(suffix.end(), frame.bytes.begin(), frame.bytes.end());
                }
            }
            assert(suffix == std::vector<uint8_t>(expected.begin() + resume, expected.end()));
            assert(sent.back().type == HTTPD_WS_TYPE_CLOSE); Close(resumed);
        }
    }
    Reset(); httpd_req_t skipGone{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&skipGone, gzipAssets[5].data(), gzipAssets[5].size(), true, 100000) == ESP_OK);
    Step(); Step(); // Metadata, then discard one prefix window.
    assert(sent.size() == 1);
    Close(skipGone); Step(); assert(work.empty() && sent.size() == 1);
    Reset(); httpd_req_t outside{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&outside, gzipAssets[1].data(), gzipAssets[1].size(),
        true, gzipSources[1].size()) == ESP_OK);
    Step();
    std::string resetHeader(sent.front().bytes.begin(), sent.front().bytes.end());
    assert(resetHeader.find("\"offset\":0") != std::string::npos);
    std::vector<uint8_t> restarted;
    while (!work.empty()) {
        size_t before = sent.size(); Step();
        for (size_t n = before; n < sent.size(); ++n) {
            if (sent[n].type != HTTPD_WS_TYPE_CLOSE) {
                restarted.insert(restarted.end(), sent[n].bytes.begin(), sent[n].bytes.end());
            }
        }
    }
    assert(restarted == gzipSources[1]); Close(outside);
    for (int failure : {0, -1}) {
        Reset(); httpd_req_t broken{server, 7};
        assert(WebSocketAppTransfer::Start(&broken, source.data(), source.size()) == ESP_OK);
        failWrite = failure; Step();
        assert(work.empty() && sent.empty() && closed.size() == 1); Close(broken);
    }

    // A client closing mid-stream stops the transfer and frees the inflater.
    Reset(); httpd_req_t gone{server, 7};
    assert(WebSocketAppTransfer::StartGzip(&gone, gzipAssets[5].data(), gzipAssets[5].size()) == ESP_OK);
    Step(); Close(gone);
    const auto sentBefore = sent.size(); Step();
    assert(sent.size() == sentBefore && work.empty());
    puts("WebSocket application transfer tests passed");
}
''')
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
env["TMP"] = env["TEMP"] = str(build)
exe = build / ("test.exe" if os.name == "nt" else "test")
miniz_obj = build / "miniz.o"
subprocess.run(["clang", "-c", "-w", "-I", str(miniz / "include"),
                str(miniz / "miniz.c"), "-o", str(miniz_obj)], env=env, check=True)
subprocess.run(["clang++", "-std=c++17", "-D_ALLOW_COMPILER_AND_STL_VERSION_MISMATCH",
                "-I", str(build), "-I", str(root / "src"), "-I", str(miniz / "include"),
                str(build / "test.cpp"), str(miniz_obj), "-o", str(exe)], env=env, check=True)
subprocess.run([str(exe)], check=True)

# Exercise the actual asset generator with JS escaping and UTF-8 spanning the
# 64 KiB boundary. The supplied bootloader must be able to JSON.parse this.
fixture = build / "assets"
(fixture / "data").mkdir(parents=True, exist_ok=True)
(fixture / "src/Helpers/WebServer").mkdir(parents=True, exist_ok=True)
app = "var NacApplication;\n// \"quoted\" \\ text " + "ÃƒÂ¡rvÃƒÂ­ztÃ…Â±rÃ…â€˜" * 10000
bootloader = (root / "data/bootloader.js").read_bytes()
(fixture / "data/app.js").write_bytes(app.encode("utf-8"))
(fixture / "data/bootloader.js").write_bytes(bootloader)
loader = (root / "data/wsloader.html").read_bytes()
(fixture / "data/wsloader.html").write_bytes(loader)
(fixture / "data/has-hyphen.html").write_bytes(b"<p>test</p>")
static_pages = {name: (root / "data" / name).read_bytes() for name in ("carstate.html", "monitor.html", "styles.css")}
for name, content in static_pages.items():
    (fixture / "data" / name).write_bytes(content)
previous = Path.cwd()
try:
    os.chdir(fixture)
    runpy.run_path(str(root / "scripts/prebuild_script.py"), init_globals={
        "Import": lambda _: None, "COMMAND_LINE_TARGETS": [], "BUILD_TARGETS": []})
finally:
    os.chdir(previous)
header = (fixture / "src/Helpers/WebServer/gzipped_webpage_data.h").read_text()
def asset(name):
    body = re.search(r"const uint8_t " + name + r"\[\] = \{(.*?)\};", header, re.S).group(1)
    return bytes(int(value, 16) for value in re.findall(r"0x([0-9A-F]{2})", body))
# The bundle must be plain gzip that inflates with the firmware's 8 KiB window.
bundle = asset("websocket_app_bundle_gz")
assert bundle[:4] == b"\x1f\x8b\x08\x00"
assert zlib.decompress(bundle, 16 + 13).isascii()
bundle_id = hashlib.sha256(gzip.decompress(bundle)).hexdigest()[:32]
assert 'inline const char websocket_app_bundle_id[] = "' + bundle_id + '";' in header
assert json.loads(zlib.decompressobj(16 + 13).decompress(bundle)) == {
    "ok": True, "id": "app-bundle", "type": "js", "content": app}
assert asset("bootloader_js_raw") == bootloader
assert gzip.decompress(asset("wsloader_html")) == loader
assert gzip.decompress(asset("has_hyphen_html")) == b"<p>test</p>"
# The plain HTTP pages are gzip with a size constant, as StaticPageEndpoints serves them.
for name, content in static_pages.items():
    variable = name.replace(".", "_")
    assert gzip.decompress(asset(variable)) == content
    assert re.search(r"inline const size_t " + variable + r"_size = " + str(len(asset(variable))) + ";", header)
assert header.startswith("#pragma once")
print("WebSocket asset generation tests passed")
