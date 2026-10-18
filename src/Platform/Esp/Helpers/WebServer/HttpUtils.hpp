#pragma once

#include "esp_http_server.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "cJSON.h"
#include <cstdint>
#include <cstdlib>
#include <cstring>

// Request/response helpers shared by the HTTP endpoint handlers.
// On failure the Receive* helpers have already sent the error response.
namespace HttpUtils
{
    // Body limit for requests that carry a few JSON numbers.
    constexpr size_t MAX_SMALL_JSON_BODY_LENGTH = 100;

    // Gives the client time to receive the response, then restarts.
    inline void RestartAfterResponse(uint32_t delayMs = 1000)
    {
        vTaskDelay(pdMS_TO_TICKS(delayMs));
        esp_restart();
    }

    inline char* ReceiveRequestBody(httpd_req_t* req, size_t maxContentLength)
    {
        if (req->content_len > maxContentLength)
        {
            httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Content too large");
            return nullptr;
        }

        char* content = static_cast<char*>(malloc(req->content_len + 1));
        if (content == nullptr)
        {
            httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
            return nullptr;
        }

        size_t received = 0;
        while (received < req->content_len)
        {
            const int ret = httpd_req_recv(req, content + received, req->content_len - received);
            if (ret <= 0)
            {
                if (ret == HTTPD_SOCK_ERR_TIMEOUT)
                {
                    httpd_resp_send_408(req);
                }
                free(content);
                return nullptr;
            }
            received += ret;
        }

        content[received] = '\0';
        return content;
    }

    inline cJSON* ReceiveJsonBody(httpd_req_t* req, size_t maxContentLength)
    {
        char* content = ReceiveRequestBody(req, maxContentLength);
        if (content == nullptr)
        {
            return nullptr;
        }

        cJSON* root = cJSON_Parse(content);
        free(content);

        if (root == nullptr)
        {
            httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid JSON");
        }
        return root;
    }

    inline esp_err_t SendOkResponse(httpd_req_t* req, const char* message)
    {
        httpd_resp_set_hdr(req, "Connection", "close");
        httpd_resp_set_status(req, "200 OK");
        return httpd_resp_sendstr(req, message);
    }

    // Sends an already serialized JSON document.
    inline esp_err_t SendJsonText(httpd_req_t* req, const char* text, size_t length, bool closeConnection = true)
    {
        httpd_resp_set_type(req, "application/json");
        if (closeConnection)
        {
            httpd_resp_set_hdr(req, "Connection", "close");
        }
        return httpd_resp_send(req, text, length);
    }

    inline esp_err_t SendJson(httpd_req_t* req, const cJSON* json, bool closeConnection = true)
    {
        char* text = cJSON_Print(json);
        if (text == nullptr)
        {
            return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
        }

        const esp_err_t result = SendJsonText(req, text, strlen(text), closeConnection);
        cJSON_free(text);
        return result;
    }

    inline esp_err_t SendCorsPreflight(httpd_req_t* req)
    {
        httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
        httpd_resp_set_hdr(req, "Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        httpd_resp_set_hdr(req, "Access-Control-Allow-Headers", "Content-Type");
        httpd_resp_set_hdr(req, "Connection", "close");
        return httpd_resp_send(req, NULL, 0);
    }
}
