#pragma once

#include "esp_http_server.h"
#include "miniz.h"
#include <cstddef>
#include <cstdint>
#include <new>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <sys/socket.h>
#include "esp_log.h"
#include "Helpers/WebApp/WebAppStore.hpp"

// All state and callbacks belong to the HTTP task, never a protocol task.
class WebSocketAppTransfer
{
  public:
    // Gzip assets must be compressed with a deflate window no larger than this
    // (APP_BUNDLE_WINDOW_BITS in scripts/prebuild_script.py).
    static constexpr size_t WINDOW_SIZE = 8 * 1024;

  private:
    static constexpr size_t CHUNK_SIZE = 64 * 1024;
    // From a file (the app on littlefs): one read and one frame per HTTP work item. chunks-v1
    // messages are at most 8 KiB (what the loaders and nac-appserver expect).
    static constexpr size_t FILE_CHUNK_SIZE = 8 * 1024;
    static constexpr size_t GZIP_HEADER_SIZE = 10;
    static constexpr size_t GZIP_TRAILER_SIZE = 8;

    // The ROM tinfl wraps its output in this window, which is also the frame
    // payload. Only allocated while a gzip transfer is in progress.
    struct Inflater
    {
        tinfl_decompressor decompressor;
        uint8_t window[WINDOW_SIZE];
        size_t windowOffset = 0;
        size_t inflatedSize = 0;
        size_t expectedSize = 0;
    };

    httpd_handle_t server;
    int socket;
    const uint8_t* data;
    size_t length;
    size_t offset = 0;
    Inflater* inflater = nullptr;
    // File mode: the app on littlefs, read at `offset` up to `fileSize`. A new app (another
    // generation) ends the transfer rather than mixing two files.
    const WebAppStore* store = nullptr;
    unsigned generation = 0;
    uint8_t* fileBuffer = nullptr;
    size_t fileSize = 0;
    bool firstFrame = true;
    bool chunkMessages = false;
    size_t resumeOffset = 0;
    const char* bundleId = "";
    unsigned references = 2; // Session context and queued work.
    bool connected = true;
    WebSocketAppTransfer* next = nullptr;
    static inline WebSocketAppTransfer* transfers = nullptr;

    WebSocketAppTransfer(httpd_req_t* req, const uint8_t* bytes, size_t size)
        : server(req->handle), socket(httpd_req_to_sockfd(req)), data(bytes), length(size)
    {
        next = transfers;
        transfers = this;
    }

    ~WebSocketAppTransfer()
    {
        delete inflater;
        delete[] fileBuffer;
        auto** entry = &transfers;
        while (*entry != this)
            entry = &(*entry)->next;
        *entry = next;
    }

    void Release()
    {
        if (--references == 0)
            delete this;
    }

    static void OnSessionClosed(void* arg)
    {
        auto* transfer = static_cast<WebSocketAppTransfer*>(arg);
        transfer->connected = false;
        transfer->Release();
    }

    // ESP-IDF's WebSocket sender calls send_fn once per header/payload and
    // accepts short writes. Finish each write before it can start another frame.
    static int SendAll(httpd_handle_t, int fd, const char* bytes, size_t size, int flags)
    {
        size_t offset = 0;
        while (offset < size)
        {
            const int sent = send(fd, bytes + offset, size - offset, flags);
            if (sent < 0 && errno == EINTR)
            {
                continue;
            }
            if (sent <= 0)
            {
                ESP_LOGE("app-transfer", "Socket %d write failed at %u/%u bytes (errno %d)",
                    fd, unsigned(offset), unsigned(size), errno);
                return -1;
            }
            offset += size_t(sent);
        }
        return int(size);
    }

    // Only the header written by the build script is accepted: deflate, no
    // optional fields. The trailer's ISIZE is checked after inflating.
    static bool IsSupportedGzip(const uint8_t* bytes, size_t size)
    {
        return size > GZIP_HEADER_SIZE + GZIP_TRAILER_SIZE &&
               bytes[0] == 0x1F && bytes[1] == 0x8B && bytes[2] == 0x08 && bytes[3] == 0;
    }

    void NextPlainPayload(const uint8_t*& payload, size_t& size, bool& final)
    {
        const size_t remaining = length - offset;
        payload = data + offset;
        size = remaining > CHUNK_SIZE ? CHUNK_SIZE : remaining;
        final = size == remaining;
        offset += size;
    }

    bool NextFilePayload(const uint8_t*& payload, size_t& size, bool& final)
    {
        if (store->Generation() != generation)
            return false;
        const size_t remaining = fileSize - offset;
        const size_t want = remaining > FILE_CHUNK_SIZE ? FILE_CHUNK_SIZE : remaining;
        const long got = store->Read(offset, fileBuffer, want);
        if (got != long(want))
            return false;
        payload = fileBuffer;
        size = want;
        offset += want;
        final = offset == fileSize;
        return true;
    }

    size_t TotalSize() const { return store ? fileSize : inflater ? inflater->expectedSize : length; }

    // Inflates until the window wraps or the stream ends.
    bool NextInflatedPayload(const uint8_t*& payload, size_t& size, bool& final)
    {
        auto& z = *inflater;
        size_t inSize = length - GZIP_TRAILER_SIZE - offset;
        size_t outSize = WINDOW_SIZE - z.windowOffset;
        const tinfl_status status = tinfl_decompress(&z.decompressor, data + offset, &inSize,
            z.window, z.window + z.windowOffset, &outSize, 0);
        offset += inSize;
        payload = z.window + z.windowOffset;
        size = outSize;
        z.windowOffset = (z.windowOffset + outSize) & (WINDOW_SIZE - 1);
        z.inflatedSize += outSize;
        final = status == TINFL_STATUS_DONE;
        if (final)
            return z.inflatedSize == z.expectedSize;
        return status == TINFL_STATUS_HAS_MORE_OUTPUT;
    }

    static void SendNextChunk(void* arg)
    {
        auto* transfer = static_cast<WebSocketAppTransfer*>(arg);
        if (!transfer->connected)
        {
            transfer->Release();
            return;
        }

        const uint8_t* payload = nullptr;
        size_t size = 0;
        bool final = false;
        esp_err_t result = ESP_OK;
        const char* stage = "inflate";
        if (transfer->chunkMessages && transfer->firstFrame)
        {
            char metadata[192];
            const int count = snprintf(metadata, sizeof(metadata),
                "{\"ok\":true,\"id\":\"app-bundle\",\"type\":\"js\",\"transfer\":\"chunks-v1\",\"totalBytes\":%u,\"offset\":%u,\"bundleId\":\"%s\"}",
                unsigned(transfer->TotalSize()), unsigned(transfer->resumeOffset), transfer->bundleId);
            httpd_ws_frame_t frame = {};
            frame.type = HTTPD_WS_TYPE_TEXT;
            frame.payload = reinterpret_cast<uint8_t*>(metadata);
            frame.len = size_t(count);
            result = httpd_ws_send_frame_async(transfer->server, transfer->socket, &frame);
            transfer->firstFrame = false;
            if (result == ESP_OK)
            {
                result = httpd_queue_work(transfer->server, SendNextChunk, transfer);
                if (result == ESP_OK)
                {
                    return;
                }
            }
            ESP_LOGE("app-transfer", "Socket %d metadata/queue failed (%d)", transfer->socket, result);
            httpd_sess_trigger_close(transfer->server, transfer->socket);
            transfer->Release();
            return;
        }
        if (transfer->store != nullptr)
        {
            stage = "read";
            if (!transfer->NextFilePayload(payload, size, final))
                result = ESP_FAIL; // Unreadable, or replaced by an upload meanwhile.
        }
        else if (transfer->inflater == nullptr)
            transfer->NextPlainPayload(payload, size, final);
        else if (!transfer->NextInflatedPayload(payload, size, final))
            result = ESP_FAIL; // Corrupt asset: close without completing the message.

        if (result == ESP_OK && transfer->inflater != nullptr && transfer->resumeOffset > 0)
        {
            // Deflate needs its prefix to rebuild the window. Discard one
            // window per HTTP work item, without retransmitting those bytes.
            const size_t begin = transfer->inflater->inflatedSize - size;
            if (transfer->resumeOffset > begin)
            {
                const size_t skip = transfer->resumeOffset - begin;
                const size_t skipped = skip < size ? skip : size;
                payload += skipped;
                size -= skipped;
            }
        }
        if (result == ESP_OK && (size > 0 || !transfer->chunkMessages))
        {
            httpd_ws_frame_t frame = {};
            frame.type = (transfer->chunkMessages || transfer->firstFrame) ? HTTPD_WS_TYPE_TEXT : HTTPD_WS_TYPE_CONTINUE;
            frame.payload = const_cast<uint8_t*>(payload);
            frame.len = size;
            frame.fragmented = !transfer->chunkMessages;
            frame.final = transfer->chunkMessages || final;
            // Flash-backed bytes stay valid for the lifetime of the server. The
            // inflate window is reused only after this synchronous send returns.
            stage = "send";
            result = httpd_ws_send_frame_async(transfer->server, transfer->socket, &frame);
            transfer->firstFrame = false;
        }
        if (result == ESP_OK && !final)
        {
            // Yield to the HTTP loop between fragments so diagnostics and other
            // requests can run. No 64 KiB heap or task-stack buffer is needed.
            stage = "queue";
            result = httpd_queue_work(transfer->server, SendNextChunk, transfer);
            if (result == ESP_OK)
                return;
        }

        if (result != ESP_OK)
        {
            ESP_LOGE("app-transfer", "Socket %d %s failed (%d), inflated %u bytes", transfer->socket,
                stage, result, unsigned(transfer->inflater ? transfer->inflater->inflatedSize : transfer->offset));
        }

        if (result == ESP_OK)
        {
            uint8_t normalClosure[] = { 0x03, 0xE8 }; // 1000
            httpd_ws_frame_t closeFrame = {};
            closeFrame.type = HTTPD_WS_TYPE_CLOSE;
            closeFrame.payload = normalClosure;
            closeFrame.len = sizeof(normalClosure);
            httpd_ws_send_frame_async(transfer->server, transfer->socket, &closeFrame);
        }
        else if (transfer->chunkMessages && strcmp(stage, "send") != 0)
        {
            // A failed socket write may have left a frame incomplete, so only
            // send a reason when the stream is still at a message boundary.
            const char* reason = strcmp(stage, "inflate") == 0 ? "App decompression failed." :
                strcmp(stage, "read") == 0 ? "App read failed or replaced." : "Cannot schedule app transfer.";
            uint8_t failure[64] = { 0x03, 0xF3 }; // 1011
            const size_t reasonSize = strlen(reason);
            memcpy(failure + 2, reason, reasonSize);
            httpd_ws_frame_t closeFrame = {};
            closeFrame.type = HTTPD_WS_TYPE_CLOSE;
            closeFrame.payload = failure;
            closeFrame.len = 2 + reasonSize;
            httpd_ws_send_frame_async(transfer->server, transfer->socket, &closeFrame);
        }
        httpd_sess_trigger_close(transfer->server, transfer->socket);
        transfer->Release();
    }

    static esp_err_t Start(httpd_req_t* req, const uint8_t* data, size_t length, bool gzip,
        bool chunks = false, size_t resumeOffset = 0, const char* bundleId = "")
    {
        if (length == 0 || (gzip && !IsSupportedGzip(data, length)))
        {
            // The loader displays an error for an absent application asset.
            uint8_t unavailable[] = { 0x03, 0xF3 }; // 1011
            httpd_ws_frame_t frame = {};
            frame.type = HTTPD_WS_TYPE_CLOSE;
            frame.payload = unavailable;
            frame.len = sizeof(unavailable);
            httpd_ws_send_frame(req, &frame);
            return ESP_FAIL;
        }
        auto* transfer = new (std::nothrow) WebSocketAppTransfer(req, data, length);
        if (transfer == nullptr)
            return ESP_ERR_NO_MEM;
        if (gzip)
        {
            transfer->inflater = new (std::nothrow) Inflater;
            if (transfer->inflater == nullptr)
            {
                delete transfer;
                return ESP_ERR_NO_MEM;
            }
            tinfl_init(&transfer->inflater->decompressor);
            const uint8_t* isize = data + length - 4;
            transfer->inflater->expectedSize = isize[0] | (isize[1] << 8) | (isize[2] << 16) | (size_t(isize[3]) << 24);
            transfer->offset = GZIP_HEADER_SIZE;
            if (chunks && resumeOffset < transfer->inflater->expectedSize)
            {
                transfer->resumeOffset = resumeOffset;
            }
        }

        transfer->chunkMessages = chunks;
        transfer->bundleId = bundleId;
        const esp_err_t sendOverride = httpd_sess_set_send_override(req->handle, transfer->socket, SendAll);
        if (sendOverride != ESP_OK)
        {
            delete transfer;
            return sendOverride;
        }

        req->sess_ctx = transfer;
        req->free_ctx = OnSessionClosed;
        const esp_err_t result = httpd_queue_work(req->handle, SendNextChunk, transfer);
        if (result != ESP_OK)
            transfer->Release();
        return result;
    }

  public:
    // The app on littlefs, as stored (an ASCII app-bundle envelope: chunks may end at any
    // byte). A resume starts at resumeOffset directly.
    static esp_err_t StartFile(httpd_req_t* req, const WebAppStore* app, bool chunks, size_t resumeOffset,
        const char* bundleId)
    {
        auto* transfer = new (std::nothrow) WebSocketAppTransfer(req, nullptr, 0);
        if (transfer == nullptr)
            return ESP_ERR_NO_MEM;
        transfer->fileBuffer = new (std::nothrow) uint8_t[FILE_CHUNK_SIZE];
        if (transfer->fileBuffer == nullptr)
        {
            delete transfer;
            return ESP_ERR_NO_MEM;
        }
        transfer->store = app;
        transfer->generation = app->Generation();
        transfer->fileSize = app->Size();
        if (chunks && resumeOffset < transfer->fileSize)
        {
            transfer->resumeOffset = resumeOffset;
            transfer->offset = resumeOffset;
        }
        transfer->chunkMessages = chunks;
        transfer->bundleId = bundleId;
        const esp_err_t sendOverride = httpd_sess_set_send_override(req->handle, transfer->socket, SendAll);
        if (sendOverride != ESP_OK)
        {
            delete transfer;
            return sendOverride;
        }
        req->sess_ctx = transfer;
        req->free_ctx = OnSessionClosed;
        const esp_err_t result = httpd_queue_work(req->handle, SendNextChunk, transfer);
        if (result != ESP_OK)
            transfer->Release();
        return result;
    }

    // httpd_stop() joins the HTTP task and frees session contexts, but can
    // discard queued work behind its shutdown message. Release those owners
    // only after the task has stopped, when no callback can still use them.
    static void OnServerStopped(httpd_handle_t server)
    {
        auto* transfer = transfers;
        while (transfer != nullptr)
        {
            auto* next = transfer->next;
            if (transfer->server == server)
                transfer->Release();
            transfer = next;
        }
    }

    static esp_err_t Start(httpd_req_t* req, const uint8_t* data, size_t length)
    {
        return Start(req, data, length, false);
    }

    // With chunks enabled, the asset must be an ASCII JSON envelope generated
    // by prebuild_script.py. Otherwise it is one fragmented text message.
    static esp_err_t StartGzip(httpd_req_t* req, const uint8_t* data, size_t length,
        bool chunks = false, size_t resumeOffset = 0, const char* bundleId = "")
    {
        return Start(req, data, length, true, chunks, resumeOffset, bundleId);
    }
};
