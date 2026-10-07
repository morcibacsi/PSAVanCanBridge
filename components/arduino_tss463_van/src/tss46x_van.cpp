#include "tss46x_van.h"
#include <string.h>

int ExtractBits(uint16_t value, uint16_t numberOfBits, uint16_t pos)
{
    return (((1 << numberOfBits) - 1) & (value >> (pos - 1)));
}

uint16_t GetIdentifierMaskForLegacyApi(uint16_t identifier)
{
    return (identifier == 0x000) ? 0x000 : 0xFFF;
}

void TSS46X_VAN::tss_init()
{
    _sender->init();

    reset_channels();

#pragma region Line Control Register (0x00) documentation
    /*
    Line Control Register (0x00) - Read/Write
    +-----+------+-----+-----+----+---+-------+-------+
    | CD3 |  CD2 | CD1 | CD0 | PC | 0 | IVTX0 | IVRX0 |
    +-----+------+-----+-----+----+---+-------+-------+
    - Default value after reset: 0×00
    - Reserved: Bit 2, this bit must not be set by the user; a 0 must always be written to this bit.

    CD[3:0]:Clock Divider They control the VAN Bus rate through a Baud Rate generator according to the formula below:
      Clock Divider 0010 - 0x02 ( TSCLK = XTAL1 / n * 16) or ( TSCLK = 16000000 / 2 * 16) or 500000
    PC: Pulsed Code
      One: The TSS463C will transmit and receive data using the pulsed coding mode (i.e optical or radio link mode). The use of this mode implies communication via the RxD0 input and the non-functionality of the diagnosis system.
      Zero: (default at reset) The TSS463C will transmit and receive data using the Enhanced Manchester code. (RxD0, RxD1, RxD2 used).
    IVTX: Invert TxD output
    IVRX: Invert RxD inputs The user can invert the logical levels used on either the TxD output or the RxD inputs in order to adapt to different line drivers and receivers.
        One: A one on either of these bits will invert the respective signals.
        Zero: (default at reset) The TSS463C will set TxD to recessive state in Idle mode and consider the bus free (recessive states on RxD inputs).
    */
#pragma endregion

    // Clock Divider 0010 - 0x02 ( TSCLK = XTAL1 / n * 16) or ( TSCLK = 16000000 / 2 * 16) or 500000

    _sender->register_set(LINECONTROL, _lineControl);

#pragma region Transmit Control Register (0x01) documentation
    /*
    Transmit Control Register (0x01)
    +-----+------+-----+-----+------+------+------+----+
    | MR3 |  MR2 | MR1 | MR0 | VER2 | VER1 | VER0 | MT |
    +-----+------+-----+-----+------+------+------+----+
    MR[3:0]: Maximum Retries These bits allow the user to control the amount of retries the circuit will perform if any errors occurred during transmission.
    VER[2:0] = 001 DLC Version after reset. These bits must not be set by user. 001 must always be written to these bits.
    MT: Module Type The three different module types are supported (see “VAN Frame” on page 15):
        One : The TSS463C is at once an autonomous module (Rank 0), a synchronous access module (Rank 1) or a slave module (Rank 16).
            Page 15: The Autonomous module, that is a bus master. It can transmit Start of Frame (SOF) sequences, it can initiate data transfers and can receive messages.
        Zero: The TSS463C is at once an synchronous access module (Rank 1) or a slave module (Rank 16).
            Page 15: The Synchronous access module. It cannot transmit SOF sequences, but it can initiate data transfers and can receive messages.
                        The Slave module, that can only transmit using an in-frame mechanism and can receive messages.
    */
#pragma endregion

    _sender->register_set(TRANSMITCONTROL, 0x03); // MR: 0011 (Maximum Retries = 0x01) VER 001 fixed

    /*
    Interrupt Reset Register (0x0B) - Write only
    +------+---+---+-----+------+-----+------+-------+
    | RSTR | 0 | 0 | TER | TOKR | RER | ROKR | RNOKR |
    +------+---+---+-----+------+-----+------+-------+
    Reserved bit: 5 and 6. This bit must not be set by user; a zero must always be written to this bit
    RSTR: Reset Interrupt Reset
      One: Status flag reset.
      Zero: Status flag unchanged.
    TER: Transmit Error Status Flag  Reset
      One: Status flag reset.
      Zero: Status flag unchanged.
    TOKR: Transmit OK Status Flag Reset
      One: Status flag reset.
      Zero: Status flag unchanged
    RER: Receive Error Status Flag Reset
      One: Status flag reset.
      Zero: Status flag unchanged.
    ROKR: Receive “with RAK” OK Status Flag Reset
      One: Status flag reset.
      Zero: Status flag unchanged.
    RNOKR: Receive “with no RAK” OK Status Flag Reset
      One: Status flag reset.
      Zero: Status flag unchanged.
    */

#pragma region Interrupt Enable Register (0x0A) documentation
    /*
    Interrupt Enable Register (0x0A) - Read/Write
    +---+---+---+-----+------+-----+------+-------+
    | 1 | X | X | TEE | TOKE | REE | ROKE | RNOKE |
    +---+---+---+-----+------+-----+------+-------+
    Default value reset: 1xx0 0000
    Note: On reset, the Reset Interrupt Enable bit is set to 1 instead of 0, as is the general rule.
    TEE: Transmit Error Enable
      One: IT enabled.
      Zero: IT disabled.
    TOKE: Transmission OK Enable
      One: IT enabled.
      Zero: IT disabled.
    REE: Reception Error Enable
      One: IT enabled.
      Zero: IT disabled.
    ROKE: Reception “with RAK” OK Enable
      One: IT enabled.
      Zero: IT disabled.
    RNOKE: Reception “with no RAK” OK Enable
      One: IT enabled.
      Zero: IT disabled.
    */
#pragma endregion

    // Enable TSS Interrupts
    _sender->register_set(INTERRUPTENABLE, 0x82);

#pragma region Command Register (0x03) documentation
    /*
    Command Register (0x03) - Write only register.
    +------+-------+------+------+------+---+---+------+
    | GRES | SLEEP | IDLE | ACTI | REAR | 0 | 0 | MSDC |
    +------+-------+------+------+------+---+---+------+
    Reserved: Bit 1, 2. These bits must not be set by the user; a zero must always be written to these bit.
    If the circuit is operating at low bitrates, there might be a considerable delay between the writing of this register and the performing of the actual command (worst
    case 6 timeslots). The user is therefore recommended to verify, by reading the Line  Status Register (0x04), that the commands have been performed.

    GRES: General Reset The Reset circuit command bit performs, if set, exactly as if the external reset pin was asserted. This command bit has its own auto-reset circuitry.
        One: Reset active
        Zero: Reset inactive
    SLEEP: Sleep command (Section “Sleep Command”, page 51). If the user sets the Sleep bit, the circuit will enter sleep mode. When the circuit is in sleep mode, all non-user registers are setup to minimize power consumption.
            Read/write accesses to the TSS463C via the SPI/SCI interface are impossible, the oscillator is stopped. To exit from this mode the user must apply either an hardware reset (external RESET pin) either an asynchronous software reset (via the SPI/SCI interface).
        One: Sleep active
        Zero: Sleep inactive
    IDLE: Idle command (Section “Idle and Activate Commands”, page 51). If the user sets the Idle bit, the circuit will enter idle mode. In idle mode the oscillator will operate, but the TSS463C will not transmit or receive anything on the bus, and the TxD output will be in tri-state
        One: Idle active
        Zero: Idle inactive
    ACTI: Activate command (Section “Idle and Activate Commands”, page 51). The Activate command will put the circuit in the active mode, i.e it will transmit and receive normally on the bus. When the circuit is in activate mode the TxD tri-state output is enabled.
        One: Activate active
        Zero: Activate inactive
    REAR: Re-Arbitrate command. This command will, after the current attempt, reset the retry counter and re-arbitrate the messages to be transmitted in order to find the highest priority message to transmit.
        One: Re-arbitrate active
        Zero: Re-arbitrate inactive
    MSDC: Manual System Diagnosis Clock. Rather than using the SDC divider described in Section “SDC Signal (Synchronous Diagnosis Clock)” , the user can use the manual SDC command to generate a SDC pulse for the diagnosis system. This MSDC pulse should be high at least 2 timeslot clocks.
    */
#pragma endregion

#pragma region Fill Message DATA RAM area with 0x00
    uint8_t zeroarray[TSS463C_RAM_SIZE_IN_BYTES];
    memset(zeroarray, 0, sizeof(zeroarray));
    _sender->registers_set(GETMAIL(0), zeroarray, TSS463C_RAM_SIZE_IN_BYTES);
#pragma endregion

    // Finish channel and message-RAM initialization before enabling VAN activity.
    _sender->register_set(COMMANDREGISTER, 0x10);  // ACTI - activate line

    _isInitialized = true;
}

void TSS46X_VAN::disable_channel(uint8_t channelId)
{
    if (channelId >= CHANNELS)
    {
        return;
    }

    ChannelSetup disabledChannel;
    clear_channel_setup(disabledChannel);

    uint8_t memoryLocations[CHANNELS];
    if (calculate_message_ram_layout(channelId, disabledChannel, memoryLocations))
    {
        apply_channel_configuration(channelId, disabledChannel, memoryLocations);
    }
}

void TSS46X_VAN::setup_channel(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t command, uint8_t messagePointer, uint8_t lengthAndStatus)
{
    /*
    :...............:........:.......:.......:.......:.......:.......:.......:.......:.......:
    :Reg. Name      : Offset : Bit 7 : Bit 6 : Bit 5 : Bit 4 : Bit 3 : Bit 2 : Bit 1 : Bit 0 :
    :...............:........:.......:.......:.......:.......:.......:.......:.......:.......:
    :ID_MASK        :  0x07  :           ID_M [3:0]          :   x   :   x   :   x   :   x   :
    :...............:........:...............................:.......:.......:.......:.......:
    :ID_MASK        :  0x06  :                        ID_M [11:4]                            :
    :...............:........:.......:.......:.......:.......:.......:.......:.......:.......:
    :(No register)  :  0x05  :   x   :   x   :   x   :   x   :   x   :   x   :   x   :   x   :
    :...............:........:.......:.......:.......:.......:.......:.......:.......:.......:
    :(No register)  :  0x04  :   x   :   x   :   x   :   x   :   x   :   x   :   x   :   x   :
    :...............:........:.......:.......:.......:.......:.......:.......:.......:.......:
    :MESS_L / STA   :  0x03  :                   M_L [4:0]           : CHER  :  CHTx :  CHRx :  Message length and status register
    :...............:........:.......:...............................:.......:.......:.......:
    :MESS_PTR       :  0x02  : DRACK :                      M_P [6:0]                        :  DRAK : Message Address (DRAK : Disable RAK : Used in 'Spy Mode')
    :...............:........:.......:.......................:.......:.......:.......:.......:
    :ID_TAG / CMD   :  0x01  :           ID_T [3:0]          : EXT   :  RAK  :  RNW  :  RTR  :  ID_TAG:COM
    :...............:........:...............................:.......:.......:.......:.......:
    :ID_TAG         :  0x00  :                         ID_T [11:4]                           :
    :...............:........:...............................................................:
    */
    uint8_t identifierHigh = (uint8_t)((identifier >> 4) & 0xFF);
    uint8_t identifierLowAndCommand = (uint8_t)(((identifier & 0x0F) << 4) | (command & 0x0F));
    uint8_t identifierMaskHigh = (uint8_t)((identifierMask >> 4) & 0xFF);
    uint8_t identifierMaskLow = (uint8_t)((identifierMask & 0x0F) << 4);
    uint8_t data[] = { identifierHigh, identifierLowAndCommand, messagePointer, lengthAndStatus, 0, 0, identifierMaskHigh, identifierMaskLow };

    _sender->registers_set(CHANNEL_ADDR(channelId), data, 8);

}

bool TSS46X_VAN::configure_channel(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, const ChannelConfiguration& configuration)
{
    if (messageLength > TSS463C_MAX_PAYLOAD_SIZE || !is_valid_channel(channelId, identifier))
    {
        return false;
    }

    ChannelSetup proposedChannel;
    clear_channel_setup(proposedChannel);
    proposedChannel.PayloadCapacity = messageLength;
    proposedChannel.BufferSize = (uint8_t)(messageLength + 1);
    proposedChannel.Identifier = identifier;
    proposedChannel.IdentifierMask = identifierMask;
    proposedChannel.DisableAck = configuration.drak;
    proposedChannel.HasPayload = (values != NULL);
    proposedChannel.IsConfigured = true;

    Id2AndCommandRegister command;
    memset(&command, 0, sizeof(command));
    command.data.EXT = 1;
    command.data.RAK = configuration.rak;
    command.data.RNW = configuration.rnw;
    command.data.RTR = configuration.rtr;
    proposedChannel.Command = command.Value;

    MessageLengthAndStatusRegister lengthAndStatus;
    memset(&lengthAndStatus, 0, sizeof(lengthAndStatus));
    lengthAndStatus.data.CHTx = configuration.chTx;
    lengthAndStatus.data.CHRx = configuration.chRx;
    lengthAndStatus.data.M_L = proposedChannel.BufferSize;
    proposedChannel.MessageLengthAndStatusRegisterValue = lengthAndStatus.Value;

    if (values != NULL && messageLength > 0)
    {
        memcpy(proposedChannel.Payload, values, messageLength);
    }

    uint8_t memoryLocations[CHANNELS];
    if (!calculate_message_ram_layout(channelId, proposedChannel, memoryLocations))
    {
        return false;
    }

    return apply_channel_configuration(channelId, proposedChannel, memoryLocations);
}

bool TSS46X_VAN::calculate_message_ram_layout(uint8_t changedChannelId, const ChannelSetup& changedChannel, uint8_t memoryLocations[]) const
{
    uint16_t nextMemoryLocation = 0;

    for (uint8_t channelId = 0; channelId < CHANNELS; channelId++)
    {
        const ChannelSetup& channel = (channelId == changedChannelId) ? changedChannel : channels[channelId];
        memoryLocations[channelId] = 0;

        if (!channel.IsConfigured)
        {
            continue;
        }

        if (channel.BufferSize == 0 || nextMemoryLocation + channel.BufferSize > TSS463C_RAM_SIZE_IN_BYTES)
        {
            return false;
        }

        memoryLocations[channelId] = (uint8_t)nextMemoryLocation;
        nextMemoryLocation += channel.BufferSize;
    }

    return true;
}

bool TSS46X_VAN::apply_channel_configuration(uint8_t channelId, const ChannelSetup& channel, const uint8_t memoryLocations[])
{
    if (_isInitialized && !enter_idle_mode())
    {
        return false;
    }

    channels[channelId] = channel;
    for (uint8_t currentChannelId = 0; currentChannelId < CHANNELS; currentChannelId++)
    {
        if (channels[currentChannelId].IsConfigured)
        {
            channels[currentChannelId].MemoryLocation = memoryLocations[currentChannelId];
        }
    }

    program_all_channels();

    if (_isInitialized)
    {
        _sender->register_set(COMMANDREGISTER, 0x10);
    }

    return true;
}

bool TSS46X_VAN::enter_idle_mode()
{
    _sender->register_set(COMMANDREGISTER, 0x20);

    for (uint16_t poll = 0; poll < IDLE_STATUS_POLL_LIMIT; poll++)
    {
        uint8_t lineStatus = _sender->register_get(LINESTATUS);
        if ((lineStatus & 0x20) != 0 && (lineStatus & 0x03) == 0)
        {
            return true;
        }
    }

    // Best effort restoration if the requested safe state could not be confirmed.
    _sender->register_set(COMMANDREGISTER, 0x10);
    return false;
}

void TSS46X_VAN::program_all_channels()
{
    // Payload must be in place before an enabled channel can use it.
    for (uint8_t channelId = 0; channelId < CHANNELS; channelId++)
    {
        ChannelSetup& channel = channels[channelId];
        if (channel.IsConfigured && channel.HasPayload && channel.PayloadCapacity > 0)
        {
            _sender->registers_set(GETMAIL(channel.MemoryLocation + 1), channel.Payload, channel.PayloadCapacity);
        }
    }

    for (uint8_t channelId = 0; channelId < CHANNELS; channelId++)
    {
        if (channels[channelId].IsConfigured)
        {
            program_channel(channelId);
        }
        else
        {
            write_disabled_channel(channelId);
        }
    }
}

void TSS46X_VAN::program_channel(uint8_t channelId)
{
    ChannelSetup& channel = channels[channelId];

    MessagePointerRegister messagePointer;
    memset(&messagePointer, 0, sizeof(messagePointer));
    messagePointer.data.DRAK = channel.DisableAck;
    messagePointer.data.M_P = channel.MemoryLocation;

    setup_channel(channelId, channel.Identifier, channel.IdentifierMask, channel.Command, messagePointer.Value, channel.MessageLengthAndStatusRegisterValue);
}

void TSS46X_VAN::write_disabled_channel(uint8_t channelId)
{
    // M_L=1, CHER=0, CHTx=1, CHRx=1: inactive without requesting abort.
    const uint8_t inactiveLengthAndStatus = (1 << 3) | (1 << 1) | (1 << 0);
    uint8_t data[] = { 0x00, 0x00, 0x00, inactiveLengthAndStatus, 0x00, 0x00, 0x00, 0x00 };
    _sender->registers_set(CHANNEL_ADDR(channelId), data, 8);
}

void TSS46X_VAN::clear_channel_setup(ChannelSetup& channel)
{
    memset(&channel, 0, sizeof(channel));
}

/*
    Checks whether a channel exists and available
*/
bool TSS46X_VAN::is_valid_channel(uint8_t channelId, uint16_t identifier)
{
    if (channelId >= CHANNELS)
    {
        return false;
    }

    if ((channels[channelId].IsConfigured == false) ||
        (channels[channelId].IsConfigured && channels[channelId].Identifier == identifier))
    {
        return true;
    }

    return false;
}

/*
    Resets all channels to their initial states
*/
void TSS46X_VAN::reset_channels()
{
    if (_isInitialized && !enter_idle_mode())
    {
        return;
    }

    for (uint8_t i = 0; i < CHANNELS; i++)
    {
        clear_channel_setup(channels[i]);
        write_disabled_channel(i);
    }

    if (_isInitialized)
    {
        _sender->register_set(COMMANDREGISTER, 0x10);
    }
}

/*
    Activates a channel which was previously set by one of the set_channel_ prefixed methods
*/
bool TSS46X_VAN::reactivate_channel(uint8_t channelId)
{
    if (channelId < CHANNELS && channels[channelId].IsConfigured)
    {
        _sender->register_set(CHANNEL_ADDR(channelId) + 3, channels[channelId].MessageLengthAndStatusRegisterValue);
        return true;
    }
    return false;
}

/*
        Transmit Message structure: (Page 44)
......................................................
:                    : RNW : RTR : CHTx :    CHRx    :
:....................:.....:.....:......:............:
: Initial setup      :   0 :   0 :    0 : Don't care :
: After transmission :   0 :   0 :    1 : Unchanged  :
:....................:.....:.....:......:............:
*/
//Page 44 contains how the RNW, RTR, CHTx, CHRx registers should be configured to send a message on a channel
bool TSS46X_VAN::set_channel_for_transmit_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength, uint8_t requireAck)
{
    return set_channel_for_transmit_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), values, messageLength, requireAck);
}

bool TSS46X_VAN::set_channel_for_transmit_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, uint8_t requireAck)
{
    ChannelConfiguration configuration;
    configuration.rnw = 0;
    configuration.rtr = 0;
    configuration.rak = requireAck;
    configuration.drak = 0;
    configuration.chTx = 0;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, values, messageLength, configuration);
}

/*
        Receive Message structure: (Page 44)
......................................................
:                    : RNW : RTR :    CHTx    : CHRx :
:....................:.....:.....:............:......:
: Initial setup      :   0 :   1 : Don't care :    0 :
: After transmission :   0 :   1 : Unchanged  :    1 :
:....................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_receive_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength, uint8_t setAck)
{
    return set_channel_for_receive_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), messageLength, setAck);
}

bool TSS46X_VAN::set_channel_for_receive_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength, uint8_t setAck)
{
    ChannelConfiguration configuration;
    configuration.rnw = 0;
    configuration.rtr = 1;
    configuration.rak = 0;
    configuration.drak = (setAck == 1) ? 0 : 1;
    configuration.chTx = 0;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, NULL, messageLength, configuration);
}

/*
 Reply Request Message without transmission: (Page 44)
......................................................
:                    : RNW : RTR :    CHTx    : CHRx :
:....................:.....:.....:............:......:
: Initial setup      :   1 :   1 : Don't care :    0 :
: After transmission :   1 :   1 : Unchanged  :    1 :
:....................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_reply_request_message_without_transmission(uint8_t channelId, uint16_t identifier, uint8_t messageLength)
{
    return set_channel_for_reply_request_message_without_transmission(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), messageLength);
}

bool TSS46X_VAN::set_channel_for_reply_request_message_without_transmission(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength)
{
    ChannelConfiguration configuration;
    configuration.rnw = 1;
    configuration.rtr = 1;
    configuration.rak = 0;
    configuration.drak = 1;
    configuration.chTx = 0;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, NULL, messageLength, configuration);
}

/*
        Reply Request Message: (Page 44)
:.....................................:.....:.....:......:............:
:                                     : RNW : RTR :    CHTx    : CHRx :
:.....................................:.....:.....:......:............:
: Initial setup                       :   1 :   1 : 0          :    0 :
: After transmission(wait for reply)  :   1 :   1 : 1          :    1 :
: After reception(of reply)           :   1 :   1 : 1          :    1 :
:.....................................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_reply_request_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength, uint8_t requireAck)
{
    return set_channel_for_reply_request_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), messageLength, requireAck);
}

bool TSS46X_VAN::set_channel_for_reply_request_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength, uint8_t requireAck)
{
    ChannelConfiguration configuration;
    configuration.rnw = 1;
    configuration.rtr = 1;
    configuration.rak = requireAck;
    configuration.drak = 0;
    configuration.chTx = 0;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, NULL, messageLength, configuration);
}

/*
        Reply Request Message: (Page 45)
:.....................................:.....:.....:......:............:
:                                     : RNW : RTR :    CHTx    : CHRx :
:.....................................:.....:.....:......:............:
: Initial setup                       :   1 :   0 : 0          :    0 :
: After transmission                  :   1 :   0 : 1          :    1 :
:.....................................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_immediate_reply_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength)
{
    return set_channel_for_immediate_reply_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), values, messageLength);
}

bool TSS46X_VAN::set_channel_for_immediate_reply_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength)
{
    ChannelConfiguration configuration;
    configuration.rnw = 1;
    configuration.rtr = 0;
    configuration.rak = 0;
    configuration.drak = 0;
    configuration.chTx = 0;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, values, messageLength, configuration);
}

/*
        Deferred Reply Message: (Page 45)
:.....................................:.....:.....:......:............:
:                                     : RNW : RTR :    CHTx    : CHRx :
:.....................................:.....:.....:......:............:
: Initial setup                       :   1 :   0 : 0          :    1 :
: After transmission                  :   1 :   0 : 1          :    1 :
:.....................................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_deferred_reply_message(uint8_t channelId, uint16_t identifier, const uint8_t values[], uint8_t messageLength, uint8_t setAck)
{
    return set_channel_for_deferred_reply_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), values, messageLength, setAck);
}

bool TSS46X_VAN::set_channel_for_deferred_reply_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, const uint8_t values[], uint8_t messageLength, uint8_t setAck)
{
    ChannelConfiguration configuration;
    configuration.rnw = 1;
    configuration.rtr = 0;
    configuration.rak = 0;
    configuration.drak = (setAck == 1) ? 0 : 1;
    configuration.chTx = 0;
    configuration.chRx = 1;

    return configure_channel(channelId, identifier, identifierMask, values, messageLength, configuration);
}

/*
        Reply Request Detection Message: (Page 45)
:.....................................:.....:.....:......:............:
:                                     : RNW : RTR :    CHTx    : CHRx :
:.....................................:.....:.....:......:............:
: Initial setup                       :   1 :   0 : 1          :    0 :
: After transmission                  :   1 :   0 : 1          :    1 :
:.....................................:.....:.....:......:............:
*/
bool TSS46X_VAN::set_channel_for_reply_request_detection_message(uint8_t channelId, uint16_t identifier, uint8_t messageLength)
{
    return set_channel_for_reply_request_detection_message(channelId, identifier, GetIdentifierMaskForLegacyApi(identifier), messageLength);
}

bool TSS46X_VAN::set_channel_for_reply_request_detection_message(uint8_t channelId, uint16_t identifier, uint16_t identifierMask, uint8_t messageLength)
{
    ChannelConfiguration configuration;
    configuration.rnw = 1;
    configuration.rtr = 0;
    configuration.rak = 0;
    configuration.drak = 1;
    configuration.chTx = 1;
    configuration.chRx = 0;

    return configure_channel(channelId, identifier, identifierMask, NULL, messageLength, configuration);
}

/*
    Checks if a message is available in a channel
*/
MessageLengthAndStatusRegister TSS46X_VAN::message_available(uint8_t channelId)
{
    MessageLengthAndStatusRegister lengthAndStatus;
    memset(&lengthAndStatus, 0, sizeof(lengthAndStatus));
    lengthAndStatus.Value = _sender->register_get(CHANNEL_ADDR(channelId) + 3);

    return lengthAndStatus;
}

/*
    Reads a message from a channel
*/
void TSS46X_VAN::read_message(uint8_t channelId, uint8_t* length, uint8_t buffer[])
{
    uint8_t id1 = _sender->register_get(CHANNEL_ADDR(channelId) + 0);
    uint8_t id2AndConfiguredCommand = _sender->register_get(CHANNEL_ADDR(channelId) + 1);
    uint8_t messageStatusLocationInMemory = ExtractBits(_sender->register_get(CHANNEL_ADDR(channelId) + 2), 7, 1); //exclude DRAK bit

    /*
        Message Status(Pointed by : Message Pointer Register)
        ..............................................................
        : RRAK : RRNW : RRTR : RM_L4 : RM_L3 : RM_L2 : RM_L1 : RM_L0 :
        :......:......:......:.......:.......:.......:.......:.......:
        RRAK: Received RAK Bit:  This bit is the RAK bit coming from the COM field of the received frame.
        RRNW: Received RNW Bit:  This bit is the RNW bit coming from the COM field of the received frame.
        RRTR: Received RTR Bit:  This bit is the RTR bit coming from the COM field of the received frame.
        RM_L[4:0]: Message Length of the Received Frame
                   If the DATA field of the received frame included DATA0 to DATAn, RM_L[4:0] = n+1, even if the reserved length (Message Length and Status Register) is larger.
    */

    uint8_t messageStatusByte = _sender->register_get(GETMAIL(messageStatusLocationInMemory));
    uint8_t messageLength = ExtractBits(messageStatusByte, 5, 1);
    if (messageLength > TSS463C_MAX_PAYLOAD_SIZE)
    {
        messageLength = TSS463C_MAX_PAYLOAD_SIZE;
    }
    if (channelId < CHANNELS && channels[channelId].IsConfigured && messageLength > channels[channelId].PayloadCapacity)
    {
        messageLength = channels[channelId].PayloadCapacity;
    }
    //messageLength += 2; // + 2 to include CRC in array
    uint8_t receivedRakRnwRtr = ExtractBits(messageStatusByte, 3, 6);

    // On a reception hit the TSS463C rewrites only the identifier-tag bits in
    // the channel registers. EXT remains the configured value (and is the only
    // command bit used for matching); received RAK/RNW/RTR are stored in the
    // mailbox status byte. Rebuild the public ID-low/COM byte from both sources.
    uint8_t id2AndReceivedCommand = (id2AndConfiguredCommand & 0xF8) | receivedRakRnwRtr;

    uint8_t currentData[30];
    uint8_t addr = GETMAIL(messageStatusLocationInMemory + 1);

    _sender->registers_get(addr, currentData, messageLength);

    buffer[0] = id1;
    buffer[1] = id2AndReceivedCommand;
    //buffer[2] = messageStatusByte; //include message status byte in array

    for (uint8_t i = 0; i < messageLength; i++)
    {
        buffer[i + 2] = currentData[i];
        //buffer[i+3] = currentData[i]; //include message status byte in array
    }

    //*length = messageLength + 3; //include message status byte in array
    *length = messageLength + 2;
}

/*
    Returns the channel which transferred or received a message last time
*/
uint8_t TSS46X_VAN::get_last_channel() {
    uint8_t lms = _sender->register_get(LASTMESSAGESTATUS);
    uint8_t channelId = ExtractBits(lms, 4, 1);
    return channelId;
}

/*
    Sets an individual byte in an already defined channel
*/
void TSS46X_VAN::set_value_in_channel(uint8_t channelId, uint8_t index0, uint8_t value)
{
    if (channelId >= CHANNELS || !channels[channelId].IsConfigured || index0 >= channels[channelId].PayloadCapacity)
    {
        return;
    }

    channels[channelId].Payload[index0] = value;
    channels[channelId].HasPayload = true;

    uint8_t addressOfDataToSendOnVAN = GETMAIL(channels[channelId].MemoryLocation + 1 + index0);
    uint8_t packet[] = { value };
    _sender->registers_set(addressOfDataToSendOnVAN, packet, 1);
}

/*
    Starts the library
*/
void TSS46X_VAN::begin()
{
    tss_init();
}

TSS46X_VAN::TSS46X_VAN(ITss46x* sender, VAN_SPEED vanSpeed) {
    _sender = sender;
    _isInitialized = false;
    memset(channels, 0, sizeof(channels));

    switch (vanSpeed)
    {
    case VAN_62K5BPS:
        _lineControl = TSS_8MHz_62k5BPS;
        break;
    case VAN_125KBPS:
        _lineControl = TSS_8MHz_125kBPS;
        break;
    }
}

extern TSS46X_VAN VAN;
/* EOF */
