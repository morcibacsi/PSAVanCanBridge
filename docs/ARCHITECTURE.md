# Architecture and Application Flow

This document is a developer-oriented map of the firmware: which subsystems exist, how they are wired together at boot, and how a bus frame travels through the bridge. It complements the more detailed references:

- `AGENTS.md` / `RULES.md` – coding rules and the message-handler recipe
- `VAN-BUS-FORMAT.md`, `docs/VAN-LP-CORE-ARCHITECTURE.md`, `docs/TSS463-BOARD-SUPPORT.md` – VAN bus details
- `docs/WEBSOCKET-APP.md`, `docs/WEBAPP-SERVING-FLOW.md`, `webapp/AGENTS.md` – NAC web app delivery and API
- `NATIVE_DEBUGGING.md` – host build with capture replay

## 1. Big picture

The device sits between two buses. The **source** side is the car's original comfort bus (VAN AEE2001 or CAN AEE2004); the **destination** side is the newer ECU or head unit (CAN AEE2004 or AEE2010). Every frame that arrives on one side is either **forwarded** unchanged to the other side or **parsed** into a shared model, `CarState`. Each side then **generates** its own frames from `CarState` and sends them on a schedule.

| Source (car) | Destination (head unit) | Typical use |
|---|---|---|
| AEE2001 (VAN) | AEE2004 (CAN) | RD4/RT3-era CAN head unit in a VAN car |
| AEE2001 (VAN) | AEE2010 (CAN) | NAC/RCC in a VAN car |
| AEE2004 (CAN) | AEE2010 (CAN) | NAC/RCC in an AEE2004 car |
| AEE2004 (CAN) | AEE2004 (CAN) | pass-through / filtering |

The pair is chosen at runtime from `CarState::SOURCE_PROTOCOL` / `DESTINATION_PROTOCOL`, which come from the config file on LittleFS.

## 2. Subsystem architecture

```mermaid
flowchart TB
    subgraph CAR["Vehicle side (source bus)"]
        VANBUS[["VAN comfort bus<br/>(AEE2001)"]]
        CANSRC[["CAN comfort bus<br/>(AEE2004)"]]
    end

    subgraph HU["Head unit side (destination bus)"]
        CANDST[["CAN bus<br/>(AEE2004 / AEE2010)"]]
    end

    subgraph DRV["Bus drivers · src/lib, src/Platform/Esp/lib, components/"]
        LPVAN["LpCoreVanAdapter<br/>(ESP32-C6 LP core)"]
        TSS["Tss463VanAdapter<br/>+ RMT RX"]
        HULP["HulpVanTx (ULP)<br/>+ RMT RX"]
        TWAI["CanMessageSenderEsp32Idf<br/>(TWAI)"]
        MCP["CanMessageSenderMcp2515Idf<br/>(SPI)"]
    end

    subgraph TL["Transport layer · ITransportLayer"]
        VANTL["VANTransportLayer<br/>(TX queue + VAN-TxTask)"]
        CANTL_S["CANTransportLayer<br/>(source)"]
        CANTL_D["CANTransportLayer<br/>(destination)"]
    end

    subgraph PROTO["Protocol layer · IProtocolHandler"]
        P2001["AEE2001ComfortBus"]
        P2004["AEE2004ComfortBus"]
        P2010["AEE2010ComfortBus"]
        HANDLERS["MessageHandler_XXX tuples<br/>(Parse / Generate)"]
        SCHED["MessageScheduler<br/>(one per protocol instance)"]
    end

    subgraph APP["Application core"]
        RT["BridgeRuntime"]
        CS[("CarState<br/>shared model")]
    end

    subgraph SVC["Services · src/Helpers, src/Platform/Esp/Helpers"]
        CFG["ConfigFile + FileSystem<br/>(LittleFS)"]
        TIME["TimeProvider<br/>(DS3231 RTC)"]
        FUEL["FuelRefillTracker"]
        WIFI["WifiManager"]
        WEB["WebServer<br/>HTTP + WebSocket endpoints"]
        API["DeviceApi / CarStateJson"]
        WSS["WebSocketSerial<br/>(bus log + diag console)"]
    end

    subgraph DIAG["Diagnostics · src/Protocol/Uds, src/Helpers/PSADiag"]
        PSAD["PsaDiagLib<br/>(interactive diag over /ws)"]
        UDS["UdsChannel (ISO-TP)"]
        LOCK["UdsJobLock"]
        JOBS["NacUrlJob · HeadUnitVinJob"]
    end

    CLIENT(["Browser / NAC web app"])

    VANBUS <--> LPVAN & TSS & HULP
    CANSRC <--> TWAI & MCP
    CANDST <--> TWAI

    LPVAN & TSS & HULP --> VANTL
    TWAI & MCP --> CANTL_S
    TWAI --> CANTL_D

    VANTL --> P2001
    CANTL_S --> P2004
    CANTL_D --> P2004 & P2010

    P2001 & P2004 & P2010 --- HANDLERS
    P2001 & P2004 & P2010 --- SCHED
    HANDLERS <--> CS

    RT --> P2001 & P2004 & P2010
    RT -. periodic hook .-> TIME & WEB & FUEL
    RT -. diag hooks .-> PSAD & UDS

    CFG <--> CS
    TIME <--> CS
    API <--> CS
    API --> CFG
    WEB --> API
    WEB --> WSS
    WEB --> JOBS
    WIFI --- WEB
    CLIENT <-->|"HTTP · WebSocket"| WEB

    PSAD --> CANTL_D
    UDS --> CANTL_D
    JOBS --> UDS
    JOBS --- LOCK
    PSAD -. busy check .-> LOCK
```

Only one source and one destination protocol instance exist at a time; the drawing shows all options. Which VAN or CAN driver is built is decided at compile time by the board (`BoardConfig_*.h`, `BOARD_SECOND_CAN_TYPE`, `CONFIG_IDF_TARGET_*`).

### Layer responsibilities

| Layer | Key types | Responsibility |
|---|---|---|
| Bus drivers | `IVanMessageSender`/`IVanMessageReceiver`, `ICanMessageSender` | Talk to the hardware: LP core / TSS463 / ULP+RMT for VAN, TWAI / MCP2515 for CAN. VAN timing (ACK, reply request, arbitration) lives here. |
| Transport | `ITransportLayer` (`VANTransportLayer`, `CANTransportLayer`, `*OnSerial` variants) | Uniform `SendMessage` / `ReceiveMessage` on `BusMessage`, bus logging hook. VAN TX is queued and sent by its own `VAN-TxTask` with retries; CAN TX is synchronous. |
| Protocol | `IProtocolHandler` (`AEE2001ComfortBus`, `AEE2004ComfortBus`, `AEE2010ComfortBus`) | Tag received frames with a `ProtocolType`, decide what to forward, dispatch to message handlers, react to signals, own a `MessageScheduler`. |
| Message handlers | `MessageHandler_<ID>_<Gen>` in `Handlers/<ECU>/`, frame layouts in `Structs/` | One class per bus ID: `Parse` raw bytes into `CarState`, `Generate` raw bytes from `CarState`. Kept in a `std::tuple`, dispatched at compile time. |
| Application | `BridgeRuntime`, `CarState` | The receive → forward/parse → generate → send loop, shared by the ESP and native builds. |
| Services | `ConfigFile`, `TimeProvider`, `WebServer`, `DeviceApi`, `WifiManager`, `FuelRefillTracker` | Persistence, clock, Wi-Fi AP, HTTP/WebSocket API for the NAC app and setup pages. |
| Diagnostics | `PsaDiagLib`, `UdsChannel`, `UdsJobLock`, `NacUrlJob`, `HeadUnitVinJob` | Talk UDS/KWP over ISO-TP to ECUs on the destination bus, from the web console or as automated jobs. |

## 3. Boot sequence

`app_main()` in `src/Platform/Esp/main.cpp` builds everything as heap-allocated globals, then starts four FreeRTOS tasks and returns.

```mermaid
sequenceDiagram
    autonumber
    participant M as app_main
    participant FS as FileSystem / ConfigFile
    participant CS as CarState
    participant S as Services
    participant P as Protocols + Transports
    participant D as Diagnostics
    participant R as BridgeRuntime
    participant T as FreeRTOS tasks

    M->>CS: new CarState()
    M->>FS: Init LittleFS, Read config (Write defaults if missing)
    FS->>CS: SOURCE_PROTOCOL, DESTINATION_PROTOCOL, feature flags
    M->>S: TimeProvider.Start(), FuelRefillTracker
    M->>S: WebSocketSerial, WifiManager.Start(), DeviceApi, WebServer.CreateWebServer()
    M->>M: CanTransceiverControl.WakeUp()
    M->>P: Source: VAN adapter + VANTransportLayer + AEE2001ComfortBus<br/>or CAN sender + CANTransportLayer + AEE2004ComfortBus
    M->>P: Destination: TWAI + CANTransportLayer + AEE2004 / AEE2010ComfortBus
    Note over M,P: abort if either handler is null (unsupported pair)
    M->>P: SetLoggerFunction on both transports (WebSocket bus log)
    M->>D: PsaDiagLib, UdsChannel, NacUrlJob, HeadUnitVinJob (all on destination transport)
    M->>R: new BridgeRuntime(carState, clock, source, destination, hooks)
    M->>R: Initialize() → RegisterMessageHandlers on both sides
    M->>T: create ReadSource, ReadDestination, SendToSource, SendToDestination
```

`BridgeRuntime::Initialize()` wires the signal callbacks: the **source** handlers get a trampoline that forwards every `ImmediateSignal` to the **destination** protocol; the destination handlers get an empty callback.

## 4. Runtime tasks

All four bridge tasks are pinned to core 0 and are thin loops around one `BridgeRuntime` method:

| Task | Priority | Loop body | Idle behaviour |
|---|---|---|---|
| `ReadSource` | 5 (highest) | `ProcessSourceOnce()` | yields after a frame, else 10 ms delay |
| `SendToDestination` | 4 | `ProcessDestinationOutputOnce()` (also runs the periodic hook) | 10 ms delay |
| `SendToSource` | 2 | `ProcessSourceOutputOnce()` | 10 ms delay |
| `ReadDestination` | 1 | `ProcessDestinationOnce()`, then `NacUrlJob::Process`, `HeadUnitVinJob::Process` | yields after a frame, else 10 ms delay |

Additional tasks outside the bridge loop: `VAN-TxTask` (priority 10, inside `VANTransportLayer`), the ESP-IDF HTTP server task, Wi-Fi, and the LP core / ULP programs on VAN boards.

```mermaid
flowchart LR
    subgraph core0["Core 0 · bridge tasks"]
        RS["ReadSource (5)"]
        SD["SendToDestination (4)"]
        SS["SendToSource (2)"]
        RD["ReadDestination (1)"]
    end
    VTX["VAN-TxTask (10)"]
    HTTPD["httpd task"]
    LP["LP core / ULP<br/>(bit timing)"]

    RS -->|forward to dest| CANTX["destination CAN TX"]
    SD -->|scheduler| CANTX
    SS -->|scheduler| VQ[["VAN TX queue"]]
    RS -. source feedback .-> VQ
    VQ --> VTX --> LP
    HTTPD -->|DeviceApi / signals| CSX[("CarState")]
    RS & RD -->|Parse| CSX
    SD & SS -->|Generate| CSX
```

`CarState` is read and written by several tasks and the HTTP server without a global lock, so keep shared fields simple and avoid multi-field invariants. `MessageScheduler` protects its own map with a recursive mutex.

## 5. Message flow

### 5.1 Receive path

```mermaid
flowchart TD
    A["Transport.ReceiveMessage()"] --> B["Protocol.ReceiveMessage()<br/>sets message.protocol"]
    B --> C{"id == 0?"}
    C -- yes --> Z["ignore"]
    C -- no --> D{"Which side?"}

    D -- source --> S1["sourceMessage hook<br/>(WebSocket log, console print)"]
    S1 --> S2{"destination.CanAcceptMessage?"}
    S2 -- yes --> S3["destination.HandleForwardedMessage<br/>→ send unchanged on destination bus"]
    S2 -- no --> S4{"source.CanParseMessage?<br/>(ID in handler tuple)"}
    S4 -- yes --> S5["source.ParseMessage<br/>→ MessageHandler_XXX::Parse → CarState"]
    S4 -- no --> Z

    D -- destination --> D1{"destinationClaim hook:<br/>UDS job running and<br/>frame matches its rx id?"}
    D1 -- yes --> D2["UdsChannel.Receive → job"]
    D1 -- no --> D3{"source.CanAcceptMessage?"}
    D3 -- yes --> D4["source.HandleForwardedMessage<br/>→ send on source bus"]
    D3 -- no --> D5["destination.ParseMessage if supported"]
    D5 --> D6{"CarState.DiagConnected?"}
    D6 -- yes --> D7["diagnostic hook → PsaDiagLib"]
    D6 -- no --> Z2["done"]

    S5 -. "handler emits" .-> SIG["ImmediateSignal / FeedbackSignal"]
```

Forwarding rules live in each protocol's `CanAcceptMessage`:

- **AEE2004** accepts all AEE2004 frames, plus selected AEE2010 diagnostic IDs (VTH, MATT) so replies can reach the original car.
- **AEE2010** accepts all AEE2010 frames, plus a whitelist of AEE2004 IDs that are identical on both generations (e.g. `0x1E1`, `0x297`, `0x3E0`, `0x120`, `0x0A2`).
- **AEE2001** accepts nothing; VAN frames always go through `CarState`.

### 5.2 Generate and send path

```mermaid
sequenceDiagram
    participant Task as SendTo* task
    participant RT as BridgeRuntime
    participant P as ComfortBus
    participant H as MessageHandler_XXX
    participant SCH as MessageScheduler
    participant TL as Transport

    Task->>RT: Process*OutputOnce()
    RT->>RT: CurrenTime = clock.NowMs()<br/>periodic hook (time, web, fuel)
    RT->>P: GenerateMessages(direction)
    loop every handler in tuple
        P->>SCH: ShouldGenerateMessage(id, now)?
        alt due (or never scheduled)
            P->>H: Generate(carState)
            H-->>P: BusMessage (id, data, periodicity, offset)
            P->>SCH: AddOrUpdateMessage(msg)
        end
    end
    RT->>P: UpdateMessages(now)
    P->>SCH: Update(now, transport)
    SCH->>TL: SendMessage(msg) for each due + active message
```

- A handler's `BusMessage` template carries `periodicityMs` and `offsetMs`; the first send is at `now + offsetMs`, then every `periodicityMs`. Missed slots are skipped, not burst.
- `isActive = false` keeps a message scheduled but silent.
- AEE2004/AEE2010 generate from the whole tuple in the `Destination` direction. AEE2001 generates a fixed set of VAN frames (AAS, A/C, EMF) in the `Source` direction, plus popup and trip-reset helpers.

### 5.3 Signals

Signals let a parse on one side cause an immediate reaction instead of waiting for the next scheduled slot.

```mermaid
flowchart LR
    subgraph Source protocol
        HS["MessageHandler Parse()"]
    end
    subgraph Destination protocol
        PI["ProcessImmediateSignal()"]
        SIM["SendImmediateMessage(id)<br/>Generate → scheduler → send now"]
    end
    subgraph Same protocol
        HF["HandleFeedbackSignal()"]
        ACT["query module · save config ·<br/>set clock · reset trip"]
    end

    HS -- "ImmediateSignal<br/>(RadioRemote, ReverseChanged,<br/>SpeedAndRpm, PopupMessage, ...)" --> TR["BridgeRuntime trampoline"] --> PI --> SIM
    HS -- "FeedbackSignal<br/>(QueryParkingRadarData,<br/>CarSettingsChanged, ...)" --> HF --> ACT
    WEBAPI["DeviceApi (web)"] -- "ImmediateSignal<br/>(RadioRemote, StartVinRead)" --> SITD["SendImmediateSignalToDestination"] --> PI
    SITD -- StartVinRead --> VIN["HeadUnitVinJob.Start"]
```

- **`ImmediateSignal`** crosses protocols: source → destination (e.g. reverse engaged on VAN → send `0x0F6`/`0x036` on CAN now).
- **`FeedbackSignal`** stays inside the emitting protocol (e.g. AEE2001 sends a VAN query frame for parking radar or A/C data; AEE2004/2010 write the config when settings changed).
- Callbacks must be registered in each protocol's `RegisterMessageHandlers` for handlers that emit signals.

## 6. Web, configuration and diagnostics

```mermaid
flowchart LR
    NAC(["NAC web app<br/>(Qt WebKit)"])
    PC(["Setup page / PC browser"])

    subgraph WebServer
        STATIC["StaticPageEndpoints<br/>carstate / monitor pages"]
        APPWS["AppWebSocketEndpoint /<br/>HTML loader, app-bundle,<br/>?api=1 API_COMMANDS"]
        DEV["DeviceApiEndpoints<br/>CarStateEndpoints<br/>FuelTrackerEndpoints<br/>NacUrlEndpoints"]
        DIAGWS["DiagWebSocketEndpoint /ws"]
        OTA["OtaUpdateEndpoint<br/>POST /api/update"]
    end

    NAC --> APPWS
    PC --> STATIC
    PC --> DEV & DIAGWS & OTA
    APPWS & DEV --> API["DeviceApi · CarStateJson"]
    API --> CS[("CarState")]
    API --> CFG["ConfigFile → LittleFS"]
    DIAGWS --> WSS["WebSocketSerial"]
    WSS <--> PSAD["PsaDiagLib"]
    WSS -. bus log lines .- TLOG["transport logger<br/>(LogNetwork / LogDirection)"]
    DEV --> NACJ["NacUrlJob"]
```

- **Configuration**: `ConfigFile` reads/writes JSON on LittleFS into `CarState` fields. Protocol choice, emulation flags and head-unit options are all here. Handlers set `CarState::SAVE_CONFIG` and raise `CarSettingsChanged` / `VinReadComplete` to persist changes.
- **NAC web app**: served through an HTML loader and a bootloader that pulls `app.js` over the WebSocket (`docs/WEBSOCKET-APP.md`); all API traffic is WebSocket JSON, except firmware upload.
- **Bus log**: both transports call a logger; when the web console selects a network and direction (`CarState::LogNetwork`/`LogDirection`), frames are streamed as text through `WebSocketSerial`. Direction 3 streams both directions of the network, each line prefixed with `<` (received by the bridge) or `>` (sent by it); a single direction keeps the plain `ID data` line.
- **Diagnostics**: two users share the destination bus.
  - `PsaDiagLib` is the interactive console behind `/ws`. While `CarState::DiagConnected` is set, destination frames are passed to it through the diagnostic hook.
  - `UdsChannel` (ISO-TP) is used by automated jobs (`NacUrlJob`, `HeadUnitVinJob`). A job takes `UdsJobLock`; while held, the `destinationClaim` hook routes matching reply frames only to the job, and `PsaDiagLib` sees the bus as busy.

## 7. Native host build

`src/Platform/Native/main.cpp` reuses `BridgeRuntime` and the protocol classes with `FileReplayTransport` (feeds a captured log as received frames, records transmitted frames) and `SimulatedClock`. It calls `BridgeRuntime::ProcessOnce()`, which runs all four steps in sequence, so protocol logic can be debugged on a PC without hardware. See `NATIVE_DEBUGGING.md`.

```mermaid
flowchart LR
    CAP["capture.txt"] --> FRT1["FileReplayTransport<br/>(source)"]
    FRT1 --> RT["BridgeRuntime.ProcessOnce()"]
    RT --> FRT2["FileReplayTransport<br/>(destination)"]
    FRT2 --> OUT["transmitted.txt"]
    CLK["SimulatedClock"] --> RT
```

## 8. Where to start for common changes

| Change | Start here |
|---|---|
| Support a new bus message | `src/Protocol/<Gen>/Handlers/<ECU>/`, add to the tuple in `<Gen>ComfortBus.hpp` (recipe in `AGENTS.md`) |
| Change what is forwarded unchanged | `<Gen>ComfortBus::CanAcceptMessage` of the *receiving* side |
| React instantly to an event | emit `ImmediateSignal` in the handler, handle it in the destination's `ProcessImmediateSignal` |
| New user setting | `CarState.hpp` + `ConfigFile.cpp` (+ web app / `DeviceApi` if exposed) |
| New board / pinout / driver | `BoardConfig_*.h`, driver selection in `main.cpp` |
| VAN timing or ACK behaviour | read `docs/VAN-LP-CORE-ARCHITECTURE.md` first |
| New web API command | `AppWebSocketEndpoint.cpp` `API_COMMANDS`, `DeviceApi`, plus webapp bridge, mocks and `*_PAGE.md` |
