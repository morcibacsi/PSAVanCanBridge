#include "Helpers/NacUrl/NacUrl.hpp"
#include <cstdio>
#include <cstring>

namespace NacUrl
{
namespace
{
    constexpr char BRIDGE_URL_PREFIX[] = "data:text/html,<body onclick=new(WebSocket)('ws://0x";
    constexpr char BRIDGE_URL_SUFFIX[] = "').onmessage=function(e){eval(e.data)}>";
    constexpr size_t PREFIX_LENGTH = sizeof(BRIDGE_URL_PREFIX) - 1;
    constexpr size_t SUFFIX_LENGTH = sizeof(BRIDGE_URL_SUFFIX) - 1;
    constexpr size_t BRIDGE_URL_LENGTH = PREFIX_LENGTH + 8 + SUFFIX_LENGTH;
    static_assert(BRIDGE_URL_LENGTH == 99, "The bridge URL must fit URL_PSA");

    // The loader bootstrap runs on load, sets the bridge host in global H and
    // evaluates the loader stored in System.Settings key 'L'. Keep it byte for
    // byte equal to the webapp builder in app/src/setup/nacUrl.js.
    constexpr char LOADER_URL_PREFIX[] = "data:text/html,<body onload=H='0x";
    constexpr char LOADER_URL_SUFFIX[] = "';eval(System.Settings.Value('L'))>";
    constexpr size_t LOADER_PREFIX_LENGTH = sizeof(LOADER_URL_PREFIX) - 1;
    constexpr size_t LOADER_SUFFIX_LENGTH = sizeof(LOADER_URL_SUFFIX) - 1;
    constexpr size_t LOADER_URL_LENGTH = LOADER_PREFIX_LENGTH + 8 + LOADER_SUFFIX_LENGTH;
    static_assert(LOADER_URL_LENGTH == 76, "The loader bootstrap length changed; update the webapp too");
    static_assert(LOADER_URL_LENGTH <= URL_FIELD_LENGTH, "The loader bootstrap must fit URL_PSA");

    constexpr UdsStep READ_STEPS[] =
    {
        { UdsOp::Select, NAC_TX_ID, NAC_RX_ID },
        { UdsOp::Session, 0x03 },
        { UdsOp::ReadZone, URL_ZONE_ID, URL_ZONE_LENGTH },
        { UdsOp::Close },
    };

    constexpr UdsStep WRITE_STEPS[] =
    {
        { UdsOp::Select, NAC_TX_ID, NAC_RX_ID },
        { UdsOp::Session, 0x03 },
        { UdsOp::Unlock, 0x03 },
        { UdsOp::ReadZone, URL_ZONE_ID, URL_ZONE_LENGTH },
        { UdsOp::Patch, URL_PSA_OFFSET, URL_FIELD_LENGTH, URL_PADDING },
        { UdsOp::WriteZone, URL_ZONE_ID },
        { UdsOp::VerifyZone, URL_ZONE_ID },
        { UdsOp::Traceability },
        { UdsOp::Close },
    };

    constexpr UdsStep RESTART_STEPS[] =
    {
        { UdsOp::Select, NAC_TX_ID, NAC_RX_ID },
        { UdsOp::Session, 0x03 },
        { UdsOp::Reset, 0x03 },
    };

    int HexValue(char c)
    {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    }

    // Decodes the eight hex digits of the host at hex into ip. Returns false
    // when any digit is not hexadecimal.
    bool DecodeHostIp(const uint8_t* hex, uint8_t ip[4])
    {
        for (size_t i = 0; i < 4; i++)
        {
            const int high = HexValue(static_cast<char>(hex[2 * i]));
            const int low = HexValue(static_cast<char>(hex[2 * i + 1]));
            if (high < 0 || low < 0)
            {
                return false;
            }
            ip[i] = static_cast<uint8_t>((high << 4) | low);
        }
        return true;
    }
}

const UdsScript ReadScript = { READ_STEPS, sizeof(READ_STEPS) / sizeof(READ_STEPS[0]), NAC_UNLOCK_KEY };
const UdsScript WriteScript = { WRITE_STEPS, sizeof(WRITE_STEPS) / sizeof(WRITE_STEPS[0]), NAC_UNLOCK_KEY };
const UdsScript RestartScript = { RESTART_STEPS, sizeof(RESTART_STEPS) / sizeof(RESTART_STEPS[0]), NAC_UNLOCK_KEY };

size_t BuildBridgeUrl(const uint8_t ip[4], char* out, size_t outSize)
{
    if (out == nullptr || outSize < BRIDGE_URL_LENGTH + 1)
    {
        return 0;
    }
    const int written = snprintf(out, outSize, "%s%02x%02x%02x%02x%s",
        BRIDGE_URL_PREFIX, ip[0], ip[1], ip[2], ip[3], BRIDGE_URL_SUFFIX);
    return written < 0 ? 0 : static_cast<size_t>(written);
}

size_t BuildLoaderUrl(const uint8_t ip[4], char* out, size_t outSize)
{
    if (out == nullptr || outSize < LOADER_URL_LENGTH + 1)
    {
        return 0;
    }
    const int written = snprintf(out, outSize, "%s%02x%02x%02x%02x%s",
        LOADER_URL_PREFIX, ip[0], ip[1], ip[2], ip[3], LOADER_URL_SUFFIX);
    return written < 0 ? 0 : static_cast<size_t>(written);
}

bool ParseIpv4(const char* text, uint8_t ip[4])
{
    if (text == nullptr)
    {
        return false;
    }
    const char* p = text;
    for (int part = 0; part < 4; part++)
    {
        if (*p < '0' || *p > '9')
        {
            return false;
        }
        unsigned value = 0;
        int digits = 0;
        const char* start = p;
        while (*p >= '0' && *p <= '9')
        {
            value = value * 10 + static_cast<unsigned>(*p - '0');
            digits++;
            p++;
            if (digits > 3)
            {
                return false;
            }
        }
        if (value > 255 || (digits > 1 && *start == '0'))
        {
            return false;
        }
        ip[part] = static_cast<uint8_t>(value);
        if (part < 3)
        {
            if (*p != '.')
            {
                return false;
            }
            p++;
        }
    }
    return *p == '\0';
}

Kind Classify(const uint8_t* field, size_t length, char text[URL_FIELD_LENGTH + 1], uint8_t ip[4])
{
    if (length > URL_FIELD_LENGTH)
    {
        length = URL_FIELD_LENGTH;
    }
    while (length > 0 && field[length - 1] == URL_PADDING)
    {
        length--;
    }
    for (size_t i = 0; i < length; i++)
    {
        const uint8_t c = field[i];
        text[i] = (c >= 0x20 && c < 0x7F) ? static_cast<char>(c) : '?';
    }
    text[length] = '\0';

    if (length == sizeof(FACTORY_URL) - 1 && memcmp(field, FACTORY_URL, length) == 0)
    {
        return Kind::Factory;
    }
    if (length == BRIDGE_URL_LENGTH &&
        memcmp(field, BRIDGE_URL_PREFIX, PREFIX_LENGTH) == 0 &&
        memcmp(field + PREFIX_LENGTH + 8, BRIDGE_URL_SUFFIX, SUFFIX_LENGTH) == 0)
    {
        uint8_t decoded[4];
        if (!DecodeHostIp(field + PREFIX_LENGTH, decoded))
        {
            return Kind::Other;
        }
        memcpy(ip, decoded, sizeof(decoded));
        return Kind::Bridge;
    }
    if (length == LOADER_URL_LENGTH &&
        memcmp(field, LOADER_URL_PREFIX, LOADER_PREFIX_LENGTH) == 0 &&
        memcmp(field + LOADER_PREFIX_LENGTH + 8, LOADER_URL_SUFFIX, LOADER_SUFFIX_LENGTH) == 0)
    {
        uint8_t decoded[4];
        if (!DecodeHostIp(field + LOADER_PREFIX_LENGTH, decoded))
        {
            return Kind::Other;
        }
        memcpy(ip, decoded, sizeof(decoded));
        return Kind::Loader;
    }
    return Kind::Other;
}

const char* KindName(Kind kind)
{
    switch (kind)
    {
        case Kind::Bridge: return "bridge";
        case Kind::Factory: return "factory";
        case Kind::Loader: return "loader";
        default: return "other";
    }
}
}
