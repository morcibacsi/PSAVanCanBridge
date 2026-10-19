#pragma once

#include <cstddef>
#include <cstdint>
#include "Protocol/Uds/UdsScriptRunner.hpp"

// NAC zone 0110: URL_ACCUEIL (bytes 0..99), URL_PSA (100..199) and URL_PROXI
// (200..299), ASCII padded with spaces. Only URL_PSA is changed.
namespace NacUrl
{
    constexpr uint16_t NAC_TX_ID = 0x764;
    constexpr uint16_t NAC_RX_ID = 0x664;
    constexpr uint16_t NAC_UNLOCK_KEY = 0xD91C;
    constexpr uint16_t URL_ZONE_ID = 0x0110;
    constexpr size_t URL_ZONE_LENGTH = 300;
    constexpr size_t URL_PSA_OFFSET = 100;
    constexpr size_t URL_FIELD_LENGTH = 100;
    constexpr uint8_t URL_PADDING = 0x20;

    constexpr char FACTORY_URL[] = "file:///usr/share/brw/local/index.html";

    enum class Kind : uint8_t { Bridge, Factory, Loader, Other };

    // Writes the page that opens a WebSocket to ws://0x<ip>/ and evaluates
    // what it receives (99 characters) and a terminating zero. Returns the length.
    size_t BuildBridgeUrl(const uint8_t ip[4], char* out, size_t outSize);

    // Writes the loader bootstrap: a start-up page that sets the bridge host in
    // global H and evaluates the loader stored in the NAC's System.Settings key
    // 'L' (the loader shows a Loading screen and connects to ws://0x<ip>/ itself).
    // 76 characters plus a terminating zero. Returns the length.
    size_t BuildLoaderUrl(const uint8_t ip[4], char* out, size_t outSize);

    // Strict dotted decimal a.b.c.d, each 0..255 without leading zeros.
    bool ParseIpv4(const char* text, uint8_t ip[4]);

    // Classifies a URL_PSA field (trailing spaces ignored). text receives the
    // trimmed field with non-printable bytes replaced by '?'; ip is set for Bridge.
    Kind Classify(const uint8_t* field, size_t length, char text[URL_FIELD_LENGTH + 1], uint8_t ip[4]);

    const char* KindName(Kind kind);

    extern const UdsScript ReadScript;    // 10 03, 22 0110, close
    extern const UdsScript WriteScript;   // unlock, read, patch URL_PSA, write, verify, traceability, close
    extern const UdsScript RestartScript; // 10 03, 11 03
}
