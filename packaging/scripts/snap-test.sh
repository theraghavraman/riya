#!/bin/bash
# Installs the built snap under real snapd, opens it on a virtual screen and runs app-check.mjs inside it.
# Run from the packaging folder on Ubuntu.
set -u
sudo apt-get update -qq
sudo apt-get install -y -qq xvfb x11-utils imagemagick pulseaudio pulseaudio-utils squashfs-tools >/dev/null

report() {
  echo '--- app output'; tail -30 snap-run.log 2>/dev/null
  echo '--- sandbox denials'
  sudo journalctl -k --no-pager 2>/dev/null | grep -E 'apparmor="DENIED".*riya' | tail -40 | tee snap-denials.txt
  echo "sandbox denials: $(wc -l <snap-denials.txt)"
}
trap report EXIT

Xvfb :99 -screen 0 1280x900x24 -ac -noreset >/dev/null 2>&1 &
sleep 2
export DISPLAY=:99
# snap refuses to start outside a login session, which CI machines don't have by default.
sudo loginctl enable-linger "$USER"
sleep 3
export XDG_RUNTIME_DIR="/run/user/$(id -u)"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink >/dev/null

launch() {
  systemd-run --user --unit=riya-test --collect --setenv=DISPLAY=:99 \
    --property=StandardOutput=append:"$PWD/snap-run.log" --property=StandardError=append:"$PWD/snap-run.log" \
    /snap/bin/riya "$@"
  for _ in $(seq 1 60); do
    xwininfo -root -tree | grep -q 'Riya' && return 0
    sleep 1
  done
  echo 'no Riya window after 60 seconds'
  return 1
}
stop() { systemctl --user stop riya-test; sleep 3; }

# The checks need a debugging port, which the release can't open (no network-bind).
# They run in a copy that adds only that; the real snap is installed afterwards.
unsquashfs -q -n -d test-snap dist/*.snap >/dev/null
sed -i '/^      - browser-support$/a\      - network-bind' test-snap/meta/snap.yaml
snap pack test-snap --filename=test.snap >/dev/null || exit 1
sudo snap install --dangerous test.snap || exit 1
sudo snap connect riya:network-bind 2>/dev/null || true

launch --remote-debugging-port=9222 || exit 1
sleep 8
node scripts/app-check.mjs app://riya full "${PUZZLES:-100,000}"; full=$?
stop
launch --remote-debugging-port=9222 || exit 1
sleep 5
node scripts/app-check.mjs app://riya saved; saved=$?
stop

sudo snap remove --purge riya
rm -rf test-snap test.snap
sudo snap install --dangerous dist/*.snap || exit 1
snap list riya
snap connections riya | tee snap-connections.txt
launch || exit 1
sleep 10
xwininfo -root -tree | grep -i 'riya' | tee snap-windows.txt
import -window root snap-window.png
stop

[ "$full" = 0 ] && [ "$saved" = 0 ]
