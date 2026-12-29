#!/bin/sh
# Opens in the browser of this computer the datasets of another one, reached with SSH:
#
#   brainshow-remote.sh user@server
#
# The server of BrainShow runs there in a container of Podman, only until this script is
# stopped with Ctrl+C. It has no network: it listens on a socket, that only the user of that
# computer can reach, and SSH forwards a local port to it. Datasets are added from the browser,
# and are there the next time.
set -eu

image=${BRAINSHOW_IMAGE:-ghcr.io/sapienza-brain-imaging-lab/brainshow}

if [ $# -ne 1 ]; then
  echo "Usage: $0 [user@]server" >&2
  exit 2
fi

# The first port where nobody answers
port=4030
while curl -s -o /dev/null "http://127.0.0.1:$port" || [ $? -ne 7 ]; do port=$((port + 1)); done
address=http://127.0.0.1:$port
folder=/tmp/brainshow-$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')

# Runs on the other computer. The one in brainshow-remote.cmd must be the same
print_script() {
  cat <<'REMOTE'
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
REMOTE
}

# So that the shell of the other computer reads it as a single word
quoted=$(print_script | sed "s/'/'\\\\''/g")

ssh -L "127.0.0.1:$port:$folder/socket" -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 \
  "$1" "bash -c '$quoted' brainshow '$image' '$folder'" |
  while IFS= read -r line; do
    printf '%s\n' "$line"
    case $line in
      *'Listening on'*)
        echo "BrainShow is ready: $address (Ctrl+C to stop)"
        if command -v xdg-open >/dev/null; then xdg-open "$address"; else open "$address"; fi
        ;;
    esac
  done
