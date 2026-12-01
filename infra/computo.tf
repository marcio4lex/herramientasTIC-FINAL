# ---------------- Imagen del contenedor ----------------
resource "google_artifact_registry_repository" "repo" {
  repository_id          = "reciclaje"
  location               = var.region
  format                 = "DOCKER"
  description            = "Imágenes de la API de la planta de reciclaje"
  labels                 = var.etiquetas
  cleanup_policy_dry_run = false

  # FinOps: solo se guardan las 5 imágenes más recientes.
  cleanup_policies {
    id     = "conservar-5-recientes"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }
  cleanup_policies {
    id     = "borrar-antiguas"
    action = "DELETE"
    condition {
      older_than = "720h"
    }
  }

  depends_on = [google_project_service.apis]
}

# Cloud Build usa la cuenta de servicio de Compute por defecto en los proyectos nuevos.
resource "google_project_iam_member" "build" {
  # Además de construir, el pipeline CI/CD despliega en Cloud Run (run.admin) usando la cuenta de la app (serviceAccountUser).
  for_each = toset(["roles/cloudbuild.builds.builder", "roles/artifactregistry.writer", "roles/logging.logWriter", "roles/storage.objectViewer", "roles/run.admin", "roles/iam.serviceAccountUser"])
  project  = var.proyecto_id
  role     = each.value
  member   = "serviceAccount:${data.google_project.actual.number}-compute@developer.gserviceaccount.com"

  depends_on = [google_project_service.apis]
}

locals {
  dir_app  = "${path.module}/../app"
  archivos = sort(concat(tolist(fileset(local.dir_app, "src/**")), tolist(fileset(local.dir_app, "public/**")), tolist(fileset(local.dir_app, "data/**")), ["package.json", "package-lock.json", "Dockerfile"]))
  hash_app = substr(sha1(join("", [for f in local.archivos : filesha1("${local.dir_app}/${f}")])), 0, 12)
  imagen   = "${var.region}-docker.pkg.dev/${var.proyecto_id}/${google_artifact_registry_repository.repo.repository_id}/reciclaje-api:${local.hash_app}"
}

# Construye la imagen con Cloud Build cada vez que cambia el código de app/.
resource "terraform_data" "imagen" {
  triggers_replace = [local.imagen]

  provisioner "local-exec" {
    command = "gcloud builds submit '${local.dir_app}' --tag '${local.imagen}' --project '${var.proyecto_id}' --quiet"
  }

  depends_on = [google_project_iam_member.build]
}

# ---------------- Identidad de la aplicación ----------------
resource "google_service_account" "app" {
  account_id   = "sa-reciclaje-api"
  display_name = "Cuenta de servicio de la API de reciclaje (Cloud Run)"
  depends_on   = [google_project_service.apis]
}

resource "google_secret_manager_secret_iam_member" "app" {
  # llm-api-key lo crea desplegar.sh con la clave que pega el usuario (no pasa por Terraform ni queda en el estado).
  for_each  = { db = google_secret_manager_secret.db.id, admin = google_secret_manager_secret.admin.id, llm = "projects/${var.proyecto_id}/secrets/llm-api-key" }
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
}

resource "google_storage_bucket_iam_member" "app" {
  bucket = google_storage_bucket.datos.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.app.email}"
}

resource "google_project_iam_member" "app" {
  for_each = toset(["roles/logging.logWriter", "roles/monitoring.metricWriter"])
  project  = var.proyecto_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.app.email}"
}

# ---------------- Cloud Run ----------------
resource "google_cloud_run_v2_service" "api" {
  name                = "reciclaje-api"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false
  labels              = var.etiquetas

  template {
    service_account                  = google_service_account.app.email
    max_instance_request_concurrency = var.concurrencia
    timeout                          = "30s"
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    labels                           = var.etiquetas

    scaling {
      min_instance_count = var.instancias_min
      max_instance_count = var.instancias_max
    }

    # Direct VPC egress: las instancias toman IPs de snet-app y llegan a Cloud SQL por la red privada.
    vpc_access {
      egress = "PRIVATE_RANGES_ONLY"
      network_interfaces {
        network    = google_compute_network.vpc.id
        subnetwork = google_compute_subnetwork.app.id
      }
    }

    containers {
      image = local.imagen

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true # CPU solo mientras atiende peticiones: se factura por uso
        startup_cpu_boost = true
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
        name  = "PG_POOL_MAX"
        value = "3"
      }
      env {
        name  = "BUCKET"
        value = google_storage_bucket.datos.name
      }
      env {
        name = "ADMIN_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.admin.secret_id
            version = "latest"
          }
        }
      }
      env {
        name  = "REGION"
        value = var.region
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

      startup_probe {
        period_seconds    = 3
        failure_threshold = 10
        timeout_seconds   = 2
        http_get {
          path = "/health/live"
          port = 8080
        }
      }
      liveness_probe {
        period_seconds    = 15
        failure_threshold = 3
        timeout_seconds   = 3
        http_get {
          path = "/health/live"
          port = 8080
        }
      }
    }
  }

  depends_on = [
    terraform_data.imagen,
    google_secret_manager_secret_iam_member.app,
    google_secret_manager_secret_version.db,
    google_secret_manager_secret_version.admin,
    google_sql_user.app,
  ]

  # Después del primer despliegue, la imagen la actualiza el pipeline CI/CD (cloudbuild.yaml).
  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version]
  }
}

# Acceso público al link (sin inicio de sesión).
resource "google_cloud_run_v2_service_iam_member" "publico" {
  name     = google_cloud_run_v2_service.api.name
  location = google_cloud_run_v2_service.api.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}
