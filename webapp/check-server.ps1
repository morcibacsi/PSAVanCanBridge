# PC-only transport checks; no URL reservation changes are made.
param([int]$Port = 18765, [string]$HostName = 'localhost')

$ErrorActionPreference = 'Stop'
$prefix = "http://${HostName}:$Port/a/"
$reportPath = Join-Path ([IO.Path]::GetTempPath()) ('nac-app-check-' + [Guid]::NewGuid().ToString('N'))
$job = Start-Job -ScriptBlock {
    param($Script, $Prefix, $Reports)
    & $Script -Prefix $Prefix -ReportDirectory $Reports
} -ArgumentList (Join-Path $PSScriptRoot 'http-sys-websocket-app-server.ps1'), $prefix, $reportPath

function Invoke-CheckTransfer {
    param([string]$Query, [string]$Report, [int]$PartialChunks = 0, [int]$ExpectedOffset = 0)
    $socket = [Net.WebSockets.ClientWebSocket]::new()
    $timeout = [Threading.CancellationTokenSource]::new(10000)
    $stream = [IO.MemoryStream]::new()
    try {
        $socket.ConnectAsync([Uri]("ws://${HostName}:$Port/a" + $Query), $timeout.Token).GetAwaiter().GetResult() | Out-Null
        if ($Report) {
            $bytes = [Text.Encoding]::UTF8.GetBytes($Report)
            $socket.SendAsync([ArraySegment[byte]]::new($bytes),
                [Net.WebSockets.WebSocketMessageType]::Text, $true, $timeout.Token).GetAwaiter().GetResult() | Out-Null
        }
        $buffer = [byte[]]::new(1024)
        do {
            $received = $socket.ReceiveAsync([ArraySegment[byte]]::new($buffer), $timeout.Token).GetAwaiter().GetResult()
            if ($received.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) {
                throw 'Expected text response.'
            }
            $stream.Write($buffer, 0, $received.Count)
        } while (-not $received.EndOfMessage)
        $text = [Text.Encoding]::UTF8.GetString($stream.ToArray())
        if ($Query -match 'transfer=chunks-v1') {
            $header = $text | ConvertFrom-Json
            if ($header.transfer -cne 'chunks-v1' -or $header.totalBytes -lt 1 -or $header.totalBytes -gt 524288) {
                throw 'Invalid chunk header.'
            }
            if ($header.offset -ne $ExpectedOffset -or $header.bundleId -cnotmatch '^[a-f0-9]{32}$') {
                throw 'Invalid resume metadata.'
            }
            $stream.SetLength(0)
            $messages = 0
            $remaining = $header.totalBytes - $header.offset
            while ($stream.Length -lt $remaining) {
                $timeout.CancelAfter(10000)
                $chunkBytes = 0
                do {
                    $received = $socket.ReceiveAsync([ArraySegment[byte]]::new($buffer), $timeout.Token).GetAwaiter().GetResult()
                    if ($received.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) { throw 'Expected app chunk.' }
                    $chunkBytes += $received.Count
                    $stream.Write($buffer, 0, $received.Count)
                } while (-not $received.EndOfMessage)
                if ($chunkBytes -lt 1 -or $chunkBytes -gt 8192 -or $stream.Length -gt $remaining) {
                    throw 'Invalid app chunk length.'
                }
                $messages += 1
                if ($PartialChunks -gt 0 -and $messages -eq $PartialChunks) {
                    $socket.Abort()
                    return @{header = $header; text = [Text.Encoding]::UTF8.GetString($stream.ToArray())}
                }
            }
            if ($remaining -gt 8192 -and $messages -lt 2) { throw 'Expected multiple complete app messages.' }
            $text = [Text.Encoding]::UTF8.GetString($stream.ToArray())
        }
        $socket.CloseAsync([Net.WebSockets.WebSocketCloseStatus]::NormalClosure,
            'Check complete', $timeout.Token).GetAwaiter().GetResult() | Out-Null
        return $text
    } finally {
        $stream.Dispose()
        $timeout.Dispose()
        $socket.Dispose()
    }
}

try {
    $ready = $false
    for ($attempt = 0; $attempt -lt 50; $attempt += 1) {
        if ($job.State -in @('Failed', 'Completed')) {
            Receive-Job $job
            throw 'Check server could not start. The local HTTP.sys prefix may require elevation.'
        }
        try {
            $page = Invoke-WebRequest -Uri $prefix -UseBasicParsing -TimeoutSec 1
            if ($page.Content -match 'Connecting to the application') { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 100 }
    }
    if (-not $ready) { throw 'Check server did not become ready.' }
    $source = Invoke-CheckTransfer
    if ($source -cne [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'bootloader.js'))) {
        throw 'Bootloader response differs from the source file.'
    }
    $reply = Invoke-CheckTransfer -Query '?resource=app-bundle' | ConvertFrom-Json
    if ($reply.ok -ne $true -or $reply.id -cne 'app-bundle' -or $reply.type -cne 'js' -or
        $reply.content -cne [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'app/dist/app.js'))) {
        throw 'App bundle response differs from the build output.'
    }
    $chunkReply = Invoke-CheckTransfer -Query '?resource=app-bundle&transfer=chunks-v1' | ConvertFrom-Json
    if ($chunkReply.content -cne $reply.content) { throw 'Chunked app differs from the legacy app response.' }
    # Drop two sockets partway through, then reconstruct only the unsent suffix.
    $partial = Invoke-CheckTransfer -Query '?resource=app-bundle&transfer=chunks-v1' -PartialChunks 3
    $resumeQuery = '?resource=app-bundle&transfer=chunks-v1&offset=' + $partial.text.Length + '&bundleId=' + $partial.header.bundleId
    $second = Invoke-CheckTransfer -Query $resumeQuery -ExpectedOffset $partial.text.Length -PartialChunks 5
    $prefix = $partial.text + $second.text
    $resumeQuery = '?resource=app-bundle&transfer=chunks-v1&offset=' + $prefix.Length + '&bundleId=' + $partial.header.bundleId
    $suffix = Invoke-CheckTransfer -Query $resumeQuery -ExpectedOffset $prefix.Length
    $resumedReply = ($prefix + $suffix) | ConvertFrom-Json
    if ($resumedReply.content -cne $chunkReply.content) { throw 'Resumed bundle differs after two interruptions.' }
    $changedQuery = '?resource=app-bundle&transfer=chunks-v1&offset=8192&bundleId=' + ('0' * 32)
    $changedReply = Invoke-CheckTransfer -Query $changedQuery | ConvertFrom-Json
    if ($changedReply.content -cne $chunkReply.content) { throw 'Mismatching bundle ID did not restart from zero.' }
    foreach ($id in @('missing', '../AGENTS.md', 'APP-BUNDLE', 'app/dist/app.js', '')) {
        $reply = Invoke-CheckTransfer -Query ('?resource=' + [Uri]::EscapeDataString($id)) | ConvertFrom-Json
        if ($reply.ok -ne $false) { throw "Invalid resource was accepted: $id" }
    }
    # App API: reads answered from data/api and the PC clock; writes and unknown paths refused.
    $config = Invoke-CheckTransfer -Query '?api=1' -Report '{"method":"GET","path":"config.json","data":null}' | ConvertFrom-Json
    if ($config.ok -ne $true -or $null -eq $config.data.SOURCE_PROTOCOL) { throw 'Setup GET config.json failed.' }
    $time = Invoke-CheckTransfer -Query '?api=1' -Report '{"method":"GET","path":"time","data":null}' | ConvertFrom-Json
    if ($time.ok -ne $true -or $time.data.year -ne (Get-Date).Year) { throw 'Setup GET time failed.' }
    $car = Invoke-CheckTransfer -Query '?api=1' -Report '{"method":"GET","path":"carstate.json","data":null}' | ConvertFrom-Json
    if ($car.ok -ne $true -or $null -eq $car.data.Odometer) { throw 'Dashboard GET carstate.json failed.' }
    $fuel = Invoke-CheckTransfer -Query '?api=1' -Report '{"method":"GET","path":"fuel_tracker.json","data":null}' | ConvertFrom-Json
    if ($fuel.ok -ne $true -or $null -eq $fuel.data.checkpoint) { throw 'Dashboard GET fuel_tracker.json failed.' }
    $remote = Invoke-CheckTransfer -Query '?api=1' -Report '{"method":"POST","path":"multimediaControl","data":{"action":"mute"}}' | ConvertFrom-Json
    if ($remote.ok -ne $false -or $remote.error -notmatch 'connected bridge') {
        throw 'Multimedia command did not return the explicit PC refusal fixture.'
    }
    foreach ($write in @('{"method":"POST","path":"config","data":{}}', '{"method":"GET","path":"reboot","data":null}',
        '{"method":"DELETE","path":"fuel_tracker.json","data":null}', '{"method":"GET","path":"../AGENTS.md","data":null}',
        '{"method":"POST","path":"nacUrl","data":{"action":"read"}}', '{"method":"GET","path":"nacUrl","data":null}')) {
        $refused = Invoke-CheckTransfer -Query '?api=1' -Report $write | ConvertFrom-Json
        if ($refused.ok -ne $false) { throw "PC test server accepted a write: $write" }
    }
    $report = @{kind = 'bridge-inspection'; text = 'Synthetic PC check; no native bridges called.'} | ConvertTo-Json -Compress
    $ack = Invoke-CheckTransfer -Query '?report=1' -Report $report | ConvertFrom-Json
    if ($ack.ok -ne $true -or -not (Test-Path -LiteralPath (Join-Path $reportPath 'latest.txt'))) {
        throw 'Report acknowledgement or latest.txt missing.'
    }
    Write-Output 'Server checks passed: HTTP smoke page, bootloader, fixed app bundle, invalid IDs, read-only app API (Setup and Dashboard), report acknowledgement and latest.txt.'
} finally {
    Stop-Job $job
    $log = Receive-Job $job -ErrorAction Continue
    Remove-Job $job
    if ($log -match 'REPORT SAVED') { Write-Output 'REPORT SAVED confirmed in server log.' }
    # Only known synthetic report files in this unique temporary directory are removed.
    if (Test-Path -LiteralPath $reportPath) {
        Get-ChildItem -LiteralPath $reportPath -File | Remove-Item -Force
        Remove-Item -LiteralPath $reportPath
    }
}
