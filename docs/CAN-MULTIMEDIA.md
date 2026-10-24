# CAN multimedia capture

The bridge reads what the head unit is playing, and the hands-free call state, from the frames the head unit already exchanges with the display (EMF), cluster (CMB) and hands-free kit (KML) on the destination bus. It never sends anything for this: the real receivers on the bus answer the ISO-TP flow control, and the bridge only listens. The result is `CarState::Multimedia` (`src/Helpers/MultimediaState.hpp`), served to the webapp as `GET multimedia` (see `webapp/MULTIMEDIA_PAGE.md`).

Layouts come from PSA-RE (`buses/AEE2004.ev/LS.CONF`, `buses/AEE2004.full/LS.CONF`, `buses/AEE2010.full/LS.INFO-DIV`). They are not yet confirmed by captures from the cars this firmware targets.

## Design

- Handlers parse only (`isActive = false`) and return early unless their generation is the configured `DESTINATION_PROTOCOL`, so an AEE2004 source bus never writes the state.
- Multi-frame (ISO-TP) frames: each handler owns an `IsoTpReassembler<N>` (`src/Protocol/IsoTpReassembler.hpp`) sized for its payload. It follows single, first and consecutive frames, checks the sequence number, drops a transfer on a gap or after 1 s, ignores flow control frames, and keeps the first N bytes of longer payloads. `BusMessage::data` stays 32 bytes.
- `MultimediaState` is a sequence lock: the destination receive task writes without blocking, the web server copies a consistent snapshot.
- A source change clears the track details, so the previous source's title is never shown for the new one.
- Text is converted to UTF-8 (Latin-1, or UTF-16BE when detected in 0x328), stopping at NUL and trimming padding.

## AEE2004 (LS.CONF): RD4/RD45/RTx radios and the KML

| ID | Frame | Used for |
|---|---|---|
| 0x165 | RADIO_STATUS_GENERAL | Power, mute, selected source (iPod flag for USB) |
| 0x1A5 | RADIO_STATUS_VOLUME | Volume 0-30 |
| 0x225 | RADIO_STATUS_TUNER | Band, preset, frequency steps (2047 = unchanged) |
| 0x2A5 | RADIO_STATION_NAME | 8-character station name |
| 0x265 | RADIO_RDS_STATUS | AF and TA requested, TA playing, current PTY |
| 0x325 | RADIO_STATUS_CD_GEN | CD play state, used while the CD is the source |
| 0x3A5 | RADIO_STATUS_CD_TRACK | CD track, duration and elapsed time |
| 0x363 | USB_LIST_READ_STATUS | USB/iPod/streaming track index, count and elapsed time |
| 0x0A4 (TP, FC 0x09F) | RADIO_TEXT_REPLY_PAYLOAD | Type 1 radio text; type 2 CD text: two 20-character fields (artist/album or artist/title) |
| 0x2E3 (TP, FC 0x15F) | USB_ARTIST_LIST | List type 6 (ID3 tag): artist then title of the current track; other lists are ignored |
| 0x1A3 | HANDSFREE_KIT_GENERAL_INFO | Phone connected, network quality, battery |
| 0x223 | HANDSFREE_KIT_CALL_DURATION | Duration of the first call |
| 0x123 (TP, FC 0x29F) | KML_TELEPHONE_REPLY_PAYLOAD | Call mode only: type and status of two calls, caller name or number (first 20-byte field) |

## AEE2010 (LS.INFO-DIV)

`RADIO_TYPE` 5 (NAC) uses the audio export; other radio types use the RAD frames.

| ID | Frame | Radio types | Used for |
|---|---|---|---|
| 0x165 | RADIO_STATUS_GENERAL | all | Power and mute; selected source except on the NAC |
| 0x1A5 | RADIO_STATUS_VOLUME | all | Volume 0-30 |
| 0x1A3 | HANDSFREE_KIT_GENERAL_INFO | all | Network quality and battery (no connected flag in this layout) |
| 0x223 | HANDSFREE_KIT_CALL_DURATION | all | Duration of the first call |
| 0x2A9 | PHONE_STATUS_EXPORT | all | Phone battery and signal |
| 0x328 (TP, FC 0x2DC, ack 0x39C) | Audio export (named ENGINE_ECU_DATA in PSA-RE) | NAC | First nibble: 0 radio (band, preset, frequency, TA, mute, station text), 1 phone (call count, caller text), 2 media (CD/CDC/iPod/USB/BT/AUX, mute, track n/m, title text), 3 off, 4 other sources |
| 0x225 | RADIO_STATUS_TUNER | not NAC | Band (with DAB and LW), preset, frequency steps |
| 0x265 | RADIO_RDS_STATUS | not NAC | AF and TA requested, TA playing, current PTY |
| 0x3A5 | RADIO_TRACK_STATUS | not NAC | Track number and count, elapsed time |
| 0x0A4 (TP, FC 0x09F) | RADIO_TEXT_REPLY_PAYLOAD | not NAC | Type 1 radio text, 2 CD/ID3 (artist, title, album in flag order, NUL separated), 3 station name |
| 0x123 (TP, FC 0x29F) | KML_CALL_STATUS | not NAC | Mode 1: status of two calls (ringing, outgoing, in call, waiting), caller text |

## To verify with captures

- Frequency scaling: FM is assumed to be 50 MHz + 50 kHz per step and AM to be in kHz, as on the VAN radios; the raw steps are kept in the API.
- AEE2004 0x0A4 radio text (type 1): the text is assumed to follow the length byte.
- AEE2010 0x0A4 CD/ID3 text and 0x2E3 ID3 tag: the strings are assumed to be NUL separated or NUL padded.
- 0x328 text: "Unicode" in PSA-RE; UTF-16BE is detected by a zero first byte. The phone layout cannot tell ringing from an answered call, so the NAC shows every call as active.
- 0x123 call status values and which 20-byte field holds the name or the number.
