# ---------------- Bot RPA de reportes ----------------
# Cloud Run Job con la misma imagen de la API y otro comando. Cloud Scheduler lo ejecuta cada mañana.
resource "google_cloud_run_v2_job" "bot" {
  name                = "bot-reportes"
  location            = var.region
  deletion_protection = false
  labels              = var.etiquetas

  template {
    task_count = 1
    labels     = var.etiquetas

    template {
      service_account = google_service_account.app.email
      max_retries     = 1
      timeout         = "300s"

      vpc_access {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.app.id
        }
      }

      containers {
        image   = local.imagen
        command = ["node", "src/bot/reporte.js"]

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        env {
          name  = "PGHOST"
          value = google_sql_database_instance.db.private_ip_address
        }
        env {
          name  = "PGUSER"
          value = google_sql_user.app.name
        }
        env {
          name  = "PGDATABASE"
          value = google_sql_database.app.name
        }
        env {
          name = "PGPASSWORD"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.db.secret_id
              version = "latest"
            }
          }
        }
        env {
          name  = "PGSSL_CA"
          value = google_sql_database_instance.db.server_ca_cert[0].cert
        }
        env {
          name  = "BUCKET"
          value = google_storage_bucket.datos.name
        }
        env {
          name  = "LLM_BASE_URL"
          value = var.llm_base_url
        }
        env {
          name  = "LLM_MODEL"
          value = var.llm_modelo
        }
        env {
          name = "LLM_API_KEY"
          value_source {
            secret_key_ref {
              secret  = "llm-api-key"
              version = "latest"
            }
          }
        }
      }
    }
  }

  depends_on = [terraform_data.imagen, google_secret_manager_secret_iam_member.app, google_sql_user.app]

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
}

resource "google_service_account" "scheduler" {
  account_id   = "sa-scheduler-reportes"
  display_name = "Cloud Scheduler: ejecuta el bot de reportes"
  depends_on   = [google_project_service.apis]
}

resource "google_cloud_run_v2_job_iam_member" "scheduler" {
  name     = google_cloud_run_v2_job.bot.name
  location = google_cloud_run_v2_job.bot.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler.email}"
}

resource "google_cloud_scheduler_job" "reporte_diario" {
  name             = "reporte-diario"
  description      = "Ejecuta el bot de reportes de la planta de reciclaje"
  schedule         = var.horario_reporte
  time_zone        = "America/Lima"
  region           = var.region
  attempt_deadline = "320s"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.proyecto_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.bot.name}:run"
    body        = base64encode("{}")
    oauth_token {
      service_account_email = google_service_account.scheduler.email
      scope                 = "https://www.googleapis.com/auth/cloud-platform"
    }
  }

  depends_on = [google_cloud_run_v2_job_iam_member.scheduler]
}
