#include "Helpers/PSADiag/PsaSeedKey.hpp"

static int16_t transform(uint8_t data_msb, uint8_t data_lsb, uint8_t sec[])
{
	int16_t data = (data_msb << 8) | data_lsb;
	int32_t result = ((data % sec[0]) * sec[2]) - ((data / sec[0]) * sec[1]);
	if (result < 0)
		result += (sec[0] * sec[2]) + sec[1];
	return result;
}

uint32_t compute_response(uint16_t pin, uint32_t chg)
{
    uint8_t sec_1[3] = {0xB2, 0x3F, 0xAA};
    uint8_t sec_2[3] = {0xB1, 0x02, 0xAB};

    long res_msb = transform((pin >> 8), (pin & 0xFF), sec_1) | transform(((chg >> 24) & 0xFF), (chg & 0xFF), sec_2);
    long res_lsb = transform(((chg >> 16) & 0xFF), ((chg >> 8) & 0xFF), sec_1) | transform((res_msb >> 8), (res_msb & 0xFF), sec_2);
    return (res_msb << 16) | res_lsb;
}
