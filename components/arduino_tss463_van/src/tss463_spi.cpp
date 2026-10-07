#include "tss463_spi.h"

void Tss463Spi::motorolla_mode(){
    uint8_t value;

    //The first two bytes to be sent by the master (CPU) are called "Initialization Sequence":
    //This sequence provides a proper asynchronous RESET in the TSS463AA and it selects the Motorola SPI, Intel SPI or the SCI serial mode.
    //Two 0x00 will cause an internal RESET and assert the Motorola SPI mode

    if (!begin_spi_transaction()) { return; }

    delay_us(1); // >= 4 XTAL periods.
    value = spi_transfer(kMotorolaMode);
    if (value != kAddressAnswer)
        error++;
    delay_us(2); // >= 8 XTAL periods.
    value = spi_transfer(kMotorolaMode);
    if (value != kCommandAnswer)
        error++;
    delay_us(2); // >= 12 XTAL periods before releasing SS.

    end_spi_transaction();
}

void Tss463Spi::init() {
    error = 0;

    motorolla_mode();

    delay_us(3); // >= 12 XTAL periods.
}

void Tss463Spi::register_set(uint8_t address, uint8_t value) {
    uint8_t res = 0;

    if (!begin_spi_transaction()) { return; }

    delay_us(1); // >= 4 XTAL periods.

    //At the beginning of a transmission over the serial interface, the first byte is the address of the TSS463C register to be accessed
    res = spi_transfer(address);
    if (res != kAddressAnswer)
        error++;
    delay_us(2); // >= 8 XTAL periods.

    //The next byte transmitted is the control byte that determines the direction of the communication
    res = spi_transfer(kWrite);
    if (res != kCommandAnswer)
        error++;
    delay_us(4); // >= 15 XTAL periods.

    spi_transfer(value);
    delay_us(3); // >= 12 XTAL periods.

    end_spi_transaction();
}

void Tss463Spi::registers_set(uint8_t address, const uint8_t values[], uint8_t count) {
    uint8_t i;
    uint8_t res = 0;

    if (!begin_spi_transaction()) { return; }

    delay_us(1); // >= 4 XTAL periods.

    //At the beginning of a transmission over the serial interface, the first byte is the address of the TSS463C register to be accessed
    res = spi_transfer(address);
    if (res != kAddressAnswer)
        error++;
    delay_us(2); // >= 8 XTAL periods.

    //The next byte transmitted is the control byte that determines the direction of the communication
    res = spi_transfer(kWrite);
    if (res != kCommandAnswer)
        error++;
    delay_us(4); // >= 15 XTAL periods.

    for (i = 0; i < count; i++)
    {
        spi_transfer(values[i]);
        delay_us(3); // >= 12 XTAL periods.
    }

    end_spi_transaction();
}

uint8_t Tss463Spi::register_get(uint8_t address) {
    uint8_t value;

    if (!begin_spi_transaction()) { return 0; }

    delay_us(1); // >= 4 XTAL periods.

    //At the beginning of a transmission over the serial interface, the first byte is the address of the TSS463C register to be accessed
    value = spi_transfer(address);
    if (value != kAddressAnswer)
        error++;
    delay_us(2); // >= 8 XTAL periods.

    //The next byte transmitted is the control byte that determines the direction of the communication
    value = spi_transfer(kRead);
    if (value != kCommandAnswer)
        error++;
    delay_us(4); // >= 15 XTAL periods.

    //When the master (CPU) conducts a read, it sends an address byte, a control byte and dummy characters (0xFF for instance) on its MOSI line
    value = spi_transfer(0xFF);
    delay_us(3); // >= 12 XTAL periods.

    end_spi_transaction();

    return value;
}

uint8_t Tss463Spi::registers_get(uint8_t address, volatile uint8_t values[], uint8_t count) {
    uint8_t value;

    if (!begin_spi_transaction()) { return 0; }

    delay_us(1); // >= 4 XTAL periods.

    //At the beginning of a transmission over the serial interface, the first byte is the address of the TSS463C register to be accessed
    value = spi_transfer(address);
    if (value != kAddressAnswer)
        error++;
    delay_us(2); // >= 8 XTAL periods.

    //The next byte transmitted is the control byte that determines the direction of the communication
    value = spi_transfer(kRead);
    if (value != kCommandAnswer)
        error++;
    delay_us(4); // >= 15 XTAL periods.

    //When the master (CPU) conducts a read, it sends an address byte, a control byte and dummy characters (0xFF for instance) on its MOSI line

    // TSS463 has auto-increment of address-pointer
    for (uint8_t i = 0; i < count; i++)
    {
        values[i] = spi_transfer(0xFF);
        delay_us(3); // >= 12 XTAL periods.
    }

    end_spi_transaction();

    return value;
}
