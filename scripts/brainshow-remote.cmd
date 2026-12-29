<# :
@echo off
rem For Windows: see brainshow-remote.sh. Usage: brainshow-remote.cmd user@server
powershell -NoProfile -ExecutionPolicy Bypass -Command "& ([scriptblock]::Create((Get-Content -Raw -LiteralPath '%~f0'))) %*"
exit /b
#>
$ErrorActionPreference = 'Stop'
$image = if ($env:BRAINSHOW_IMAGE) { $env:BRAINSHOW_IMAGE } else { 'ghcr.io/sapienza-brain-imaging-lab/brainshow' }

$server = if ($args.Count -gt 0) { $args[0] } else { Read-Host 'Server (user@server)' }

# The first port that is free
$port = 4030
while ($true) {
  $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
  try { $listener.Start(); $listener.Stop(); break } catch { $port++ }
}
$address = "http://127.0.0.1:$port"
$folder = '/tmp/brainshow-' + [guid]::NewGuid().ToString('N')

# Runs on the other computer. The one in brainshow-remote.sh must be the same
$script = @'
image=$1 folder=$2
index=$HOME/.local/share/brainshow-remote
clean() {
  podman rm --force --ignore --time 5 --cidfile "$folder/id"
  rm -rf "$folder"
} >/dev/null 2>&1
# Its name cannot be guessed: if it exists, it is not ours
mkdir -m 700 "$folder" || exit
trap clean EXIT
mkdir -p "$index" || exit
# All the folders that can contain datasets, with the same paths in the container
mounts=()
for path in /*; do
  case $path in
    /app | /bin | /boot | /dev | /etc | /lib* | /lost+found | /proc | /root | /run) ;;
    /sbin | /snap | /sys | /tmp | /usr | /var) ;;
    *) if [ -d "$path" ] && [ ! -L "$path" ]; then mounts+=(-v "$path:$path:ro"); fi ;;
  esac
done
# The user is the same inside and outside, with the same groups. A container that is still
# running is replaced, because two of them cannot share the index
podman run --rm --name brainshow-remote --replace --cidfile "$folder/id" --pull newer \
  --network none --read-only --cap-drop all --security-opt no-new-privileges \
  --userns keep-id:uid=1000,gid=1000 --group-add keep-groups \
  -v "$index:/run/index" -e BIDS_DATABASE=/run/index/index.sqlite \
  -v "$folder:/run/socket" "${mounts[@]}" "$image" --socket /run/socket/socket </dev/null &
server=$!
# The input ends with the connection, even if it is lost
exec 3<&0
{ cat; clean; } <&3 >/dev/null 2>&1 &
wait $server
'@

# Without any double quote, that Windows would change
$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($script.Replace("`r", '') + "`n"))
$command = "bash -c 'source <(echo $encoded | base64 -d)' brainshow $image $folder"

ssh -L "127.0.0.1:${port}:$folder/socket" -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 $server $command |
  ForEach-Object {
    Write-Host $_
    if ($_ -match 'Listening on') {
      Write-Host "BrainShow is ready: $address (Ctrl+C to stop)"
      Start-Process $address
    }
  }
