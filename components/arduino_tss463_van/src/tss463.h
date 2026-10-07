// Arduino SPI adapter. Existing include path and constructor are preserved.
#ifndef tss463
#define tss463

#include "tss46x_definitions.h"
#include "tss46x_register_structs.h"
#include "tss463_spi.h"

#if defined(ARDUINO) && ARDUINO >= 100
    #include <Arduino.h>
    #include <SPI.h>
#else
    #include "WProgram.h"
#endif

class Tss463 : public Tss463Spi
{
private:
    SPIClass* _spiInstance;
    uint8_t _csPin;
    bool begin_spi_transaction() override;
    void end_spi_transaction() override;
    uint8_t spi_transfer(uint8_t data) override;
    void delay_us(uint32_t duration) override;

public:
    Tss463(uint8_t csPin, SPIClass* spiInstance);
};

#endif
