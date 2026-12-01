# EcoPlanta VR Piura · Proyecto Final (Grupo 5)

**Curso:** Herramientas de Desarrollo Profesional TIC — UTP, 2026 Ciclo 2
**Demo en vivo:** https://reciclaje-api-et33iwgowq-uc.a.run.app

Simulador de una planta de reciclaje en **realidad virtual** (Unity 6 + Meta XR) conectado a una **API en la nube** (Node.js en Google Cloud Run) con **IA generativa** que actúa como tutor, un **chatbot (ReciBot)** y un **bot RPA** que genera reportes diarios. Todo se despliega con un **pipeline CI/CD** sobre **contenedores Docker** e infraestructura como código (Terraform).

## Problema y objetivo

En Piura la mayor parte de los residuos domiciliarios termina mezclada porque la población no sabe en qué contenedor va cada residuo (datos MINAM-SIGERSOL). El proyecto busca enseñar la segregación correcta en un entorno inmersivo y medir el aprendizaje.

Objetivos específicos y medibles:

1. Clasificar los residuos del simulador VR y registrar cada intento (aciertos, errores y precisión) en la nube.
2. Dar retroalimentación inmediata con IA en cada error, explicando el contenedor correcto.
3. Responder consultas libres ("¿dónde boto una pila?") con ReciBot y clasificar residuos descritos en texto.
4. Generar automáticamente un reporte diario de desempeño (bot RPA).
5. Desplegar cada cambio con pruebas automáticas, imagen Docker y prueba de humo en producción.

## Tecnologías del curso integradas

| Unidad del sílabo | Cómo se aplica | Dónde está |
|---|---|---|
| U1 · DevOps, CI/CD, contenedores, IaC | GitHub Actions (pruebas + build Docker), Cloud Build (pruebas → imagen → Artifact Registry → Cloud Run → prueba de humo), Dockerfile multi-etapa, Terraform | `.github/workflows/`, `cloudbuild.yaml`, `ci/`, `app/Dockerfile`, `infra/` |
| U2 · Prompt engineering e IA | API compatible con OpenAI (Groq, `openai/gpt-oss-20b`) con prompts documentados: tutor de errores, chatbot y clasificador con salida JSON | `app/src/ia.js`, `app/src/prompts.js` |
| U4 · RPA / automatización | Bot de reportes diarios (Cloud Run Job + Cloud Scheduler) que consolida estadísticas y redacta el análisis con IA | `app/src/bot/reporte.js`, `app/src/reporte.js`, `infra/bot.tf` |
| U5 · Realidad virtual | Planta de reciclaje en Unity 6 + Meta XR que envía cada evento a la API y muestra la respuesta del tutor IA | `unity/` |

## Arquitectura

```
Unity VR (Meta XR) ──HTTP──▶ Cloud Run: API Node.js ──▶ Cloud SQL (PostgreSQL, IP privada)
Navegador (dashboard, chat,     │                     ├─▶ Cloud Storage (reportes, exportaciones)
  clasificador, reportes) ──────┘                     └─▶ LLM (API compatible con OpenAI)
Cloud Scheduler ──▶ Cloud Run Job (bot RPA de reportes)
GitHub Actions / Cloud Build ──▶ pruebas → Docker → Artifact Registry → Cloud Run → prueba de humo
```

## Estructura del repositorio

| Carpeta | Contenido |
|---|---|
| `app/` | API Node.js 22 (Express + PostgreSQL + Cloud Storage), dashboard, chat ReciBot, clasificador, pruebas (`npm test`) y Dockerfile |
| `unity/` | Scripts C# y shader del simulador VR (ver `unity/LEEME.md`) |
| `infra/` | Terraform: VPC, Cloud Run, Cloud SQL, Storage, Secret Manager, Artifact Registry, Monitoring y presupuesto |
| `carga/` | Pruebas k6 de carga, pico, resiliencia y batería de la IA; `analizar.py` genera los gráficos |
| `ci/`, `cloudbuild.yaml` | Pipeline de despliegue en Google Cloud |
| `.github/workflows/` | CI en GitHub: pruebas y construcción de la imagen en cada push |
| `docs/` | Propuesta inicial, informe técnico, capturas, guion del video y presentación |
| `desplegar.sh` / `destruir.sh` | Crean o eliminan toda la infraestructura desde Cloud Shell |

Guía paso a paso: **[GUIA_DESPLIEGUE.md](GUIA_DESPLIEGUE.md)**.

## Endpoints principales

| Método | Ruta | Uso |
|---|---|---|
| GET | `/` | Dashboard en vivo |
| GET | `/chat` | Chat ReciBot |
| GET | `/clasificar`, `/reportes` | Clasificador IA y reportes del bot |
| POST | `/api/eventos` (alias `/webhook/reciclaje-evento`) | Eventos del simulador VR: prueba, recoger, clasificar, consulta |
| GET | `/api/dashboard` | Datos del dashboard en JSON |
| POST | `/api/chat` | ReciBot: `{ "chatInput": "¿dónde boto una pila?", "historial": [] }` |
| POST | `/api/ia/clasificar` | Clasificador en texto libre: `{ "descripcion": "vaso de tecnopor con arroz" }` |
| GET | `/health/live`, `/health/ready` | Estado del servicio |
| POST | `/api/admin/*` | Administración (cabecera `x-admin-key`) |

## Ejecutar en local

```bash
cd app
npm install
npm test        # pruebas con almacenamiento en memoria
npm start       # http://localhost:8080 (sin DATABASE_URL usa memoria)
```

Con Docker:

```bash
docker build -t reciclaje-api app
docker run -p 8080:8080 -e LLM_API_KEY=tu_clave reciclaje-api
```

Variables de entorno: `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `DATABASE_URL`, `BUCKET`, `ADMIN_KEY`. Sin `LLM_API_KEY` la app responde con su base de conocimiento local.

## Entregables

| Entregable | Ubicación |
|---|---|
| Propuesta inicial | `docs/01_Propuesta_Inicial_Grupo5.docx` |
| Informe técnico | `docs/02_Informe_Tecnico_Grupo5.docx` |
| Video del prototipo | `docs/video/` |
| Presentación | `docs/presentacion/` |
| Evidencias | `docs/capturas/` |

Datos abiertos: MINAM-SIGERSOL, *Composición de residuos sólidos domiciliarios*, licencia ODC-BY 1.0.

## Licencia

MIT. Ver [LICENSE](LICENSE).
