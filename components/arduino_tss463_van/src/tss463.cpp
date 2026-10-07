#include "tss463.h"

Tss463::Tss463(uint8_t csPin, SPIClass* spiInstance){
    _csPin = csPin;
    _spiInstance = spiInstance;
    pinMode(_csPin, OUTPUT);
    digitalWrite(_csPin, HIGH);
}

// Timing gaps below assume an 8 MHz controller XTAL, independent of SPI SCLK.
bool Tss463::begin_spi_transaction(){
    _spiInstance->beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE3));
    digitalWrite(_csPin, LOW);
    return true;
}

void Tss463::end_spi_transaction(){
    digitalWrite(_csPin, HIGH);
    _spiInstance->endTransaction();
}

uint8_t Tss463::spi_transfer(uint8_t data){
    return _spiInstance->transfer(data);
}


void Tss463::delay_us(uint32_t duration){
    delayMicroseconds(duration);
}
