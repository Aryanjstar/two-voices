#!/bin/bash
# Live test 2.13: UDP blocked, then everything except port 443 blocked.
# The call must still connect through the relay. Restores the call NSG afterwards.
set -euo pipefail
cd "$(dirname "$0")"
RG=rg-ch-talk
NSG=ch-talk-call-nsg
KV=$(az keyvault list -g "$RG" --query "[0].name" -o tsv)
export LIVEKIT_HOST=${LIVEKIT_HOST:-rtc.aryanjaiswal.in}
export LIVEKIT_API_SECRET
LIVEKIT_API_SECRET=$(az keyvault secret show --vault-name "$KV" -n livekit-secret --query value -o tsv)
export FORCE_RELAY=1

restore() {
  az network nsg rule update -g "$RG" --nsg-name "$NSG" -n web \
    --destination-port-ranges 80 443 7881 -o none >/dev/null
  if ! az network nsg rule show -g "$RG" --nsg-name "$NSG" -n media -o none 2>/dev/null; then
    az network nsg rule create -g "$RG" --nsg-name "$NSG" -n media \
      --priority 110 --direction Inbound --access Allow --protocol Udp \
      --source-address-prefixes Internet --source-port-ranges '*' \
      --destination-address-prefixes '*' --destination-port-ranges 3478 50000-60000 -o none
  fi
}
trap restore EXIT

wait_udp_blocked() {
  local ip
  ip=$(az network public-ip show -g "$RG" -n ch-talk-call-ip --query ipAddress -o tsv)
  for _ in $(seq 1 20); do
    if python3 - "$ip" <<'PY'
import os, socket, sys
# STUN Binding Request; LiveKit answers this on 3478 when UDP is open.
req = b"\x00\x01\x00\x00\x21\x12\xa4\x42" + os.urandom(12)
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.settimeout(1.5)
try:
    s.sendto(req, (sys.argv[1], 3478))
    s.recvfrom(64)
except Exception:
    sys.exit(0)
sys.exit(1)
PY
    then
      return 0
    fi
    sleep 2
  done
  echo "UDP 3478 still answered after the block"
  exit 1
}

echo "2.13 UDP blocked"
az network nsg rule delete -g "$RG" --nsg-name "$NSG" -n media -o none
wait_udp_blocked
node relay.mjs

echo "2.13 everything except port 443 blocked"
az network nsg rule update -g "$RG" --nsg-name "$NSG" -n web \
  --destination-port-ranges 443 -o none
wait_udp_blocked
node relay.mjs

echo "2.13 both cases passed"
