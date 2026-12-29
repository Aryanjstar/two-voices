#!/bin/bash
# Puts the web app on Azure. Secrets stay in Key Vault, never in this folder.
# DNS is a separate step: this script prints the records and does not change them.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(cd .. && pwd)
RG=rg-ch-talk
LOC=centralindia
S=$(az account show --query id -o tsv | shasum | cut -c1-8)
KV=chtalk-kv-$S
ACR=chtalkacr$S
PG=ch-talk-pg
CAPTURE=chtalkcap$S
EGRESS=chtalkegress$S
APP_HOST=${APP_HOST:-talk.aryanjaiswal.in}
APP_URL=${APP_URL:-https://$APP_HOST}
LIVEKIT_URL=${LIVEKIT_URL:-wss://rtc.aryanjaiswal.in}
SPEECH_ACCOUNT=${SPEECH_ACCOUNT:-ch-talk-speech}
SPEECH_ENDPOINT=${SPEECH_ENDPOINT:-$(az cognitiveservices account show -n "$SPEECH_ACCOUNT" -g "$RG" --query properties.endpoint -o tsv)}
TAG=${IMAGE_TAG:-$(git -C "$ROOT" rev-parse --short HEAD)}
IMAGE=$ACR.azurecr.io/web:$TAG

T=$(mktemp -d)
chmod 700 "$T"
trap 'rm -rf "$T"' EXIT

need_cmd() { command -v "$1" >/dev/null || { echo "missing command: $1"; exit 1; }; }
need_cmd az
need_cmd python3
need_cmd openssl
need_cmd curl

if [ -f "$ROOT/web/.env.local" ]; then
  eval "$(python3 - "$ROOT/web/.env.local" <<'PY'
import shlex, sys
wanted = {"RESEND_API_KEY", "EMAIL_FROM"}
found = {}
for line in open(sys.argv[1], encoding="utf8"):
    line = line.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    if key in wanted and value and key not in found:
        found[key] = value
for key, value in found.items():
    print(f"{key}={shlex.quote(value)}")
PY
)"
fi

if [ -z "${EMAIL_FROM:-}" ]; then
  echo "EMAIL_FROM is required (environment or web/.env.local)."
  exit 1
fi

secret_exists() { az keyvault secret show --vault-name "$KV" -n "$1" --query id -o tsv >/dev/null 2>&1; }
set_secret_value() {
  local name=$1 value=$2
  printf %s "$value" >"$T/$name"
  az keyvault secret set --vault-name "$KV" -n "$name" --file "$T/$name" -o none
}
ensure_random_secret() {
  local name=$1
  if secret_exists "$name"; then
    return
  fi
  set_secret_value "$name" "$(openssl rand -hex 32)"
}

ensure_random_secret auth-secret
ensure_random_secret postgres-admin-password

if ! secret_exists resend-api-key; then
  if [ -z "${RESEND_API_KEY:-}" ]; then
    echo "resend-api-key is missing from Key Vault, and RESEND_API_KEY is not set."
    exit 1
  fi
  set_secret_value resend-api-key "$RESEND_API_KEY"
fi

DEV_IP=${DEVELOPER_IP:-$(curl -4 -sS https://ifconfig.me)}
PG_PASS=$(az keyvault secret show --vault-name "$KV" -n postgres-admin-password --query value -o tsv)

write_params() {
  local deploy_app=$1 image=$2
  python3 - "$T" "$KV" "$ACR" "$PG" "$CAPTURE" "$EGRESS" "$DEV_IP" "$APP_URL" "$EMAIL_FROM" "$LIVEKIT_URL" "$SPEECH_ENDPOINT" "$PG_PASS" "$deploy_app" "$image" <<'PY'
import json, sys
(
    t, kv, acr, pg, capture, egress, ip, app_url, email_from, livekit, speech_endpoint, password,
    deploy_app, image,
) = sys.argv[1:]
params = {
    "keyVaultName": kv,
    "registryName": acr,
    "postgresServerName": pg,
    "captureAccountName": capture,
    "egressAccountName": egress,
    "developerIp": ip,
    "appUrl": app_url,
    "emailFrom": email_from,
    "livekitUrl": livekit,
    "speechEndpoint": speech_endpoint,
    "containerImage": image,
    "deployApp": deploy_app == "true",
    "postgresAdminPassword": password,
}
json.dump(
    {
        "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json",
        "contentVersion": "1.0.0.0",
        "parameters": {
            k: {"value": v} for k, v in params.items()
        },
    },
    open(t + "/p.json", "w"),
)
PY
}

wait_for_postgres() {
  local state=""
  for _ in $(seq 1 60); do
    state=$(az postgres flexible-server show -g "$RG" -n "$PG" --query state -o tsv 2>/dev/null || true)
    if [ "$state" = "Ready" ]; then
      return
    fi
    sleep 10
  done
  echo "PostgreSQL server did not become Ready (last state: ${state:-unknown})."
  exit 1
}

if [ "${SKIP_BASE:-}" = "1" ]; then
  echo "Skipping shared resource deploy."
else
  echo "Deploying shared app resources..."
  write_params false mcr.microsoft.com/azuredocs/containerapps-helloworld:latest
  az deployment group create -g "$RG" -n app-base -f app.bicep -p @"$T/p.json" -o none
  wait_for_postgres
fi

PG_FQDN=$(az postgres flexible-server show -g "$RG" -n "$PG" --query fullyQualifiedDomainName -o tsv)
python3 - "$PG_PASS" "$PG_FQDN" "$T/database-url" <<'PY'
import sys, urllib.parse
password, host, dest = sys.argv[1:]
user = "chtalk"
db = "two_voices"
url = (
    "postgres://"
    + urllib.parse.quote(user, safe="")
    + ":"
    + urllib.parse.quote(password, safe="")
    + "@"
    + host
    + ":5432/"
    + db
    + "?sslmode=require"
)
open(dest, "w", encoding="utf8").write(url)
PY
az keyvault secret set --vault-name "$KV" -n database-url --file "$T/database-url" -o none

echo "Building $IMAGE ..."
az acr build -r "$ACR" -t "web:$TAG" -t web:latest -f "$ROOT/web/Dockerfile" "$ROOT/web"

echo "Deploying the web app..."
wait_for_postgres
write_params true "$IMAGE"
az deployment group create -g "$RG" -n app -f app.bicep -p @"$T/p.json" \
  --query '{state:properties.provisioningState,fqdn:properties.outputs.webFqdn.value,verify:properties.outputs.customDomainVerificationId.value}' -o json

echo "Applying database migrations..."
(
  cd "$ROOT/web"
  DATABASE_URL=$(cat "$T/database-url") npm run db:migrate
)

FQDN=$(az containerapp show -g "$RG" -n ch-talk-web --query properties.configuration.ingress.fqdn -o tsv)
VERIFY=$(az containerapp show -g "$RG" -n ch-talk-web --query properties.customDomainVerificationId -o tsv)
CALL_IP=$(az network public-ip show -g "$RG" -n ch-talk-call-ip --query ipAddress -o tsv)

echo
echo "Health on the Azure address:"
curl -fsS "https://$FQDN/api/health"
echo
echo
echo "DNS is not changed by this script. After approval, add:"
echo "  CNAME  talk        $FQDN"
echo "  TXT    asuid.talk  $VERIFY"
echo "  A      rtc         $CALL_IP"
echo "  A      turn        $CALL_IP"
echo "Then bind $APP_HOST to the container app with a managed certificate."
echo "Azure address: https://$FQDN"
