#!/usr/bin/env bash
# Ejecuta el pipeline CI/CD (cloudbuild.yaml): pruebas -> imagen -> Artifact Registry -> Cloud Run -> bot -> prueba de humo.
# Uso desde Cloud Shell, en la carpeta del proyecto:  bash ci/pipeline.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PROYECTO=$(gcloud config get-value project 2>/dev/null)
REGION="${REGION:-us-central1}"
TAG="v$(date +%Y%m%d-%H%M)"
echo "== Pipeline CI/CD en $PROYECTO ($REGION), etiqueta $TAG"
gcloud builds submit . --config cloudbuild.yaml --project "$PROYECTO" \
  --substitutions "_REGION=$REGION,_TAG=$TAG"
echo "== Pipeline terminado. Historial: https://console.cloud.google.com/cloud-build/builds?project=$PROYECTO"
