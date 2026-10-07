#pragma once

#define BOARD_SPI_INSTANCE SPI2_HOST
#define BOARD_SCK_PIN 25
#define BOARD_MISO_PIN 5
#define BOARD_MOSI_PIN 33
#define BOARD_CS_PIN 32

#define BOARD_CAN1_RX_PIN 18
#define BOARD_CAN1_TX_PIN 15

#define BOARD_CAN2_RX_PIN 21 // VAN transceiver RX -> RMT
#define BOARD_CAN2_TX_PIN 32

#define BOARD_SDA_PIN 16
#define BOARD_SCL_PIN 17

#define BOARD_LED_PIN 2
#define CAN_TRANSCEIVER_CONTROL_ENABLED 0
#define CAN_SLEEP_GPIO 8
#define CAN_WAKE_GPIO 3

#define BOARD_SECOND_CAN_TYPE 4 // 1 - built-in, 2 - MCP2515, 3 - ULP-VAN, 4 - TSS463
#define BOARD_PROTOCOL_TYPES 1 // 1 - VAN-CAN, 2 - CAN-CAN, 3 - VAN-CAN + CAN-CAN
#define BOARD_SUPPORTED_SOURCE_PROTOCOLS      { static_cast<uint8_t>(ProtocolType::AEE2001) }
#define BOARD_SUPPORTED_DESTINATION_PROTOCOLS { static_cast<uint8_t>(ProtocolType::AEE2004), static_cast<uint8_t>(ProtocolType::AEE2010) }
