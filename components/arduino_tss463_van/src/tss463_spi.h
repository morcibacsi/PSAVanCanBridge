// Platform-independent TSS463C Motorola framing, synchronization and timing.
#ifndef TSS463_SPI_H
#define TSS463_SPI_H

#include "itss46x.h"

class Tss463Spi : public ITss46x
{
private:
    enum {
        kMotorolaMode = 0x00,
        kWrite = 0xE0,
        kRead = 0x60,
        kAddressAnswer = 0xAA,
        kCommandAnswer = 0x55
    };
    int error = 0;
    void motorolla_mode();

protected:
    // Acquire bus before asserting SS; release SS before releasing bus.
    // A failed begin must leave SS inactive and the bus released.
    virtual bool begin_spi_transaction() = 0;
    virtual void end_spi_transaction() = 0;
    virtual uint8_t spi_transfer(uint8_t data) = 0;
    virtual void delay_us(uint32_t duration) = 0;

public:
    virtual ~Tss463Spi() = default;
    void init() override;
    void register_set(uint8_t address, uint8_t value) override;
    void registers_set(uint8_t address, const uint8_t values[], uint8_t count) override;
    uint8_t register_get(uint8_t address) override;
    uint8_t registers_get(uint8_t address, volatile uint8_t values[], uint8_t count) override;
    int synchronization_errors() const { return error; }
};

#endif
