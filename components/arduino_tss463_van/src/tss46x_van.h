// tss46x_van.h

#ifndef _TSS46x_VAN_h
#define _TSS46x_VAN_h

#include "tss46x_definitions.h"
#include "tss46x_register_structs.h"
#include "itss46x.h"

struct ChannelSetup {
    uint8_t MessageLengthAndStatusRegisterValue;
    uint8_t MemoryLocation;
    uint8_t PayloadCapacity;
    uint8_t BufferSize;
    uint8_t Command;
    uint8_t DisableAck;
    uint16_t Identifier;
    uint16_t IdentifierMask;
    uint8_t Payload[30];
    bool HasPayload;
    bool IsConfigured;
};

enum VAN_SPEED {
    VAN_62K5BPS,
    VAN_125KBPS,
};

class TSS46X_VAN
{
private:
    struct ChannelConfiguration {
        uint8_t rnw;
        uint8_t rtr;
        uint8_t rak;
        uint8_t drak;
        uint8_t chTx;
        uint8_t chRx;
    };

    enum {
        TSS463C_RAM_SIZE_IN_BYTES = 128,
        TSS463C_MAX_PAYLOAD_SIZE = 30,
        IDLE_STATUS_POLL_LIMIT = 1000
    };

    // interface of the hardware layer
    ITss46x* _sender;

    ChannelSetup channels[14];

    uint8_t _lineControl;
    bool _isInitialized;
    void tss_init();
    void setup_channel(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t command, uint8_t messagePointer, uint8_t lengthAndStatus);
    bool configure_channel(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, const ChannelConfiguration& configuration);
    bool calculate_message_ram_layout(uint8_t changedChannelId, const ChannelSetup& changedChannel, uint8_t memoryLocations[]) const;
    bool apply_channel_configuration(uint8_t channelId, const ChannelSetup& channel, const uint8_t memoryLocations[]);
    bool enter_idle_mode();
    void program_all_channels();
    void program_channel(uint8_t channelId);
    void write_disabled_channel(uint8_t channelId);
    void clear_channel_setup(ChannelSetup& channel);
    bool is_valid_channel(uint8_t channelId, uint16_t identifier);
public:

    TSS46X_VAN(ITss46x* sender, VAN_SPEED vanSpeed);
    bool set_channel_for_transmit_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength, uint8_t ack);
    bool set_channel_for_transmit_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, uint8_t ack);
    bool set_channel_for_receive_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength, uint8_t setAck);
    bool set_channel_for_receive_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength, uint8_t setAck);
    bool set_channel_for_reply_request_message_without_transmission(uint8_t channelId, uint16_t identifier, uint8_t messageLength);
    bool set_channel_for_reply_request_message_without_transmission(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength);
    bool set_channel_for_reply_request_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength, uint8_t requireAck);
    bool set_channel_for_reply_request_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength, uint8_t requireAck);
    bool set_channel_for_immediate_reply_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength);
    bool set_channel_for_immediate_reply_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength);
    bool set_channel_for_deferred_reply_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength, uint8_t setAck);
    bool set_channel_for_deferred_reply_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, uint8_t setAck);
    bool set_channel_for_reply_request_detection_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength);
    bool set_channel_for_reply_request_detection_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength);
    bool reactivate_channel(uint8_t channelId);
    void reset_channels();
    MessageLengthAndStatusRegister message_available(uint8_t channelId);
    void read_message(uint8_t channelId, uint8_t*length, uint8_t buffer[]);
    // Returns raw IDTR (0..15); only 0..13 are valid channel numbers.
    uint8_t get_last_channel();
    void set_value_in_channel(uint8_t channelId, uint8_t index0, uint8_t value);
    void begin();
    void disable_channel(uint8_t channelId);
};
#endif
