#include "WebAppEndpoints.hpp"
#include "Helpers/FirmwareImage.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>

const HttpRoute* WebAppEndpoints::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/webapp", HTTP_POST, &DispatchToGroup<WebAppEndpoints, &WebAppEndpoints::PostWebApp> },
        { "/api/version", HTTP_GET, &DispatchToGroup<WebAppEndpoints, &WebAppEndpoints::GetVersion> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t WebAppEndpoints::GetVersion(httpd_req_t* req)
{
    char body[320];
    snprintf(body, sizeof body,
        "{\"ok\":true,\"firmware\":\"%s\",\"chip\":\"%s\",\"api\":%d,"
        "\"app\":{\"installed\":%s,\"id\":\"%s\",\"size\":%u}}",
        _carState->Version, FirmwareImage::ChipName(FirmwareImage::RUNNING_CHIP_ID), API_VERSION,
        _app->Installed() ? "true" : "false", _app->Id(), unsigned(_app->Size()));
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    httpd_resp_set_hdr(req, "Connection", "close");
    return httpd_resp_sendstr(req, body);
}

esp_err_t WebAppEndpoints::PostWebApp(httpd_req_t* req)
{
    char query[128] = "";
    char sha[72] = "";
    if (httpd_req_get_url_query_str(req, query, sizeof query) == ESP_OK)
    {
        httpd_query_key_value(query, "sha256", sha, sizeof sha);
    }
    size_t remaining = req->content_len;
    const char* problem = _app->BeginUpload(remaining, sha);
    uint8_t* buffer = static_cast<uint8_t*>(malloc(1024));
    if (buffer == nullptr)
    {
        _app->AbortUpload();
        return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
    }
    // Read the whole body even after a problem: a browser that is still sending
    // reports a reset connection instead of the answer.
    while (remaining > 0)
    {
        const int got = httpd_req_recv(req, reinterpret_cast<char*>(buffer), remaining < 1024 ? remaining : 1024);
        if (got <= 0)
        {
            _app->AbortUpload();
            free(buffer);
            // URI handlers share one HTTP task: release it instead of retrying timeouts.
            if (got == HTTPD_SOCK_ERR_TIMEOUT)
                httpd_resp_send_408(req);
            return ESP_FAIL;
        }
        if (problem == nullptr)
        {
            problem = _app->Write(buffer, size_t(got));
        }
        remaining -= size_t(got);
    }
    free(buffer);
    if (problem == nullptr)
    {
        problem = _app->FinishUpload();
    }
    else
    {
        _app->AbortUpload();
    }
    if (problem != nullptr)
    {
        printf("Web app upload refused: %s\n", problem);
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, problem) == ESP_OK ? ESP_OK : ESP_FAIL;
    }
    printf("Web app installed: %s (%u bytes)\n", _app->Id(), unsigned(_app->Size()));
    char body[96];
    snprintf(body, sizeof body, "{\"ok\":true,\"id\":\"%s\",\"size\":%u}", _app->Id(), unsigned(_app->Size()));
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Connection", "close");
    return httpd_resp_sendstr(req, body);
}
