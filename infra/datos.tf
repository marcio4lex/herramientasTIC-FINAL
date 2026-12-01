resource "random_id" "sufijo" {
  byte_length = 3
}

resource "random_password" "db" {
  length  = 24
  special = false
}

resource "random_password" "admin" {
  length  = 32
  special = false
}

# ---------------- Cloud SQL para PostgreSQL ----------------
resource "google_sql_database_instance" "db" {
  name                = "psql-reciclaje-${random_id.sufijo.hex}"
  database_version    = "POSTGRES_16"
  region              = var.region
  deletion_protection = false # proyecto académico: permite terraform destroy al terminar

  settings {
    tier              = var.sql_tier
    edition           = "ENTERPRISE"
    availability_type = "ZONAL" # REGIONAL duplica el costo; ver ADR-03
    disk_type         = "PD_SSD"
    disk_size         = 10
    disk_autoresize   = true
    user_labels       = var.etiquetas

    ip_configuration {
      ipv4_enabled    = false # sin IP pública
      private_network = google_compute_network.vpc.id
      ssl_mode        = "ENCRYPTED_ONLY"
    }

    backup_configuration {
      enabled                        = true
      start_time                     = "07:00" # 02:00 hora de Lima
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
      }
    }

    maintenance_window {
      day  = 7 # domingo
      hour = 8 # 03:00 hora de Lima
    }

    insights_config {
      query_insights_enabled = true
    }
  }

  depends_on = [google_service_networking_connection.psa]

  lifecycle {
    ignore_changes = [settings[0].disk_size]
  }
}

resource "google_sql_database" "app" {
  name     = "reciclaje"
  instance = google_sql_database_instance.db.name
}

resource "google_sql_user" "app" {
  name     = "reciclaje_app"
  instance = google_sql_database_instance.db.name
  password = random_password.db.result
}

# ---------------- Secret Manager ----------------
resource "google_secret_manager_secret" "db" {
  secret_id = "pg-password"
  labels    = var.etiquetas
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "db" {
  secret      = google_secret_manager_secret.db.id
  secret_data = random_password.db.result
}

resource "google_secret_manager_secret" "admin" {
  secret_id = "admin-key"
  labels    = var.etiquetas
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "admin" {
  secret      = google_secret_manager_secret.admin.id
  secret_data = random_password.admin.result
}

# ---------------- Cloud Storage ----------------
resource "google_storage_bucket" "datos" {
  name                        = "${var.proyecto_id}-reciclaje-datos"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true
  labels                      = var.etiquetas

  versioning {
    enabled = true
  }

  # Reportes exportados: pasan a Nearline a los 30 días y se borran a los 180.
  lifecycle_rule {
    condition {
      age            = 30
      matches_prefix = ["exportaciones/"]
    }
    action {
      type          = "SetStorageClass"
      storage_class = "NEARLINE"
    }
  }
  lifecycle_rule {
    condition {
      age            = 180
      matches_prefix = ["exportaciones/"]
    }
    action {
      type = "Delete"
    }
  }
  # Versiones antiguas de cualquier objeto: se conservan 3 y máximo 90 días.
  lifecycle_rule {
    condition {
      num_newer_versions = 3
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = 90
      with_state                 = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }

  depends_on = [google_project_service.apis]
}
