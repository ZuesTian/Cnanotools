#!/usr/bin/env bash
set -euo pipefail

release=$(realpath -e -- "${1:?Pass the prepared release directory under /opt/cnt-vision/releases}")
[[ "$(dirname -- "$release")" == /opt/cnt-vision/releases ]]
config_dir=$(cd -- "$(dirname -- "$0")" && pwd)
test -s "$release/vision_api.py"
test -s "$config_dir/cnt-vision.service"
test -s "$config_dir/cnt-vision.caddy"
test -s /etc/cnt-vision/deepseek.key
(cd "$release" && runuser -u cntvision -- /opt/science-tools/.venv/bin/python -B -c 'import vision_api; from PIL import Image')
chown root:cntvision /etc/cnt-vision/deepseek.key
chmod 0640 /etc/cnt-vision/deepseek.key
install -m 0644 "$config_dir/cnt-vision.service" /etc/systemd/system/cnt-vision.service
install -m 0644 "$config_dir/cnt-vision.caddy" /etc/caddy/cnt-vision.caddy
if ! grep -Fxq 'import /etc/caddy/cnt-vision.caddy' /etc/caddy/Caddyfile; then
  cp -p /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-vision-$(date +%s)"
  printf '\nimport /etc/caddy/cnt-vision.caddy\n' >> /etc/caddy/Caddyfile
fi
caddy validate --config /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable cnt-vision.service
current=/opt/cnt-vision/current
previous=$(readlink -f "$current" || true)
activate() {
  ln -s -- "$1" "$current.next.$$" || return 1
  mv -Tf -- "$current.next.$$" "$current" || return 1
  systemctl restart cnt-vision.service
}
ready() {
  for _ in {1..15}; do
    if curl -fs --max-time 2 http://127.0.0.1:8780/health >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
if ! activate "$release" || ! ready; then
  if [[ -d "$previous" && "$previous" != "$current" ]]; then
    activate "$previous"
    ready
  fi
  exit 1
fi
systemctl reload caddy.service
