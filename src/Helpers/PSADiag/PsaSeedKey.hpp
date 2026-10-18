#pragma once

#include <cstdint>

// PSA security access: computes the unlock response for a seed (challenge)
// with the ECU's unlock key.
uint32_t compute_response(uint16_t pin, uint32_t chg);
