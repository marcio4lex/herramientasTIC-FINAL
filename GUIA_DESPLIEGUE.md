# Guía de despliegue en Google Cloud

Al terminar vas a tener el link público de la planta de reciclaje. Todo se hace desde el navegador con **Cloud Shell**, así que no necesitas instalar nada en tu PC.

Tiempo total: unos 20 minutos de espera y 5 minutos de trabajo tuyo.

---

## Actualizar un despliegue existente (IA + bot RPA + CI/CD)

Si ya desplegaste la versión anterior, no borres nada: la carpeta `infra/` guarda el estado de Terraform.

```bash
cd ~ && unzip -o -q reciclaje-cloud.zip          # reemplaza el código y conserva terraform.tfstate
cd ~/reciclaje-cloud && export PATH=$HOME/bin:$PATH && bash desplegar.sh
```

El script te pide el correo y, **solo la primera vez**, la API key de Groq u OpenAI. Cuando la pegas no se ve en pantalla y se guarda directo en Secret Manager. Después crea el bot y el horario, aplica los permisos y ejecuta el pipeline CI/CD.

Para generar un reporte sin esperar a las 07:00:
```bash
gcloud run jobs execute bot-reportes --region us-central1 --wait
```

Para desplegar cambios de código más adelante:
```bash
bash ci/pipeline.sh
```

---

## 0. Antes de empezar

- Debes tener la **prueba gratuita de Google Cloud** activa, con 300 USD de crédito. No te cobra mientras no actives la cuenta de pago completa.
- Abre https://console.cloud.google.com y revisa arriba a la izquierda que haya un proyecto seleccionado. Si no hay ninguno, crea uno con **Seleccionar proyecto → Proyecto nuevo**, por ejemplo con el nombre `reciclaje-cloud`.
- Copia el **ID del proyecto**. Aparece en el mismo selector y es algo como `reciclaje-cloud-123456`.

## 1. Subir el proyecto a Cloud Shell

1. En la consola, haz clic en el ícono **Activar Cloud Shell** (`>_`), arriba a la derecha. Se abre una terminal en la parte de abajo.
2. En la barra de la terminal, abre el menú **⋮ → Subir** y elige `reciclaje-cloud.zip`.
3. Ejecuta:
   ```bash
   unzip -q reciclaje-cloud.zip && cd reciclaje-cloud
   gcloud config set project TU-ID-DE-PROYECTO
   ```

## 2. Desplegar (un solo comando)

```bash
bash desplegar.sh
```

- Te va a pedir un **correo para las alertas**. Puede ser el de la UTP.
- El script activa las APIs, construye la imagen con Cloud Build y crea toda la infraestructura con Terraform: VPC, Cloud SQL, Cloud Run, bucket, secretos, alertas, panel y presupuesto.
- **Cloud SQL demora unos 10 minutos.** No cierres la pestaña.
- Al final se ve algo así:
  ```
  Link del proyecto : https://reciclaje-api-xxxxxxxxxx.us-central1.run.app
  Chat ReciBot      : .../chat
  Webhook para Unity: .../webhook/reciclaje-evento
  ```

Ese es el link que vas a entregar. Ábrelo y prueba el dashboard y el chat.

> Para desplegar en Santiago, que tiene menor latencia desde Perú, usa `REGION=southamerica-west1 bash desplegar.sh`. Cuesta un poco más.

## 3. Conectar el simulador VR (opcional)

En Unity, abre **SistemaReciclaje → ClienteN8n** y en **Url Webhook** pega el valor de:
```bash
cd ~/reciclaje-cloud/infra && terraform output -raw url_webhook_unity
```
Dale Play. Los eventos del simulador ahora llegan a la nube y aparecen en el dashboard público.

## 4. Antes de la evaluación: subir a 2 instancias mínimas

Con 2 instancias, si una se cae la otra sigue atendiendo. Así lo pide la prueba de resiliencia.
```bash
cd ~/reciclaje-cloud/infra && terraform apply -var="instancias_min=2" -auto-approve
```
Cuando termine la evaluación vuelve a 1 para gastar menos:
```bash
terraform apply -var="instancias_min=1" -auto-approve
```

## 5. Pruebas de carga y resiliencia

```bash
cd ~/reciclaje-cloud && bash carga/ejecutar_pruebas.sh
```
Tarda unos 20 minutos. Instala k6, ejecuta las tres pruebas (carga, pico y resiliencia) y guarda los gráficos y resúmenes en `resultados/`.

Para descargarlos:
```bash
zip -r resultados.zip resultados
```
Luego, en Cloud Shell, abre **⋮ → Descargar** y escribe `reciclaje-cloud/resultados.zip`.

Mientras corre la prueba de pico, abre **Monitoring → Paneles → "Planta de reciclaje - operación"** y toma la captura del panel. Ahí se ve cómo sube el número de instancias.

## 6. Capturas que pide el informe

| Dónde | Qué capturar |
|---|---|
| Monitoring → Paneles | Panel "Planta de reciclaje - operación" durante la prueba de pico |
| Monitoring → Alertas | Lista de políticas de alerta y el uptime check |
| Cloud Run → reciclaje-api → Métricas | Gráfico de instancias y latencia |
| Cloud SQL → instancia | Resumen con **IP privada** y sin IP pública |
| Red de VPC → vpc-reciclaje | Subred 10.20.0.0/24 y rango 10.30.0.0/20 |
| Cloud Storage → bucket → Ciclo de vida | Reglas de ciclo de vida |
| Facturación → Informes | Consumo filtrado por la etiqueta `proyecto = planta-reciclaje-vr` |
| Calculadora (cloud.google.com/products/calculator) | Estimación con Cloud Run, Cloud SQL db-f1-micro y Storage |

Pega cada captura en el recuadro amarillo que le corresponde en el informe. Si me pasas los archivos `resultados/*_resumen.json`, yo lleno la Tabla 13 y las conclusiones.

## 7. Al terminar el curso: borrar todo

```bash
cd ~/reciclaje-cloud && bash destruir.sh
```
Así no se gastan créditos. No borres la carpeta `infra/` antes de ejecutar este comando, porque ahí está el estado de Terraform.

---

## Problemas frecuentes

| Mensaje | Qué hacer |
|---|---|
| `PERMISSION_DENIED` en Cloud Build o en el paso `desplegar-api` del pipeline | Los permisos recién creados tardan 1 o 2 minutos en aplicarse. Ejecuta `bash desplegar.sh` otra vez; Terraform continúa donde se quedó. |
| Error de `servicenetworking` o de peering al crear Cloud SQL | Vuelve a ejecutar `bash desplegar.sh`. |
| `The project does not have a billing account` | Ve a **Facturación → Vincular cuenta de facturación** y elige la cuenta de la prueba gratuita. |
| `allUsers` no permitido (política de la organización) | Pasa si el proyecto está dentro de la organización de la universidad. Crea el proyecto con tu cuenta personal de Gmail, sin organización. |
| Error de cuota en la región | Usa otra región: `REGION=us-east1 bash desplegar.sh`. |
| La página carga pero el dashboard dice "No se pudo actualizar" | Espera 1 minuto: la primera instancia está creando las tablas. Revisa los logs en **Cloud Run → reciclaje-api → Registros**. |
