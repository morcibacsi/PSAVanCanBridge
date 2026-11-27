#include "WebAppStore.hpp"

#include <cctype>
#include <cstring>
#include <sys/stat.h>

WebAppStore::WebAppStore(const char* dir)
{
    snprintf(_path, sizeof _path, "%s/app-bundle.json", dir);
    snprintf(_tempPath, sizeof _tempPath, "%s/app-bundle.new", dir);
    mkdir(dir, 0755);
}

bool WebAppStore::Load()
{
    _installed = false;
    _size = 0;
    _id[0] = '\0';
    _generation++;
    FILE* f = fopen(_path, "rb");
    if (f == nullptr)
    {
        return false;
    }
    Sha256 sha;
    uint8_t buffer[512];
    uint8_t head[sizeof(ENVELOPE_PREFIX) - 1];
    size_t total = 0, headUsed = 0;
    uint8_t last = 0;
    size_t n;
    while ((n = fread(buffer, 1, sizeof buffer, f)) > 0)
    {
        sha.Update(buffer, n);
        const size_t take = n < sizeof head - headUsed ? n : sizeof head - headUsed;
        memcpy(head + headUsed, buffer, take);
        headUsed += take;
        last = buffer[n - 1];
        total += n;
    }
    fclose(f);
    // A file that isn't a whole envelope (should not happen: uploads are checked) counts as none.
    if (total == 0 || total > MAX_SIZE || headUsed != sizeof head ||
        memcmp(head, ENVELOPE_PREFIX, sizeof head) != 0 || last != '}')
    {
        return false;
    }
    char hex[65];
    sha.FinalHex(hex);
    memcpy(_id, hex, 32);
    _id[32] = '\0';
    _size = total;
    _installed = true;
    return true;
}

long WebAppStore::Read(size_t offset, uint8_t* out, size_t size) const
{
    if (!_installed)
    {
        return -1;
    }
    FILE* f = fopen(_path, "rb");
    if (f == nullptr)
    {
        return -1;
    }
    long n = -1;
    if (fseek(f, static_cast<long>(offset), SEEK_SET) == 0)
    {
        n = static_cast<long>(fread(out, 1, size, f));
    }
    fclose(f);
    return n;
}

const char* WebAppStore::BeginUpload(size_t size, const char* sha256)
{
    AbortUpload();
    if (size <= sizeof(ENVELOPE_PREFIX) || size > MAX_SIZE)
    {
        return "The app's size is not plausible.";
    }
    if (sha256 == nullptr || strlen(sha256) != 64)
    {
        return "The app's SHA-256 is missing.";
    }
    for (int i = 0; i < 64; i++)
    {
        if (!isxdigit(static_cast<unsigned char>(sha256[i])))
        {
            return "The app's SHA-256 is not hexadecimal.";
        }
        _expectedSha[i] = static_cast<char>(tolower(static_cast<unsigned char>(sha256[i])));
    }
    _expectedSha[64] = '\0';
    remove(_tempPath);
    _upload = fopen(_tempPath, "wb");
    if (_upload == nullptr)
    {
        return "Cannot write the app to the bridge's storage.";
    }
    _expectedSize = size;
    _received = 0;
    _sha.Reset();
    return nullptr;
}

const char* WebAppStore::Write(const uint8_t* data, size_t size)
{
    if (_upload == nullptr)
    {
        return "No app upload in progress.";
    }
    if (_received + size > _expectedSize)
    {
        AbortUpload();
        return "The app is larger than announced.";
    }
    const size_t prefix = sizeof(ENVELOPE_PREFIX) - 1;
    if (_received < prefix)
    {
        const size_t take = size < prefix - _received ? size : prefix - _received;
        memcpy(_head + _received, data, take);
    }
    if (fwrite(data, 1, size, _upload) != size)
    {
        AbortUpload();
        return "Cannot write the app to the bridge's storage (full?).";
    }
    _sha.Update(data, size);
    _received += size;
    if (size > 0)
    {
        _last = data[size - 1];
    }
    return nullptr;
}

const char* WebAppStore::FinishUpload()
{
    if (_upload == nullptr)
    {
        return "No app upload in progress.";
    }
    const bool closed = fclose(_upload) == 0;
    _upload = nullptr;
    const char* problem = nullptr;
    char hex[65];
    _sha.FinalHex(hex);
    if (!closed)
    {
        problem = "Cannot write the app to the bridge's storage.";
    }
    else if (_received != _expectedSize)
    {
        problem = "The app upload was cut off.";
    }
    else if (strcmp(hex, _expectedSha) != 0)
    {
        problem = "The app arrived damaged (SHA-256 mismatch).";
    }
    else if (memcmp(_head, ENVELOPE_PREFIX, sizeof(ENVELOPE_PREFIX) - 1) != 0 || _last != '}')
    {
        problem = "This file is not the web app.";
    }
    if (problem != nullptr)
    {
        remove(_tempPath);
        return problem;
    }
    // littlefs replaces the old file in one step; until then the old app stays.
    if (rename(_tempPath, _path) != 0)
    {
        remove(_path);
        if (rename(_tempPath, _path) != 0)
        {
            remove(_tempPath);
            Load();
            return "Cannot install the app on the bridge's storage.";
        }
    }
    return Load() ? nullptr : "The installed app cannot be read back.";
}

void WebAppStore::AbortUpload()
{
    if (_upload != nullptr)
    {
        fclose(_upload);
        _upload = nullptr;
        remove(_tempPath);
    }
}
