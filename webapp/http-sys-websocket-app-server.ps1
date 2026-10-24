param(
    [ValidateSet('Serve', 'Reserve', 'RemoveReservation')]
    [string]$Action = 'Serve',
    # Every address of the PC by default; give a host (for example
    # http://0xc0a80105:80/a/) to serve only that address.
    [string]$Prefix = 'http://+:80/a/',
    [string]$AppScript = (Join-Path $PSScriptRoot 'bootloader.js'),
    [string]$ReportDirectory = (Join-Path $PSScriptRoot 'browser-evidence\live-reports'),
    # Files answered to the app API reads (PC testing; read-only): config.json,
    # carstate.json, fuel_tracker.json and multimedia.json.
    [string]$ApiDirectory = (Join-Path $PSScriptRoot 'data\api')
)

$ErrorActionPreference = 'Stop'
if (-not $Prefix.StartsWith('http://') -or -not $Prefix.EndsWith('/')) {
    throw 'Prefix must be an HTTP URL ending in a slash.'
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
$sid = $identity.User.Value

if ($Action -ne 'Serve') {
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'URL reservation changes require an elevated PowerShell window.'
    }
    $reservation = & netsh.exe http show urlacl "url=$Prefix" 2>&1
    $reservationExists = $LASTEXITCODE -eq 0
    if ($Action -eq 'Reserve') {
        if ($reservationExists) {
            if (($reservation -join "`n") -notlike "*$sid*") {
                throw "An existing reservation belongs to another identity: $Prefix"
            }
            Write-Host "Reservation already exists for this user: $Prefix"
            return
        }
        & netsh.exe http add urlacl "url=$Prefix" "sddl=D:(A;;GX;;;$sid)"
    } else {
        if (-not $reservationExists) {
            Write-Host "No reservation to remove: $Prefix"
            return
        }
        if (($reservation -join "`n") -notlike "*$sid*") {
            throw 'Refusing to remove a reservation belonging to another identity.'
        }
        & netsh.exe http delete urlacl "url=$Prefix"
    }
    if ($LASTEXITCODE -ne 0) {
        throw "netsh failed with exit code $LASTEXITCODE."
    }
    return
}

if (-not (Test-Path -LiteralPath $AppScript -PathType Leaf)) {
    throw "Application script does not exist: $AppScript"
}

function Get-NacAppBundle {
    param([string]$Id)

    try {
        if ($Id -cne 'app-bundle') { throw 'Unknown app resource.' }
        # One fixed build output, read on every request so edits need no restart.
        $checkedPath = $PSScriptRoot
        foreach ($part in @('app', 'dist', 'app.js')) {
            $checkedPath = Join-Path $checkedPath $part
            $item = Get-Item -LiteralPath $checkedPath -Force
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw 'Resource links are not allowed.'
            }
        }
        $resourcePath = $checkedPath
        if (-not (Test-Path -LiteralPath $resourcePath -PathType Leaf)) {
            throw 'Resource file is missing.'
        }
        if ((Get-Item -LiteralPath $resourcePath).Length -gt 262144) {
            throw 'Resource exceeds 256 KiB.'
        }
        $utf8 = [Text.UTF8Encoding]::new($false, $true)
        $content = [IO.File]::ReadAllText($resourcePath, $utf8)
        if ($utf8.GetByteCount($content) -gt 262144) { throw 'Resource exceeds 256 KiB.' }
        $reply = @{ok = $true; id = 'app-bundle'; type = 'js'; content = $content} |
            ConvertTo-Json -Compress -Depth 4
        if ($utf8.GetByteCount($reply) -gt 524288) {
            throw 'Encoded resource response exceeds 512 KiB.'
        }
        return $reply
    } catch {
        Write-Warning "Resource failed id=$Id reason=$($_.Exception.Message)"
        return (@{ok = $false; id = $Id; error = 'App bundle unavailable. Check the PC server log and rebuild the app.'} |
            ConvertTo-Json -Compress)
    }
}

# App API for PC testing (Setup, Dashboard and Multimedia): answers the reads from fixed files in
# -ApiDirectory and GET time from the PC clock. Saving, clock changes, VIN reads, restarts
# and fuel-history deletion need the ESP32 bridge.
function Receive-NacApiRequest {
    param(
        [Net.WebSockets.WebSocket]$ApiSocket,
        [Threading.CancellationToken]$CancellationToken
    )

    $stream = [IO.MemoryStream]::new()
    try {
        $buffer = [byte[]]::new(4096)
        do {
            $result = $ApiSocket.ReceiveAsync([ArraySegment[byte]]::new($buffer),
                $CancellationToken).GetAwaiter().GetResult()
            if ($result.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) {
                throw 'Expected a text request.'
            }
            if ($stream.Length + $result.Count -gt 65536) {
                throw 'Request exceeds the 64 KiB limit.'
            }
            $stream.Write($buffer, 0, $result.Count)
        } while (-not $result.EndOfMessage)
        $utf8 = [Text.UTF8Encoding]::new($false, $true)
        $request = $utf8.GetString($stream.ToArray()) | ConvertFrom-Json
        $command = "$($request.method) $($request.path)"
        Write-Host "API REQUEST $command"
          if ($command -ceq 'POST multimediaControl') {
              # Explicit refusal fixture: PC tests must never pretend to control a NAC.
              $fixture = Join-Path $ApiDirectory 'multimediaControl.json'
              $text = [IO.File]::ReadAllText($fixture, $utf8)
              $reply = $text | ConvertFrom-Json
              if ($reply.ok -ne $false -or $reply.error -isnot [string]) {
                  throw 'Invalid multimedia refusal fixture.'
              }
              return $text
          }
        # Fixed allowlist: requests never select filesystem paths.
        $files = @{'GET config.json' = 'config.json'; 'GET carstate.json' = 'carstate.json'
            'GET fuel_tracker.json' = 'fuel_tracker.json'; 'GET multimedia' = 'multimedia.json'}
        if ($files.ContainsKey($command) -and $command -cin @($files.Keys)) {
            $file = Join-Path $ApiDirectory $files[$command]
            if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
                # Like the firmware: no stored fuel history is data null, not an error.
                if ($command -ceq 'GET fuel_tracker.json') { return '{"ok":true,"data":null}' }
                throw "Missing test file $($files[$command])."
            }
            $text = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $file).Path, $utf8)
            $text | ConvertFrom-Json | Out-Null
            return '{"ok":true,"data":' + $text.Trim() + '}'
        }
        if ($command -ceq 'GET time') {
            $now = Get-Date
            return (@{ok = $true; data = [ordered]@{year = $now.Year; month = $now.Month; day = $now.Day
                hour = $now.Hour; minute = $now.Minute; second = $now.Second; firmware_version = 'PC test server'}} |
                ConvertTo-Json -Compress -Depth 4)
        }
        return (@{ok = $false; error = "PC test server is read-only: $command needs the bridge."} | ConvertTo-Json -Compress)
    } catch {
        Write-Warning "API request failed: $($_.Exception.Message)"
        return (@{ok = $false; error = 'The PC test server could not answer. Check its log.'} | ConvertTo-Json -Compress)
    } finally {
        $stream.Dispose()
    }
}

function Receive-NacReport {
    param(
        [Net.WebSockets.WebSocket]$ReportSocket,
        [Threading.CancellationToken]$CancellationToken,
        [string]$Peer
    )

    $stream = [IO.MemoryStream]::new()
    try {
        $buffer = [byte[]]::new(4096)
        do {
            $result = $ReportSocket.ReceiveAsync([ArraySegment[byte]]::new($buffer),
                $CancellationToken).GetAwaiter().GetResult()
            if ($result.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) {
                throw 'Expected a text report.'
            }
            if ($stream.Length + $result.Count -gt 4194304) {
                throw 'Transfer exceeds the 4 MiB limit.'
            }
            $stream.Write($buffer, 0, $result.Count)
        } while (-not $result.EndOfMessage)
        $utf8 = [Text.UTF8Encoding]::new($false, $true)
        $report = $utf8.GetString($stream.ToArray()) | ConvertFrom-Json
        if ($report.kind -notin @('bridge-inspection', 'device-info', 'bridge-snapshot', 'javascript-files') -or
            $report.text -isnot [string]) {
            throw 'Invalid report kind or text.'
        }
        $directory = [IO.Path]::GetFullPath($ReportDirectory)
        [IO.Directory]::CreateDirectory($directory) | Out-Null
        $now = [DateTime]::UtcNow
        $name = $now.ToString('yyyyMMddTHHmmssfff') + '-' +
            [Guid]::NewGuid().ToString('N').Substring(0, 8)
        $exportNames = @('factory-index.html', 'factory-scripts.min.js', 'navigation-wrappers.txt')
        if ($report.kind -eq 'javascript-files') {
            $seen = @{}
            foreach ($file in $report.files) {
                if ($file.name -notin $exportNames -or $file.text -isnot [string] -or
                    $seen.ContainsKey($file.name)) {
                    throw 'Invalid or duplicate JavaScript export filename.'
                }
                $seen[$file.name] = $true
            }
            $exportDirectory = Join-Path $directory "$name-sources"
            [IO.Directory]::CreateDirectory($exportDirectory) | Out-Null
            foreach ($file in $report.files) {
                [IO.File]::WriteAllText((Join-Path $exportDirectory $file.name), $file.text, $utf8)
            }
            Write-Host "SOURCES SAVED directory=$exportDirectory"
        } elseif ($stream.Length -gt 131072) {
            throw 'Report exceeds the 128 KiB limit.'
        }
        $saved = [ordered]@{
            receivedAt = $now.ToString('o')
            peer = $Peer
            kind = $report.kind
            text = $report.text
        }
        $json = $saved | ConvertTo-Json -Depth 4
        $readable = "Received: $($saved.receivedAt)`r`nPeer: $Peer`r`nKind: $($report.kind)`r`n`r`n$($report.text)"
        [IO.File]::WriteAllText((Join-Path $directory "$name.json"), $json, $utf8)
        [IO.File]::WriteAllText((Join-Path $directory "$name.txt"), $readable, $utf8)
        [IO.File]::WriteAllText((Join-Path $directory 'latest.txt'), $readable, $utf8)
        Write-Host "REPORT SAVED kind=$($report.kind) file=$(Join-Path $directory "$name.txt")"
        return (@{ok = $true; file = "$name.txt"} | ConvertTo-Json -Compress)
    } finally {
        $stream.Dispose()
    }
}

$prefixMatch = [regex]::Match($Prefix, '^http://([^/:]+)(?::(\d+))?(/.*)$')
if (-not $prefixMatch.Success) {
    throw 'Prefix must look like http://host:port/path/.'
}
$prefixHost = $prefixMatch.Groups[1].Value
$prefixPort = if ($prefixMatch.Groups[2].Success) { [int]$prefixMatch.Groups[2].Value } else { 80 }
$prefixPath = $prefixMatch.Groups[3].Value

# The value to telecode into the NAC for one PC address: the NAC connects to the
# hexadecimal IPv4 host, and the bootloader takes its endpoint from that socket.
function Get-CalibrationUrl {
    param([Net.IPAddress]$Address)
    $hex = ($Address.GetAddressBytes() | ForEach-Object { $_.ToString('x2') }) -join ''
    $port = if ($prefixPort -ne 80) { ":$prefixPort" } else { '' }
    return "data:text/html,<body onload=new(WebSocket)('ws://0x$hex$port$($prefixPath.TrimEnd('/'))').onmessage=function(e){eval(e.data)}>"
}

# The PC's IPv4 addresses on interfaces that are up.
function Get-PcAddresses {
    [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        Where-Object { $_.OperationalStatus -eq 'Up' -and
                       $_.NetworkInterfaceType -ne [Net.NetworkInformation.NetworkInterfaceType]::Loopback } |
        ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
        Where-Object { $_.Address.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork } |
        ForEach-Object { $_.Address }
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add($Prefix)
# PC browsers normalize a hexadecimal IPv4 host before sending Host. Keep the
# original prefix for the NAC and register its dotted form too. A wildcard
# prefix (+ or *) already answers every host name.
$pcPrefix = $null
if ($prefixHost -imatch '^0x([0-9a-f]{8})$') {
    $hex = $Matches[1]
    $dotted = (0..3 | ForEach-Object { [Convert]::ToInt32($hex.Substring($_ * 2, 2), 16) }) -join '.'
    $pcPrefix = $Prefix.Substring(0, 7) + $dotted + $Prefix.Substring(7 + $prefixHost.Length)
    $listener.Prefixes.Add($pcPrefix)
}
try {
    try {
        $listener.Start()
    } catch [System.Net.HttpListenerException] {
        if ($_.Exception.NativeErrorCode -eq 5) {
            $requiredPrefixes = $listener.Prefixes -join ', '
            throw "HTTP.sys denied access. Start in elevated PowerShell, or reserve each prefix for this account explicitly: $requiredPrefixes"
        }
        throw
    }
    Write-Host "LISTENING $Prefix (WebSocket application; Ctrl+C to stop)"
    if ($pcPrefix) {
        Write-Host "PC ALIAS $pcPrefix (normalized browser host)"
    }
    $addresses = @()
    if ($prefixHost -in @('+', '*')) {
        $addresses = @(Get-PcAddresses)
        Write-Host "PC PAGE http://localhost:$prefixPort$prefixPath"
    } elseif ($pcPrefix) {
        $addresses = @([Net.IPAddress]::Parse(($pcPrefix -split '[/:]')[3]))
    } else {
        $parsed = $null
        if ([Net.IPAddress]::TryParse($prefixHost, [ref]$parsed) -and
            $parsed.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork) {
            $addresses = @($parsed)
        }
    }
    foreach ($address in $addresses) {
        $calibration = Get-CalibrationUrl $address
        Write-Host "PC ADDRESS $address -> NAC URL ($($calibration.Length) bytes, telecode it when the NAC is on this network):"
        Write-Host "  $calibration"
        if ($calibration.Length -gt 100) {
            Write-Host '  Longer than the 100-byte URL_PSA field: use port 80 and a shorter path.'
        }
    }
    while ($listener.IsListening) {
        $pending = $listener.GetContextAsync()
        while (-not $pending.IsCompleted) {
            Start-Sleep -Milliseconds 100
        }
        $context = $pending.GetAwaiter().GetResult()
        Write-Host "REQUEST peer=$($context.Request.RemoteEndPoint) websocket=$($context.Request.IsWebSocketRequest)"
        if (-not $context.Request.IsWebSocketRequest) {
            $page = @'
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PSA VAN-CAN Bridge tools</title>
<p>Connecting to the application...</p>
<script>
    var socket = new WebSocket('ws://' + location.host + location.pathname);
    socket.onmessage = function (e) { eval(e.data); };
    socket.onerror = function () { document.body.textContent = 'WebSocket failed'; };
</script>
'@
            $bytes = [Text.Encoding]::UTF8.GetBytes($page)
            try {
                $context.Response.ContentType = 'text/html; charset=utf-8'
                $context.Response.ContentLength64 = $bytes.Length
                $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
            } finally {
                $context.Response.Close()
            }
            continue
        }
        $socket = $null
        $timeout = [Threading.CancellationTokenSource]::new(5000)
        try {
            $accepted = $context.AcceptWebSocketAsync(
                [System.Management.Automation.Language.NullString]::Value).GetAwaiter().GetResult()
            $socket = $accepted.WebSocket
            $isReport = $context.Request.QueryString['report'] -eq '1'
            $isResource = $null -ne $context.Request.QueryString['resource']
            $isApi = $context.Request.QueryString['api'] -eq '1'
            if ($isApi) {
                $source = Receive-NacApiRequest -ApiSocket $socket -CancellationToken $timeout.Token
            } elseif ($isReport) {
                $source = Receive-NacReport -ReportSocket $socket -CancellationToken $timeout.Token `
                    -Peer $context.Request.RemoteEndPoint.ToString()
            } elseif ($isResource) {
                $source = Get-NacAppBundle -Id $context.Request.QueryString['resource']
            } else {
                $source = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $AppScript).Path)
            }
            $chunks = $isResource -and $context.Request.QueryString['resource'] -ceq 'app-bundle' -and
                $context.Request.QueryString['transfer'] -ceq 'chunks-v1' -and ($source | ConvertFrom-Json).ok -eq $true
            if ($chunks) {
                # Match the firmware's ASCII JSON envelope, including surrogate
                # escapes, so chunks never split a UTF-8 character.
                $source = [regex]::Replace($source, '[^\x00-\x7f]', {
                    param($match)
                    '\u{0:x4}' -f [int][char]$match.Value
                })
            }
            $bytes = [Text.Encoding]::UTF8.GetBytes($source)
            $sendLimit = if ($isResource) { 524288 } else { 65536 }
            if ($bytes.Length -gt $sendLimit) {
                throw "Response exceeds the $sendLimit byte payload limit."
            }
            if ($chunks) {
                $hash = [Security.Cryptography.SHA256]::Create()
                try {
                    $bundleId = ([BitConverter]::ToString($hash.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant().Substring(0, 32)
                } finally { $hash.Dispose() }
                $startOffset = 0
                $requestedOffset = $context.Request.QueryString['offset']
                if ($null -ne $requestedOffset) {
                    $parsedOffset = 0
                    if ($requestedOffset -cnotmatch '^[0-9]+$' -or
                        -not [int]::TryParse($requestedOffset, [ref]$parsedOffset) -or $parsedOffset -gt 524288 -or
                        $null -eq $context.Request.QueryString['bundleId']) {
                        $socket.CloseOutputAsync([Net.WebSockets.WebSocketCloseStatus]::InternalServerError,
                            'Invalid app resume request.', $timeout.Token).GetAwaiter().GetResult() | Out-Null
                        continue
                    }
                    if ($context.Request.QueryString['bundleId'] -ceq $bundleId -and $parsedOffset -lt $bytes.Length) {
                        $startOffset = $parsedOffset
                    }
                }
                $metadata = @{ok = $true; id = 'app-bundle'; type = 'js'; transfer = 'chunks-v1';
                    totalBytes = $bytes.Length; offset = $startOffset; bundleId = $bundleId} |
                    ConvertTo-Json -Compress
                $header = [Text.Encoding]::UTF8.GetBytes($metadata)
                $socket.SendAsync([ArraySegment[byte]]::new($header), [Net.WebSockets.WebSocketMessageType]::Text,
                    $true, $timeout.Token).GetAwaiter().GetResult() | Out-Null
                for ($offset = $startOffset; $offset -lt $bytes.Length; $offset += 8192) {
                    $timeout.CancelAfter(15000)
                    $count = [Math]::Min(8192, $bytes.Length - $offset)
                    $segment = [ArraySegment[byte]]::new($bytes, $offset, $count)
                    $socket.SendAsync($segment, [Net.WebSockets.WebSocketMessageType]::Text,
                        $true, $timeout.Token).GetAwaiter().GetResult() | Out-Null
                }
            } else {
                $segment = [ArraySegment[byte]]::new($bytes)
                $socket.SendAsync($segment, [Net.WebSockets.WebSocketMessageType]::Text,
                    $true, $timeout.Token).GetAwaiter().GetResult() | Out-Null
            }
            if ($isResource) {
                Write-Host "RESOURCE SENT id=$($context.Request.QueryString['resource']) bytes=$($bytes.Length)"
            } elseif ($isApi) {
                Write-Host "API REPLY SENT bytes=$($bytes.Length)"
            } elseif (-not $isReport) {
                Write-Host "APPLICATION SENT bytes=$($bytes.Length)"
            }
            $socket.CloseAsync([Net.WebSockets.WebSocketCloseStatus]::NormalClosure,
                'Transfer complete', $timeout.Token).GetAwaiter().GetResult() | Out-Null
        } catch {
            Write-Warning "Application transfer failed: $($_.Exception.Message)"
        } finally {
            if ($null -ne $socket) {
                $socket.Dispose()
            } else {
                $context.Response.Abort()
            }
            $timeout.Dispose()
        }
    }
} finally {
    $listener.Close()
}
