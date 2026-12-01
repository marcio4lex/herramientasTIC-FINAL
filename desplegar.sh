#!/usr/bin/env bash
# Despliega la planta de reciclaje en Google Cloud desde Cloud Shell.
# Uso:  bash desplegar.sh
set -euo pipefail
cd "$(dirname "$0")"

PROYECTO="${PROYECTO:-$(gcloud config get-value project 2>/dev/null || true)}"
if [[ -z "${PROYECTO}" ]]; then
  read -rp "ID del proyecto de Google Cloud: " PROYECTO
  gcloud config set project "$PROYECTO"
fi
if ! gcloud projects describe "$PROYECTO" >/dev/null 2>&1; then
  echo "No encuentro el proyecto '$PROYECTO' con la cuenta $(gcloud config get-value account 2>/dev/null)." >&2
  echo "Usa el ID del proyecto (columna PROJECT_ID), no su nombre. Tus proyectos:" >&2
  gcloud projects list --format="table(projectId,name)" >&2
  exit 1
fi
REGION="${REGION:-us-central1}"
CORREO="${CORREO:-}"
[[ -z "$CORREO" ]] && read -rp "Correo para las alertas: " CORREO

FACT=$(gcloud billing projects describe "$PROYECTO" --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##' || true)
if [[ -z "$FACT" ]]; then
  echo "El proyecto $PROYECTO no tiene cuenta de facturación vinculada." >&2
  echo "Cuentas de facturación que ve esta cuenta:" >&2
  gcloud billing accounts list >&2 || true
  echo "Vincúlala con: gcloud billing projects link $PROYECTO --billing-account=ID_DE_LA_CUENTA" >&2
  exit 1
fi

# Cloud Shell ya no trae Terraform instalado: se instala en ~/bin (persiste entre sesiones).
export PATH="$HOME/bin:$PATH"
if ! terraform version 2>/dev/null | grep -q "^Terraform v"; then
  echo "== Instalando Terraform 1.9.8 en ~/bin"
  mkdir -p "$HOME/bin"
  curl -sSL -o /tmp/terraform.zip https://releases.hashicorp.com/terraform/1.9.8/terraform_1.9.8_linux_amd64.zip
  unzip -o -q /tmp/terraform.zip terraform -d "$HOME/bin"
  terraform version | head -1
fi

echo "== Proyecto: $PROYECTO | Región: $REGION | Facturación: $FACT"
echo "== 1/3 Activando APIs (la primera vez tarda 1-2 minutos)"
gcloud services enable run.googleapis.com sqladmin.googleapis.com compute.googleapis.com \
  servicenetworking.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  secretmanager.googleapis.com monitoring.googleapis.com logging.googleapis.com storage.googleapis.com \
  iam.googleapis.com billingbudgets.googleapis.com cloudresourcemanager.googleapis.com cloudscheduler.googleapis.com --project "$PROYECTO"

echo "== Clave de la API de IA (Groq u OpenAI) en Secret Manager"
if ! gcloud secrets describe llm-api-key --project "$PROYECTO" >/dev/null 2>&1; then
  gcloud secrets create llm-api-key --replication-policy=automatic --labels=proyecto=planta-reciclaje-vr --project "$PROYECTO"
fi
if [[ -z "$(gcloud secrets versions list llm-api-key --filter='state=ENABLED' --format='value(name)' --project "$PROYECTO" 2>/dev/null)" ]]; then
  read -rsp "Pega tu API key de Groq u OpenAI (no se mostrará en pantalla) y presiona Enter: " CLAVE_IA; echo
  printf '%s' "$CLAVE_IA" | gcloud secrets versions add llm-api-key --data-file=- --project "$PROYECTO" >/dev/null
  unset CLAVE_IA
  echo "   Clave guardada en Secret Manager (llm-api-key)."
else
  echo "   Ya existe una clave guardada; se reutiliza."
fi

cat > infra/terraform.tfvars <<VARS
proyecto_id         = "$PROYECTO"
region              = "$REGION"
correo_alertas      = "$CORREO"
cuenta_facturacion  = "$FACT"
presupuesto_mensual = ${PRESUPUESTO:-25}
VARS

echo "== 2/3 Creando la infraestructura con Terraform (Cloud SQL tarda ~10 minutos)"
cd infra
terraform init -input=false -upgrade
terraform apply -input=false -auto-approve

cd ..
echo "== 3/3 Pipeline CI/CD: pruebas, imagen y despliegue de la última versión"
bash ci/pipeline.sh
cd infra

echo "== Listo"
URL=$(terraform output -raw url_publica)
echo
echo "  Link del proyecto : $URL"
echo "  Chat ReciBot      : $URL/chat"
echo "  Webhook para Unity: $URL/webhook/reciclaje-evento"
echo "  Clasificador IA   : $URL/clasificar"
echo "  Reportes (bot)    : $URL/reportes"
echo "  Panel de monitoreo: $(terraform output -raw panel_monitoring)"
echo
curl -s "$URL/api/info" && echo
