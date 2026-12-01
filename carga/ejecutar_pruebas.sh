#!/usr/bin/env bash
# Ejecuta las tres pruebas contra el servicio desplegado y genera gráficos para el informe.
# Uso (desde Cloud Shell, en la carpeta del proyecto):  bash carga/ejecutar_pruebas.sh
set -euo pipefail
export PATH="$HOME/bin:$PATH"
cd "$(dirname "$0")/.."
URL=$(cd infra && terraform output -raw url_publica)
ADMIN_KEY=$(cd infra && terraform output -raw admin_key)
mkdir -p resultados

if ! command -v k6 >/dev/null; then
  echo "== Instalando k6"
  curl -sSL https://github.com/grafana/k6/releases/download/v0.54.0/k6-v0.54.0-linux-amd64.tar.gz | tar xz -C /tmp
  mkdir -p "$HOME/bin" && cp /tmp/k6-v0.54.0-linux-amd64/k6 "$HOME/bin/" && export PATH="$HOME/bin:$PATH"
fi
python3 -c "import matplotlib" 2>/dev/null || pip3 install --user -q matplotlib

echo "== Servicio: $URL"
echo "== 1/3 Prueba de carga escalonada (~9 min)"
k6 run -e URL="$URL" --out json=resultados/carga.json --summary-export resultados/carga_k6.json carga/prueba_carga.js | tee resultados/carga.txt || true
python3 carga/analizar.py resultados/carga.json --titulo "Prueba de carga (0 → 150 usuarios)" --salida resultados/carga

echo "== 2/3 Prueba de pico (~5 min)"
k6 run -e URL="$URL" --out json=resultados/pico.json --summary-export resultados/pico_k6.json carga/prueba_pico.js | tee resultados/pico.txt || true
python3 carga/analizar.py resultados/pico.json --titulo "Prueba de pico (10 → 300 usuarios en 30 s)" --salida resultados/pico

echo "== 3/3 Prueba de resiliencia: caída forzada de instancias (~5 min)"
k6 run -e URL="$URL" -e ADMIN_KEY="$ADMIN_KEY" --out json=resultados/resiliencia.json --summary-export resultados/resiliencia_k6.json carga/prueba_resiliencia.js | tee resultados/resiliencia.txt || true
python3 carga/analizar.py resultados/resiliencia.json --titulo "Resiliencia: caída forzada de instancias" --salida resultados/resiliencia

rm -f resultados/carga.json resultados/pico.json resultados/resiliencia.json   # los JSON crudos pesan mucho
echo "Listo. Descarga la carpeta resultados/ (gráficos .png y resúmenes .json) para el informe."
