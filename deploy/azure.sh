#!/usr/bin/env bash
# Deploy Attune to Azure Container Apps, every feature on (Ask Attune and the paper explainer too):
#
#   GROQ_API_KEY=gsk_... ./deploy/azure.sh
#
# Re-run it to ship a new version: both images are rebuilt and both apps move to them.
# Needs the Azure CLI (logged in: az login) and Docker. Run it from Git Bash on Windows.
#
#   attune-app  Next.js (frontend/): the site; proxies /v1 to the API, so browsers use one origin
#   attune-api  FastAPI (backend/), one replica: feed poller, live updates, explainer jobs
#
# Both are public: Express environments have no private app-to-app network. The API is built to be
# public: no accounts or stored personal data, per-client rate limits, an hourly quota on videos.
set -euo pipefail

LOCATION=${LOCATION:-koreacentral}   # Azure for Students only allows a few regions
RG=${RG:-attune-rg}
ENV_NAME=${ENV_NAME:-attune-env}
API=${API:-attune-api}
APP=${APP:-attune-app}
# The explainer animates with software OpenGL: 2 CPUs make a 2-minute video in about 20 minutes.
API_CPU=${API_CPU:-2.0}
API_MEMORY=${API_MEMORY:-4.0Gi}
APP_CPU=${APP_CPU:-0.5}
APP_MEMORY=${APP_MEMORY:-1.0Gi}
APP_MIN_REPLICAS=${APP_MIN_REPLICAS:-1}
EDITION=${ATTUNE_EDITION:-chi2026}
# Demo the CHI 2026 programme as if it were running live. Set to empty for a real edition.
SIMULATED_NOW=${ATTUNE_SIMULATED_NOW-2026-04-14T10:45:00+02:00}
: "${GROQ_API_KEY:?Set GROQ_API_KEY: Ask Attune and the paper explainer need it}"

ROOT=$(cd "$(dirname "$0")/.." && pwd)
TAG=${TAG:-$(git -C "$ROOT" rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)}
# az on Windows ends lines with \r, which would end up inside names and URLs.
azq() { az "$@" -o tsv | tr -d '\r'; }
exists() { az "$@" -o none 2>/dev/null; }

echo "==> Resource group $RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none

# Registry names are global: derive a stable one from the subscription.
ACR=${ACR:-attune$(azq account show --query id | tr -d - | cut -c1-12)}
echo "==> Container registry $ACR"
exists acr show -n "$ACR" -g "$RG" || az acr create -n "$ACR" -g "$RG" -l "$LOCATION" --sku Basic -o none
REGISTRY=$(azq acr show -n "$ACR" --query loginServer)
az acr update -n "$ACR" --admin-enabled true -o none
REGISTRY_USER=$(azq acr credential show -n "$ACR" --query username)
REGISTRY_PASSWORD=$(azq acr credential show -n "$ACR" --query "passwords[0].value")

echo "==> Container Apps environment $ENV_NAME"
LOGS=${LOGS:-attune-logs}
exists monitor log-analytics workspace show -n "$LOGS" -g "$RG" \
  || az monitor log-analytics workspace create -n "$LOGS" -g "$RG" -l "$LOCATION" --retention-time 30 -o none
# Azure's default mode, Express on new subscriptions: Azure for Students allows only one environment
# of the regular kind per subscription. Express cannot pull with a managed identity, so the apps use
# the registry's admin credentials (kept as a Container Apps secret).
exists containerapp env show -n "$ENV_NAME" -g "$RG" \
  || az containerapp env create -n "$ENV_NAME" -g "$RG" -l "$LOCATION" \
       --logs-workspace-id "$(azq monitor log-analytics workspace show -n "$LOGS" -g "$RG" --query customerId)" \
       --logs-workspace-key "$(azq monitor log-analytics workspace get-shared-keys -n "$LOGS" -g "$RG" --query primarySharedKey)" \
       -o none
DOMAIN=$(azq containerapp env show -n "$ENV_NAME" -g "$RG" --query properties.defaultDomain)
SITE="https://$APP.$DOMAIN"
API_URL="https://$API.$DOMAIN"

echo "==> Images $TAG"
az acr login -n "$ACR"
docker build -t "$REGISTRY/attune-api:$TAG" "$ROOT/backend"
# Rewrites are fixed at build time.
docker build -t "$REGISTRY/attune-app:$TAG" \
  --build-arg ATTUNE_API_URL="$API_URL" --build-arg NEXT_PUBLIC_SITE_URL="$SITE" "$ROOT/frontend"
docker push "$REGISTRY/attune-api:$TAG"
docker push "$REGISTRY/attune-app:$TAG"

API_ENV=(GROQ_API_KEY=secretref:groq-api-key "ATTUNE_EDITION=$EDITION")
[ -n "$SIMULATED_NOW" ] && API_ENV+=("ATTUNE_SIMULATED_NOW=$SIMULATED_NOW")
APP_ENV=(GROQ_API_KEY=secretref:groq-api-key "ATTUNE_API_URL=$API_URL")

deploy() {  # name image ingress port cpu memory min max env...
  local name=$1 image=$2 ingress=$3 port=$4 cpu=$5 memory=$6 min=$7 max=$8
  shift 8
  echo "==> $name"
  if exists containerapp show -n "$name" -g "$RG"; then
    az containerapp secret set -n "$name" -g "$RG" --secrets groq-api-key="$GROQ_API_KEY" -o none
    az containerapp ingress update -n "$name" -g "$RG" --type "$ingress" -o none
    az containerapp update -n "$name" -g "$RG" --image "$image" --cpu "$cpu" --memory "$memory" \
      --min-replicas "$min" --max-replicas "$max" --set-env-vars "$@" -o none
  else
    az containerapp create -n "$name" -g "$RG" --environment "$ENV_NAME" --image "$image" \
      --registry-server "$REGISTRY" --registry-username "$REGISTRY_USER" --registry-password "$REGISTRY_PASSWORD" \
      --ingress "$ingress" --target-port "$port" --transport http \
      --cpu "$cpu" --memory "$memory" --min-replicas "$min" --max-replicas "$max" \
      --secrets groq-api-key="$GROQ_API_KEY" --env-vars "$@" -o none
  fi
}

# Exactly one API replica: explainer jobs and the live-update hub live in its memory.
deploy "$API" "$REGISTRY/attune-api:$TAG" external 8000 "$API_CPU" "$API_MEMORY" 1 1 "${API_ENV[@]}"
deploy "$APP" "$REGISTRY/attune-app:$TAG" external 3000 "$APP_CPU" "$APP_MEMORY" "$APP_MIN_REPLICAS" 3 "${APP_ENV[@]}"

echo
echo "Attune: $SITE"
echo "The API needs a few minutes on first start to download its model and embed the programme."
