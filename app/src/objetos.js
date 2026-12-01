'use strict';
// Almacenamiento de objetos en Cloud Storage. La app se autentica con la cuenta de servicio de Cloud Run
// (Application Default Credentials), así que no hay claves en el código ni en variables de entorno.
// Sin BUCKET (modo local) las funciones trabajan solo con el archivo incluido en la imagen.
const fs = require('fs');
const path = require('path');

const BUCKET = process.env.BUCKET || '';
const OBJ_RESUMEN = 'datos-abiertos/resumen_piura.json';
let bucket = null;

function cubeta() {
  if (!BUCKET) return null;
  if (!bucket) {
    const { Storage } = require('@google-cloud/storage');
    bucket = new Storage().bucket(BUCKET);
  }
  return bucket;
}

function resumenLocal() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'resumen_piura.json'), 'utf8'));
}

// Lee el resumen de datos abiertos desde el bucket; si aún no existe, sube la copia de la imagen.
async function leerResumenDatosAbiertos() {
  const b = cubeta();
  if (!b) return { datos: resumenLocal(), origen: 'archivo local de la imagen' };
  const archivo = b.file(OBJ_RESUMEN);
  const [existe] = await archivo.exists();
  if (existe) {
    const [contenido] = await archivo.download();
    return { datos: JSON.parse(contenido.toString('utf8')), origen: `gs://${BUCKET}/${OBJ_RESUMEN}` };
  }
  const local = resumenLocal();
  await archivo.save(JSON.stringify(local, null, 2), { contentType: 'application/json', resumable: false });
  return { datos: local, origen: `archivo local (subido a gs://${BUCKET}/${OBJ_RESUMEN})` };
}

async function exportarJson(nombre, objeto) {
  const b = cubeta();
  if (!b) return null;
  const ruta = `exportaciones/${nombre}`;
  await b.file(ruta).save(JSON.stringify(objeto, null, 2), { contentType: 'application/json', resumable: false });
  return `gs://${BUCKET}/${ruta}`;
}

async function guardarTexto(ruta, contenido, tipo) {
  const b = cubeta();
  if (!b) return null;
  await b.file(ruta).save(contenido, { contentType: tipo, resumable: false });
  return `gs://${BUCKET}/${ruta}`;
}

module.exports = { leerResumenDatosAbiertos, exportarJson, guardarTexto, resumenLocal, habilitado: () => Boolean(BUCKET) };
