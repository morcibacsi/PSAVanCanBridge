#include "OtaUpdateEndpoint.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include "esp_ota_ops.h"
#include "esp_image_format.h"
#include <cstdio>
#include <cstdlib>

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
            uint16_t expected_chip_id;
            #if CONFIG_IDF_TARGET_ESP32C6
                expected_chip_id = ESP_CHIP_ID_ESP32C6;
            #elif CONFIG_IDF_TARGET_ESP32
                expected_chip_id = ESP_CHIP_ID_ESP32;
            #elif CONFIG_IDF_TARGET_ESP32C3
                expected_chip_id = ESP_CHIP_ID_ESP32C3;
            #endif

            esp_image_header_t *header = (esp_image_header_t *)buf;

            if (header->magic != ESP_IMAGE_HEADER_MAGIC || header->chip_id != expected_chip_id)
            {
                printf("Validation failed! Magic: %02X, Chip ID: %d\n", header->magic, header->chip_id);
                httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid firmware architecture");
                free(buf);
                // We return ESP_OK here to tell the server the handler is done,
                // but the 400 error was already sent.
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
