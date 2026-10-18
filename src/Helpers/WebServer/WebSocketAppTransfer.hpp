#pragma once

#include "esp_http_server.h"
#include "miniz.h"
#include <cstddef>
#include <cstdint>
#include <new>

// All state and callbacks belong to the HTTP task, never a protocol task.
class WebSocketAppTransfer
{
  public:
    // Gzip assets must be compressed with a deflate window no larger than this
    // (APP_BUNDLE_WINDOW_BITS in scripts/prebuild_script.py).
    static constexpr size_t WINDOW_SIZE = 8 * 1024;

  private:
    static constexpr size_t CHUNK_SIZE = 64 * 1024;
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
    bool firstFrame = true;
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
        if (transfer->inflater == nullptr)
            transfer->NextPlainPayload(payload, size, final);
        else if (!transfer->NextInflatedPayload(payload, size, final))
            result = ESP_FAIL; // Corrupt asset: close without completing the message.

        if (result == ESP_OK)
        {
            httpd_ws_frame_t frame = {};
            frame.type = transfer->firstFrame ? HTTPD_WS_TYPE_TEXT : HTTPD_WS_TYPE_CONTINUE;
            frame.payload = const_cast<uint8_t*>(payload);
            frame.len = size;
            frame.fragmented = true;
            frame.final = final;
            // Flash-backed bytes stay valid for the lifetime of the server. The
            // inflate window is reused only after this synchronous send returns.
            result = httpd_ws_send_frame_async(transfer->server, transfer->socket, &frame);
            transfer->firstFrame = false;
        }
        if (result == ESP_OK && !final)
        {
            // Yield to the HTTP loop between fragments so diagnostics and other
            // requests can run. No 64 KiB heap or task-stack buffer is needed.
            result = httpd_queue_work(transfer->server, SendNextChunk, transfer);
            if (result == ESP_OK)
                return;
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
        httpd_sess_trigger_close(transfer->server, transfer->socket);
        transfer->Release();
    }

    static esp_err_t Start(httpd_req_t* req, const uint8_t* data, size_t length, bool gzip)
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
        }

        req->sess_ctx = transfer;
        req->free_ctx = OnSessionClosed;
        const esp_err_t result = httpd_queue_work(req->handle, SendNextChunk, transfer);
        if (result != ESP_OK)
            transfer->Release();
        return result;
    }

  public:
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

    // Streams a gzip asset as one text message, inflating it with the ROM tinfl.
    static esp_err_t StartGzip(httpd_req_t* req, const uint8_t* data, size_t length)
    {
        return Start(req, data, length, true);
    }
};
