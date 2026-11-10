#pragma once

#ifndef _MessageHandler_328_2010_h
    #define _MessageHandler_328_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"
#include "../RAD/MessageHandler_225_2010.hpp"

// Audio export from the NAC/SMEG to the cluster as an ISO-TP transfer. The cluster sends the
// flow control (0x2DC) and the acknowledgement (0x39C); the bridge only reassembles.
// The first nibble selects the layout: radio, phone, media or off. Each layout carries a
// single text field ("Unicode", up to 90 bytes), so artist and album are not available here.
class MessageHandler_328_2010 : public IMessageHandler<MessageHandler_328_2010>
{
    private:
        static constexpr uint8_t OriginRadio = 0;
        static constexpr uint8_t OriginPhone = 1;
        static constexpr uint8_t OriginMedia = 2;
        static constexpr uint8_t OriginOff = 3;
        static constexpr size_t RadioTextOffset = 4;
        static constexpr size_t PhoneTextOffset = 2;
        static constexpr size_t MediaTextOffset = 6;
        static constexpr uint16_t LargestValidCount = 65533;

        IsoTpReassembler<100> _transport;

        BusMessage message
        {
            .id = 0x328,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::Source ToSource(uint8_t mediaType)
        {
            using Source = MultimediaSnapshot::Source;
            switch (mediaType)
            {
                case 0: return Source::Cd;
                case 1: return Source::CdChanger;
                case 2: return Source::Ipod;
                case 3: return Source::Usb;
                case 4: return Source::Bluetooth;
                case 5:
                case 6: return Source::Aux;
                default: return Source::Other;
            }
        }

        static uint16_t Valid(uint16_t value)
        {
            return value > LargestValidCount ? MultimediaSnapshot::UnknownWord : value;
        }

        static MultimediaSnapshot::TunerState ToTunerState(uint8_t state)
        {
            using TunerState = MultimediaSnapshot::TunerState;
            switch (state)
            {
                case 0: return TunerState::Idle;
                case 1: return TunerState::Seeking;
                case 2: return TunerState::BuildingList;
                default: return TunerState::NoReception;
            }
        }

        // DAB sends the station and the ensemble as NUL-terminated strings: "KISS", 0,
        // "D1 National", and 0, 0, "D1 National" without reception (NAC capture). Other bands
        // send the station name alone. Text that starts like UTF-16 stays one station name.
        static void SetStation(MultimediaSnapshot& multimedia, const uint8_t* payload, uint16_t length)
        {
            MultimediaText::Clear(multimedia.Ensemble);
            if (length <= RadioTextOffset)
            {
                MultimediaText::Clear(multimedia.StationName);
                return;
            }
            const uint8_t* text = payload + RadioTextOffset;
            const size_t textLength = length - RadioTextOffset;
            if (MultimediaText::LooksLikeUtf16(text, textLength))
            {
                MultimediaText::Set(multimedia.StationName, text, textLength, MultimediaText::Encoding::Utf16Be);
                return;
            }

            size_t stationLength = 0;
            while (stationLength < textLength && text[stationLength] != 0x00)
            {
                ++stationLength;
            }
            MultimediaText::Set(multimedia.StationName, text, stationLength);
            if (multimedia.TunerBand != MultimediaSnapshot::Band::Dab)
            {
                return;
            }

            // The ensemble is the last string after the station.
            const uint8_t* cursor = text + stationLength;
            const uint8_t* end = text + textLength;
            const uint8_t* start = nullptr;
            size_t stringLength = 0;
            const uint8_t* ensemble = nullptr;
            size_t ensembleLength = 0;
            while (MultimediaText::NextString(cursor, end, start, stringLength))
            {
                ensemble = start;
                ensembleLength = stringLength;
            }
            if (ensemble != nullptr)
            {
                MultimediaText::Set(multimedia.Ensemble, ensemble, ensembleLength);
            }
        }

        static void SetSource(MultimediaState::Writer& multimedia, MultimediaSnapshot::Source source)
        {
            if (source != multimedia->ActiveSource)
            {
                multimedia.ClearMedia();
                multimedia->ActiveSource = source;
            }
        }

        template<size_t Capacity>
        static void SetText(char (&destination)[Capacity], const uint8_t* payload, uint16_t length, size_t offset)
        {
            if (length > offset)
            {
                MultimediaText::Set(destination, payload + offset, length - offset, MultimediaText::Encoding::Detect);
            }
            else
            {
                MultimediaText::Clear(destination);
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x328;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) ||
                carState->RADIO_TYPE != CarState::RADIO_TYPE_NAC || !_transport.Feed(message, carState->CurrenTime))
            {
                return;
            }

            const uint8_t* payload = _transport.Data();
            const uint16_t length = _transport.Length();
            if (length < 1)
            {
                return;
            }

            using Call = MultimediaSnapshot::Call;
            using Source = MultimediaSnapshot::Source;
            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            const uint8_t origin = payload[0] >> 4;
            if (origin == OriginPhone)
            {
                if (length < 2)
                {
                    return;
                }
                // The export only tells that calls exist, not whether they ring or are answered.
                const uint8_t calls = (payload[1] >> 2) & 0x03;
                multimedia->HasPhone = true;
                multimedia->CallCount = calls <= 2 ? calls : 0;
                multimedia->CallState = multimedia->CallCount > 0 ? Call::Active : Call::None;
                SetText(multimedia->Caller, payload, length, PhoneTextOffset);
                return;
            }

            // The call state is left alone here: during a call the NAC also re-sends the export of the
            // background source (just before ringing and answering), and it ends a call with a phone
            // export reporting no calls.
            if (origin == OriginRadio)
            {
                if (length < RadioTextOffset)
                {
                    return;
                }
                SetSource(multimedia, Source::Tuner);
                multimedia->HasMute = true;
                multimedia->Mute = payload[0] & 0x01;
                multimedia->TrafficAnnouncementActive = payload[1] & 0x08;
                multimedia->Tuner = ToTunerState((payload[0] >> 1) & 0x03);
                MessageHandler_225_2010::SetTuner(*multimedia, payload[1] & 0x07, payload[2] >> 4,
                    static_cast<uint16_t>(((payload[2] & 0x07) << 8) | payload[3]));
                SetStation(*multimedia, payload, length);
            }
            else if (origin == OriginMedia)
            {
                if (length < MediaTextOffset)
                {
                    return;
                }
                SetSource(multimedia, ToSource((payload[0] >> 1) & 0x07));
                multimedia->HasMute = true;
                multimedia->Mute = payload[0] & 0x01;
                multimedia->TrackNumber = Valid(static_cast<uint16_t>((payload[2] << 8) | payload[3]));
                multimedia->TrackCount = Valid(static_cast<uint16_t>((payload[4] << 8) | payload[5]));
                SetText(multimedia->Title, payload, length, MediaTextOffset);
            }
            else if (origin == OriginOff)
            {
                SetSource(multimedia, Source::Off);
            }
            else
            {
                SetSource(multimedia, Source::Other);
            }
        }
};
#endif
