variable "proyecto_id" {
  description = "ID del proyecto de Google Cloud (se ve en la consola, arriba a la izquierda)."
  type        = string
}

variable "region" {
  description = "Región. us-central1 es de las más baratas; southamerica-west1 (Santiago) da menos latencia desde Perú."
  type        = string
  default     = "us-central1"
}

variable "correo_alertas" {
  description = "Correo que recibe las alertas de Cloud Monitoring."
  type        = string
}

variable "cuenta_facturacion" {
  description = "ID de la cuenta de facturación (XXXXXX-XXXXXX-XXXXXX) para crear el presupuesto. Vacío = no crea presupuesto."
  type        = string
  default     = ""
}

variable "presupuesto_mensual" {
  description = "Monto del presupuesto mensual en la moneda de la cuenta de facturación."
  type        = number
  default     = 25
}

variable "instancias_min" {
  description = "Instancias mínimas de Cloud Run. Con 1 no hay arranque en frío; subir a 2 durante la evaluación para tolerar la caída de una instancia."
  type        = number
  default     = 1
}

variable "instancias_max" {
  description = "Instancias máximas del autoescalado. Limitado por las conexiones de Cloud SQL (25 en db-f1-micro)."
  type        = number
  default     = 6
}

variable "concurrencia" {
  description = "Peticiones simultáneas por instancia. Cloud Run agrega instancias al llegar a ~60 % de este valor o de la CPU."
  type        = number
  default     = 10
}

variable "sql_tier" {
  description = "Tipo de máquina de Cloud SQL. db-f1-micro (núcleo compartido) para el prototipo."
  type        = string
  default     = "db-f1-micro"
}

variable "llm_modelo" {
  description = "Modelo de IA generativa (API compatible con OpenAI)."
  type        = string
  default     = "openai/gpt-oss-20b"
}

variable "llm_base_url" {
  description = "URL base de la API compatible con OpenAI. Groq por defecto; para OpenAI usar https://api.openai.com/v1."
  type        = string
  default     = "https://api.groq.com/openai/v1"
}

variable "horario_reporte" {
  description = "Cron del bot de reportes (zona America/Lima)."
  type        = string
  default     = "0 7 * * *"
}

variable "usar_cloud_nat" {
  description = "Crea Cloud Router + Cloud NAT para que la salida a internet use la VPC (tiene costo por hora)."
  type        = bool
  default     = false
}

variable "etiquetas" {
  description = "Etiquetas para identificar costos por proyecto (FinOps)."
  type        = map(string)
  default = {
    proyecto = "planta-reciclaje-vr"
    curso    = "servicios-cloud"
    ambiente = "academico"
    ods      = "12"
  }
}
