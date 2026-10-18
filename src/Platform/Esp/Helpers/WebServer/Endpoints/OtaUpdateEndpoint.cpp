#include "OtaUpdateEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include "Helpers/FirmwareImage.hpp"
#include "esp_ota_ops.h"
#include "esp_image_format.h"
#include <cstdio>
#include <cstdlib>

#if CONFIG_IDF_TARGET_ESP32C6
static_assert(FirmwareImage::RUNNING_CHIP_ID == ESP_CHIP_ID_ESP32C6, "Chip ID mismatch");
#elif CONFIG_IDF_TARGET_ESP32
static_assert(FirmwareImage::RUNNING_CHIP_ID == ESP_CHIP_ID_ESP32, "Chip ID mismatch");
#elif CONFIG_IDF_TARGET_ESP32C3
static_assert(FirmwareImage::RUNNING_CHIP_ID == ESP_CHIP_ID_ESP32C3, "Chip ID mismatch");
#endif

#ifndef MIN
# define MIN(a,b) ((a) < (b) ? (a) : (b))
#endif

const HttpRoute* OtaUpdateEndpoint::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/update", HTTP_POST, &DispatchToGroup<OtaUpdateEndpoint, &OtaUpdateEndpoint::PostUpdate> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t OtaUpdateEndpoint::PostUpdate(httpd_req_t *req)
{
    esp_ota_handle_t update_handle = 0;
    const esp_partition_t *update_partition = esp_ota_get_next_update_partition(NULL);

    if (update_partition == NULL) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "No OTA partition found");
        return ESP_FAIL;
    }

    int remaining = req->content_len;
    char *buf = (char*)malloc(1024);
    if (!buf) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
        return ESP_FAIL;
    }

    bool is_first_chunk = true;
    bool ota_begun = false;

    while (remaining > 0)
    {
        int recv_len = httpd_req_recv(req, buf, MIN(remaining, 1024));
        if (recv_len <= 0) {
            if (ota_begun)
                esp_ota_abort(update_handle);
            free(buf);
            // URI handlers share one HTTP task. An interrupted upload must
            // release it instead of retrying socket timeouts indefinitely.
            if (recv_len == HTTPD_SOCK_ERR_TIMEOUT)
                httpd_resp_send_408(req);
            return ESP_FAIL;
        }

        if (is_first_chunk)
        {
            esp_image_header_t *header = (esp_image_header_t *)buf;
            char problem[96] = {};

            if (recv_len < (int)sizeof(esp_image_header_t) || header->magic != FirmwareImage::MAGIC)
            {
                snprintf(problem, sizeof(problem), "This file is not a firmware image.");
            }
            else if (header->chip_id != FirmwareImage::RUNNING_CHIP_ID)
            {
                snprintf(problem, sizeof(problem), "This firmware is for %s, but this bridge is %s.",
                    FirmwareImage::ChipName(header->chip_id), FirmwareImage::ChipName(FirmwareImage::RUNNING_CHIP_ID));
            }

            if (problem[0] != '\0')
            {
                printf("Firmware update refused: %s\n", problem);
                // Read the rest of the upload before answering: a browser that is
                // still sending reports a reset connection instead of the reply.
                remaining -= recv_len;
                while (remaining > 0)
                {
                    const int skipped = httpd_req_recv(req, buf, MIN(remaining, 1024));
                    if (skipped <= 0)
                    {
                        free(buf);
                        if (skipped == HTTPD_SOCK_ERR_TIMEOUT)
                            httpd_resp_send_408(req);
                        return ESP_FAIL;
                    }
                    remaining -= skipped;
                }
                free(buf);
                httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, problem);
                // The handler is done; the 400 reply was sent.
                return ESP_OK;
            }

            // ONLY start OTA after we are sure the header is correct
            esp_err_t err = esp_ota_begin(update_partition, OTA_WITH_SEQUENTIAL_WRITES, &update_handle);
            if (err != ESP_OK)
            {
                httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "OTA begin failed");
                free(buf);
                return ESP_FAIL;
            }
            ota_begun = true;
            is_first_chunk = false;
        }

        esp_ota_write(update_handle, (const void *)buf, recv_len);
        remaining -= recv_len;
    }

    free(buf);

    if (esp_ota_end(update_handle) != ESP_OK || esp_ota_set_boot_partition(update_partition) != ESP_OK)
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "OTA Finalization failed");
        return ESP_FAIL;
    }

    httpd_resp_sendstr(req, "Update successful, rebooting...");
    HttpUtils::RestartAfterResponse(2000);
    return ESP_OK;
}
