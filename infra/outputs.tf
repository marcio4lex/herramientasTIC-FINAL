output "url_publica" {
  description = "Link del proyecto (dashboard)."
  value       = google_cloud_run_v2_service.api.uri
}

output "url_chat" {
  value = "${google_cloud_run_v2_service.api.uri}/chat"
}

output "url_webhook_unity" {
  description = "Pegar en ClienteN8n > Url Webhook de Unity para que el simulador VR envíe a la nube."
  value       = "${google_cloud_run_v2_service.api.uri}/webhook/reciclaje-evento"
}

output "imagen" {
  value = local.imagen
}

output "cloud_sql_ip_privada" {
  value = google_sql_database_instance.db.private_ip_address
}

output "bucket" {
  value = google_storage_bucket.datos.name
}

output "panel_monitoring" {
  value = "https://console.cloud.google.com/monitoring/dashboards?project=${var.proyecto_id}"
}

output "admin_key" {
  description = "Clave de /api/admin/* (prueba de resiliencia). Ver con: terraform output -raw admin_key"
  value       = random_password.admin.result
  sensitive   = true
}

output "url_reportes" {
  value = "${google_cloud_run_v2_service.api.uri}/reportes"
}

output "url_clasificador_ia" {
  value = "${google_cloud_run_v2_service.api.uri}/clasificar"
}

output "bot_reportes" {
  value = google_cloud_run_v2_job.bot.name
}
