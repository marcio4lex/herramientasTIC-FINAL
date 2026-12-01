# Guion del video (máximo 5 minutos)

**Proyecto:** EcoPlanta VR Piura · Grupo 5
**Grabación:** OBS Studio en 1080p. Graba pantalla y micrófono, y que cada integrante narre su parte.
**Antes de grabar:** ten abiertos el dashboard (link de Cloud Run), Unity con ProyectoVR, la consola de Google Cloud en Cloud Build y Cloud Scheduler, y una terminal de Cloud Shell.

| Tiempo | Quién | Qué se ve | Qué se dice (idea, no leer literal) |
|---|---|---|---|
| 0:00–0:30 | Integrante 1 | Portada del informe o diapositiva 1, luego el dashboard | Problema: en Piura más del 85 % de la basura domiciliaria podría compostarse o reciclarse (MINAM 2024), pero casi nadie separa. Presentamos EcoPlanta VR, que une VR, IA, CI/CD y un bot de reportes. |
| 0:30–0:50 | Integrante 1 | Diapositiva de arquitectura | Recorrido rápido: Unity → API en Cloud Run → Cloud SQL; la IA por la API compatible con OpenAI; el bot con Cloud Scheduler; y el pipeline de Cloud Build. |
| 0:50–1:50 | Integrante 2 | Unity → Play → Meta XR Simulator | Panel de prueba de conexión con la nube. Recoger un residuo (pista), dejar el fluorescente en el NEGRO: panel rojo con **"Tutor IA: …"**. Luego el periódico en el VERDE: panel verde con el dato real de Piura. Cambiar a la pestaña del dashboard y mostrar los eventos que acaban de llegar. |
| 1:50–2:50 | Integrante 3 | Página "¿Dónde lo boto? (IA)" y luego ReciBot | Escribir "vaso de tecnopor con restos de arroz": contenedor, explicación, preparación, confianza. Mostrar `prompts.js` 10 segundos (rol, contexto, reglas, JSON Schema, ejemplos). En ReciBot preguntar "¿la caja de pizza se recicla?" y luego "¿y si la tapa está limpia?", para mostrar que recuerda la conversación. |
| 2:50–3:40 | Integrante 4 | Cloud Scheduler → "Forzar ejecución" (o `gcloud run jobs execute bot-reportes`) → página Reportes | El bot reemplaza la tarea manual de armar el reporte: se ejecuta a las 07:00, junta indicadores y confusiones, la IA redacta el resumen y lo publica. Abrir el reporte generado. |
| 3:40–4:30 | Integrante 1 | Editar un texto visible (por ejemplo, el subtítulo del dashboard) → `bash ci/pipeline.sh` → Cloud Build mostrando las 6 etapas → recargar la página | El pipeline prueba, construye la imagen Docker, la publica, despliega la API y el bot y hace una prueba de humo, sin pasos manuales. Mostrar que el cambio ya está en el link público. |
| 4:30–5:00 | Todos | Panel de Cloud Monitoring y diapositiva de resultados | Resultados (latencia, aciertos de la IA, reportes generados) y cierre: qué aprendimos y qué mejoraríamos. |

## Consejos

- Si el pipeline tarda, graba ese tramo aparte y córtalo en la edición. Muestra solo el inicio y el final en verde.
- Genera un par de reportes antes de grabar, para que el historial no salga vacío.
- Cuando muestres el clasificador, no pegues ninguna clave ni la consola de Secret Manager.
