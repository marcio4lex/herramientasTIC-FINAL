'use strict';
// Identificador de la instancia que atiende la petición. En Cloud Run se lee del servidor de metadatos;
// en local se usa el nombre del equipo. Sirve para ver el balanceo y el autoescalado en las pruebas de carga.
const os = require('os');
let valor = process.env.INSTANCIA || os.hostname();

async function cargar() {
  if (!process.env.K_SERVICE) return valor; // no estamos en Cloud Run
  try {
    const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/id',
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(2000) });
    if (r.ok) valor = 'inst-' + (await r.text()).slice(-8);
  } catch (e) { /* se queda con el nombre del contenedor */ }
  return valor;
}

module.exports = { cargar, id: () => valor };
