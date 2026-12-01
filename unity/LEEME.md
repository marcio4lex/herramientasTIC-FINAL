# Scripts del simulador VR (Unity 6)

Copiar estos archivos en `Assets/TA5_Integracion/` del proyecto de Unity (OrdenarPlanta.cs dentro de `Editor/`). Después, ejecutar una vez TA5 > Ordenar planta de reciclaje.

| Script | Función |
|---|---|
| ClienteN8n.cs | Cliente HTTP: envía cada evento a `https://reciclaje-api-et33iwgowq-uc.a.run.app/webhook/reciclaje-evento` y guarda un log CSV local. El nombre se mantiene de la versión anterior. |
| ResiduoItem.cs | Detecta al jugador o al visor y recoge el residuo. |
| PortadorResiduos.cs | Controla el residuo que se lleva y lo deposita. |
| ContenedorReciclaje.cs | Zona de depósito de cada contenedor; dispara el evento "clasificar". |
| PanelRespuestaVR.cs | Panel flotante; antepone "Tutor IA:" cuando la API envía retroalimentación de la IA. |
| PuntoInformacion.cs | Punto de consulta de ReciBot dentro del VR. |
| TableroEstadisticas.cs | Tablero de recogidos, aciertos, errores y precisión. |
| TextoConProfundidad.shader | Las etiquetas 3D respetan la profundidad (no se dibujan encima de todo). |
| Editor/OrdenarPlanta.cs | Menú TA5 > Ordenar planta de reciclaje: nivela el terreno, reacomoda tablero, etiquetas y residuos. TA5 > Demo: posiciones para capturas. |

Requisitos: Unity 6, Meta XR SDK y Meta XR Simulator. En Player Settings, "Active Input Handling" en Both.
