# CAN multimedia capture

The bridge reads what the head unit is playing, and the hands-free call state, from the frames the head unit already exchanges with the display (EMF), cluster (CMB) and hands-free kit (KML) on the destination bus. It never sends anything for this: the real receivers on the bus answer the ISO-TP flow control, and the bridge only listens. The result is `CarState::Multimedia` (`src/Helpers/MultimediaState.hpp`), served to the webapp as `GET multimedia` (see `webapp/MULTIMEDIA_PAGE.md`).

Layouts come from PSA-RE (`buses/AEE2004.ev/LS.CONF`, `buses/AEE2004.full/LS.CONF`, `buses/AEE2010.full/LS.INFO-DIV`). They are not yet confirmed by captures from the cars this firmware targets.

## Design

- Handlers parse only (`isActive = false`) and return early unless their generation is the configured `DESTINATION_PROTOCOL`, so an AEE2004 source bus never writes the state.
- Multi-frame (ISO-TP) frames: each handler owns an `IsoTpReassembler<N>` (`src/Protocol/IsoTpReassembler.hpp`) sized for its payload. It follows single, first and consecutive frames, checks the sequence number, drops a transfer on a gap or after 1 s, ignores flow control frames, and keeps the first N bytes of longer payloads. `BusMessage::data` stays 32 bytes.
- `MultimediaState` is a sequence lock: the destination receive task writes without blocking, the web server copies a consistent snapshot.
- A source change clears the track details, so the previous source's title is never shown for the new one.
- Text ends up as UTF-8: 8-bit fields are kept when they are valid UTF-8 (ID3 tags) and otherwise read as Latin-1; 0x328 can also be UTF-16BE. It stops at NUL and padding is trimmed.

## AEE2004 (LS.CONF): RD4/RD45/RTx radios and the KML

| ID | Frame | Used for |
|---|---|---|
| 0x165 | RADIO_STATUS_GENERAL | Power, mute, selected source (iPod flag for USB) |
| 0x1A5 | RADIO_STATUS_VOLUME | Volume 0-30 |
| 0x225 | RADIO_STATUS_TUNER | Band, preset, frequency steps (2047 = unchanged) |
| 0x2A5 | RADIO_STATION_NAME | 8-character station name |
| 0x265 | RADIO_RDS_STATUS | AF (shown as RDS) and TA requested and available, TA playing, current PTY. Requested but not available is what the radio crosses out; an RD45 with no RDS station sends `80` |
| 0x325 | RADIO_STATUS_CD_GEN | CD play state, used while the CD is the source |
| 0x3A5 | RADIO_STATUS_CD_TRACK | CD track, duration and elapsed time |
| 0x323 | USB_DRIVE_STATUS | USB (byte 5) and Bluetooth (byte 6) player state, used for the selected source. Bluetooth playing and paused are confirmed on an RD45 |
| 0x363 | USB_LIST_READ_STATUS | USB/iPod/streaming track index, count and elapsed time |
| 0x0A4 (TP, FC 0x09F) | RADIO_TEXT_REPLY_PAYLOAD | Type 1 radio text; type 2 CD text: two 20-character fields (artist/album or artist/title) |
| 0x2E3 (TP, FC 0x15F) | USB_ARTIST_LIST | List type 6 (ID3 tag): NUL-terminated UTF-8 title then artist of the current track (confirmed on an RD45); other lists are ignored |
| 0x1A3 | HANDSFREE_KIT_GENERAL_INFO | Phone connected, network quality, battery. Percent per PSA-RE; `RADIO_TYPE` 2 (RD45) sends 0-4 levels, converted to percent |
| 0x223 | HANDSFREE_KIT_CALL_DURATION | Duration of the first call |
| 0x123 (TP, FC 0x29F) | KML_TELEPHONE_REPLY_PAYLOAD | Call mode: type and status of two calls, caller name or number (first 20-byte field). A captured incoming call is type 2 (PSA-RE had 1 = incoming, 2 = outgoing); it rang with only the number and showed the name once answered. Operator mode: two 20-byte slots filled in flag order, so an announced network name comes first (confirmed on an RD45). Streaming mode: name of the phone (confirmed on an RD45) |

## AEE2010 (LS.INFO-DIV)

`RADIO_TYPE` 5 (NAC) uses the audio export; other radio types use the RAD frames.

| ID | Frame | Radio types | Used for |
|---|---|---|---|
| 0x165 | RADIO_STATUS_GENERAL | all | Power and mute; selected source except on the NAC |
| 0x1A5 | RADIO_STATUS_VOLUME | all | Volume 0-30 |
| 0x1A3 | HANDSFREE_KIT_GENERAL_INFO | all | Network quality and battery (no connected flag in this layout) |
| 0x223 | HANDSFREE_KIT_CALL_DURATION | all | Duration of the first call |
| 0x2A9 | PHONE_STATUS_EXPORT | all | Phone battery and signal |
| 0x328 (TP, FC 0x2DC, ack 0x39C) | Audio export (named ENGINE_ECU_DATA in PSA-RE) | NAC | First nibble: 0 radio (tuner state in bits 1.2-1.1, band, preset, frequency, TA, mute, station text; on DAB the station and the ensemble as NUL-terminated strings, seen on a NAC), 1 phone (call count, caller text; only this layout changes the call state, since a NAC capture re-sends the background source export just before ringing and answering and ends the call with a phone export reporting no calls), 2 media (CD/CDC/iPod/USB/BT/AUX, mute, track n/m, title text), 3 off, 4 other sources |
| 0x225 | RADIO_STATUS_TUNER | not NAC | Band (with DAB and LW), preset, frequency steps |
| 0x325 | RADIO_MEDIA_STATUS | not NAC | CD (byte 1), USB and Bluetooth (byte 2) player state, used for the selected source. Bluetooth playing, paused and stopped are confirmed on an RD45. Bluetooth "disconnected" (5) also marks the phone disconnected, since 0x1A3 has no such flag on AEE2010; an RD45 sends it until the phone connects |
| 0x265 | RADIO_RDS_STATUS | not NAC | AF (shown as RDS) and TA requested and available, TA playing, current PTY |
| 0x3A5 | RADIO_TRACK_STATUS | not NAC | Track number and count, elapsed time |
| 0x0A4 (TP, FC 0x09F) | RADIO_TEXT_REPLY_PAYLOAD | not NAC | Type 1 radio text, 2 CD/ID3 (album, title, artist: highest flag first, NUL separated, confirmed on an RD45), 3 station name |
| 0x123 (TP, FC 0x29F) | KML_CALL_STATUS | not NAC | Mode 1: status of two calls (ringing, outgoing, in call, waiting), caller text. Mode 2 (not in PSA-RE): two flag bytes, then the connected phone, operator and streaming phone as NUL-terminated strings (seen on an RD45; a phone that is connected but not streaming sends only its name) |

## To verify with captures

- The RD45's 0-4 signal and battery scale rests on one value (4, with both shown as full on the EMF).
- Frequency scaling: FM is assumed to be 50 MHz + 50 kHz per step and AM to be in kHz, as on the VAN radios; the raw steps are kept in the API.
- AEE2010 0x0A4 CD/ID3 text: the order comes from two RD45 tracks; NUL separation is confirmed.
- AEE2010 0x123 mode 2: the meaning of the flag bytes and of the first versus third string (both the same phone in the capture).
- 0x328 text: "Unicode" in PSA-RE; UTF-16BE is detected by a zero first byte. The phone layout cannot tell ringing from an answered call (a NAC capture sends the same export for both), so the NAC shows every call as active.
- 0x123 call status values and which 20-byte field holds the name or the number.
