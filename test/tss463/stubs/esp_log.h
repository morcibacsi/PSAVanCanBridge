#pragma once
#include <cstdio>
#define ESP_LOGE(tag, ...) do { (void)(tag); std::printf(__VA_ARGS__); std::puts(""); } while (0)
#define ESP_LOGW(tag, ...) ESP_LOGE(tag, __VA_ARGS__)
