#!/bin/bash
# Creates the media machines. Secrets live in Key Vault, never in this folder.
# Optional: APP_URL=https://talk.aryanjaiswal.in makes LiveKit send its webhooks to the app.
# Startup settings apply only when a machine is first created. To change them later, delete both VMs and run this again.
# Fallback if Central India has no capacity:
#   MEDIA_LOCATION=southeastasia CALL_SIZE=Standard_D8as_v7 RECORDER_SIZE=Standard_D16als_v7 ./deploy-media.sh
set -euo pipefail
cd "$(dirname "$0")"
RG=rg-ch-talk; LOC=centralindia; MLOC=${MEDIA_LOCATION:-centralindia}; CS=${CALL_SIZE:-Standard_DC4s_v3}; RS=${RECORDER_SIZE:-Standard_DC8s_v3}; LK=v1.14.1; EG=v1.16.0; C4=v2.11.3
S=$(az account show --query id -o tsv | shasum | cut -c1-8); KV=chtalk-kv-$S; SA=chtalkegress$S; LABEL=ch-talk-$S
RTC=${RTC_HOST:-rtc.aryanjaiswal.in}; TURN=${TURN_HOST:-turn.aryanjaiswal.in}
WH=""; [ -z "${APP_URL:-}" ] || WH="webhook: { api_key: chtalk, urls: [ \"$APP_URL/api/webhooks/livekit\" ] }"
T=$(mktemp -d); chmod 700 "$T"; trap 'rm -rf "$T"' EXIT
az keyvault show -n "$KV" -o none 2>/dev/null || az keyvault create -n "$KV" -g $RG -l $LOC --enable-rbac-authorization false --tags project=ch-talk -o none
az storage account show -n "$SA" -g $RG -o none 2>/dev/null || az storage account create -n "$SA" -g $RG -l $LOC --sku Standard_LRS --allow-blob-public-access false --min-tls-version TLS1_2 --tags project=ch-talk -o none
AK=$(az storage account keys list -n "$SA" -g $RG --query '[0].value' -o tsv)
az storage container create -n recordings --account-name "$SA" --account-key "$AK" -o none
secret(){ az keyvault secret show --vault-name "$KV" -n "$1" --query value -o tsv 2>/dev/null || { openssl rand -hex 24 >"$T/$1"; printf %s "$(cat "$T/$1")" >"$T/v"; az keyvault secret set --vault-name "$KV" -n "$1" --file "$T/v" -o none; cat "$T/$1"; }; }
LS=$(secret livekit-secret); RP=$(secret redis-password)
[ -f ~/.ssh/ch_talk ] || ssh-keygen -q -t ed25519 -N '' -C ch-talk -f ~/.ssh/ch_talk
docker_init='#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -yq docker.io unattended-upgrades
mkdir -p /opt/talk && chmod 700 /opt/talk && cd /opt/talk
sysctl -w net.core.rmem_max=5000000 net.core.wmem_max=5000000
'
cat >"$T/call" <<X
$docker_init
cat >livekit.yaml <<Y
port: 7880
rtc: { tcp_port: 7881, port_range_start: 50000, port_range_end: 60000, use_external_ip: true }
redis: { address: "127.0.0.1:6379", password: "$RP" }
keys: { chtalk: "$LS" }
room: { empty_timeout: 120, departure_timeout: 120, max_participants: 4 }
turn: { enabled: true, domain: "$TURN", tls_port: 5349, udp_port: 3478, external_tls: true }
$WH
Y
cat >caddy.yaml <<Y
logging:
  logs:
    default:
      level: INFO
storage:
  module: file_system
  root: /data
apps:
  tls:
    certificates:
      automate:
        - $RTC
        - $TURN
  layer4:
    servers:
      main:
        listen: [":443"]
        routes:
          - match:
              - tls:
                  sni:
                    - "$TURN"
            handle:
              - handler: tls
              - handler: proxy
                upstreams:
                  - dial: ["localhost:5349"]
          - match:
              - tls:
                  sni:
                    - "$RTC"
            handle:
              - handler: tls
                connection_policies:
                  - alpn: ["http/1.1"]
              - handler: proxy
                upstreams:
                  - dial: ["localhost:7880"]
Y
docker run -d --restart always --name redis --network host redis:7-alpine redis-server --bind 0.0.0.0 --requirepass "$RP"
docker run -d --restart always --name livekit --network host -v /opt/talk/livekit.yaml:/l.yaml:ro livekit/livekit-server:$LK --config /l.yaml
docker run -d --restart always --name caddy --network host -v /opt/talk/caddy.yaml:/etc/caddy.yaml:ro -v caddy:/data livekit/caddyl4:$C4 run --config /etc/caddy.yaml --adapter yaml
X
cat >"$T/rec" <<X
$docker_init
cat >egress.yaml <<Y
api_key: chtalk
api_secret: "$LS"
ws_url: ws://10.20.1.4:7880
redis: { address: "10.20.1.4:6379", password: "$RP" }
health_port: 9090
# Measured peaks: video 1.44 CPU, audio 0.11. The defaults reserve far more and refuse a third call.
cpu_cost: { room_composite_cpu_cost: 1.5, audio_room_composite_cpu_cost: 0.25 }
storage: { azure: { account_name: "$SA", account_key: "$AK", container_name: recordings } }
Y
chmod 644 egress.yaml
docker run -d --restart always --name egress --network host --cap-add SYS_ADMIN -e EGRESS_CONFIG_FILE=/e.yaml -v /opt/talk/egress.yaml:/e.yaml:ro livekit/egress:$EG
X
python3 - "$T" "$LABEL" "$MLOC" "$CS" "$RS" <<'P'
import json,sys,os
t,l,loc,cs,rs=sys.argv[1:]
r=lambda f:open(f).read()
json.dump({"$schema":"https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#","contentVersion":"1.0.0.0","parameters":{k:{"value":v} for k,v in dict(dnsLabel=l,location=loc,callSize=cs,recorderSize=rs,sshPublicKey=r(os.path.expanduser('~/.ssh/ch_talk.pub')).strip(),callInit=r(t+'/call'),recorderInit=r(t+'/rec')).items()}},open(t+'/p.json','w'))
P
az deployment group create -g $RG -n media -f media.bicep -p @"$T/p.json" --query '[properties.provisioningState,properties.outputs.rtcHost.value]' -o tsv
