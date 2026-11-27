#pragma once

#include <cstddef>
#include <cstdint>
#include <cstdio>

#include "Sha256.hpp"

// The web app on littlefs (instead of compiled into the firmware): the app-bundle
// envelope {"ok":true,"id":"app-bundle","type":"js","content":"..."} as one ASCII file,
// served as it is (chunks-v1 needs no unpacking, a resume is a seek). Its bundle ID is
// the first 32 hex digits of the file's SHA-256, as nac-appserver computes it.
//
// An upload (POST /api/webapp) goes to a temporary file and replaces the app only when
// its size, SHA-256 and envelope match; a cut-off upload or a power loss leaves the old
// app in place. Plain stdio, so the native tests run the same code
// (test/webapp_store). All calls come from one task (the HTTP server's).
class WebAppStore
{
  public:
    static constexpr size_t MAX_SIZE = 512 * 1024;
    static constexpr char ENVELOPE_PREFIX[] = "{\"ok\":true,\"id\":\"app-bundle\",\"type\":\"js\",\"content\":\"";

    // dir: where the app lives ("/littlefs/www" on the bridge); created when missing.
    explicit WebAppStore(const char* dir);

    // Reads the installed app (at start and after an upload): installed, size and ID.
    bool Load();

    bool Installed() const { return _installed; }
    size_t Size() const { return _size; }
    const char* Id() const { return _id; }  // "" without an app
    // Changes whenever the app is replaced, so a transfer can tell it is reading a new file.
    unsigned Generation() const { return _generation; }

    // Up to size bytes from offset; the count read, or -1.
    long Read(size_t offset, uint8_t* out, size_t size) const;

    // Upload. Each returns nullptr when fine, else why it failed (the upload is then over).
    // sha256: 64 hex digits, any case.
    const char* BeginUpload(size_t size, const char* sha256);
    const char* Write(const uint8_t* data, size_t size);
    const char* FinishUpload();
    void AbortUpload();

  private:
    char _path[64];
    char _tempPath[64];
    bool _installed = false;
    size_t _size = 0;
    char _id[33] = "";
    unsigned _generation = 0;

    FILE* _upload = nullptr;
    size_t _expectedSize = 0;
    size_t _received = 0;
    char _expectedSha[65] = "";
    Sha256 _sha;
    uint8_t _head[sizeof(ENVELOPE_PREFIX) - 1] = {};
    uint8_t _last = 0;
};
