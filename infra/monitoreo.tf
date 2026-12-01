locals {
  svc       = google_cloud_run_v2_service.api.name
  host      = trimprefix(google_cloud_run_v2_service.api.uri, "https://")
  filtro_cr = "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${local.svc}\""
  filtro_db = "resource.type = \"cloudsql_database\" AND resource.labels.database_id = \"${var.proyecto_id}:${google_sql_database_instance.db.name}\""
}

resource "google_monitoring_notification_channel" "correo" {
  display_name = "Equipo planta de reciclaje"
  type         = "email"
  labels = {
    email_address = var.correo_alertas
  }
  depends_on = [google_project_service.apis]
}

# ---------------- Disponibilidad medida desde fuera (uptime check) ----------------
resource "google_monitoring_uptime_check_config" "api" {
  display_name     = "reciclaje-api /health/ready"
  timeout          = "10s"
  period           = "60s"
  selected_regions = ["USA", "SOUTH_AMERICA", "EUROPE"]

  http_check {
    path         = "/health/ready"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.proyecto_id
      host       = local.host
    }
  }
}

# ---------------- Alertas ----------------
locals {
  alertas = {
    "Latencia p95 > 800 ms" = {
      filtro = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/request_latencies\""
      alin   = "ALIGN_PERCENTILE_95", red = "REDUCE_MAX", umbral = 800, dur = "300s"
    }
    "Errores 5xx > 10 en 5 min" = {
      filtro = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\""
      alin   = "ALIGN_DELTA", red = "REDUCE_SUM", umbral = 10, dur = "0s"
    }
    "CPU de instancias p95 > 80 %" = {
      filtro = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/cpu/utilizations\""
      alin   = "ALIGN_PERCENTILE_95", red = "REDUCE_MAX", umbral = 0.8, dur = "300s"
    }
    "Memoria de instancias p95 > 85 %" = {
      filtro = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/memory/utilizations\""
      alin   = "ALIGN_PERCENTILE_95", red = "REDUCE_MAX", umbral = 0.85, dur = "300s"
    }
    "Autoescalado en el máximo de instancias" = {
      filtro = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/instance_count\""
      alin   = "ALIGN_MAX", red = "REDUCE_SUM", umbral = var.instancias_max - 0.5, dur = "300s"
    }
    "Cloud SQL CPU > 80 %" = {
      filtro = "${local.filtro_db} AND metric.type = \"cloudsql.googleapis.com/database/cpu/utilization\""
      alin   = "ALIGN_MEAN", red = "REDUCE_MAX", umbral = 0.8, dur = "300s"
    }
    "Cloud SQL conexiones > 20 (máximo 25)" = {
      filtro = "${local.filtro_db} AND metric.type = \"cloudsql.googleapis.com/database/postgresql/num_backends\""
      alin   = "ALIGN_MEAN", red = "REDUCE_SUM", umbral = 20, dur = "120s"
    }
  }
}

resource "google_monitoring_alert_policy" "metricas" {
  for_each              = local.alertas
  display_name          = "Reciclaje - ${each.key}"
  combiner              = "OR"
  notification_channels = [google_monitoring_notification_channel.correo.id]
  user_labels           = var.etiquetas

  conditions {
    display_name = each.key
    condition_threshold {
      filter          = each.value.filtro
      comparison      = "COMPARISON_GT"
      threshold_value = each.value.umbral
      duration        = each.value.dur
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = each.value.alin
        cross_series_reducer = each.value.red
      }
      trigger {
        count = 1
      }
    }
  }

  alert_strategy {
    auto_close = "1800s"
  }
}

resource "google_monitoring_alert_policy" "caida" {
  display_name          = "Reciclaje - Servicio caído (uptime check)"
  combiner              = "OR"
  notification_channels = [google_monitoring_notification_channel.correo.id]
  user_labels           = var.etiquetas

  conditions {
    display_name = "El health check falla desde 2 o más regiones"
    condition_threshold {
      filter          = "metric.type = \"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type = \"uptime_url\" AND metric.labels.check_id = \"${google_monitoring_uptime_check_config.api.uptime_check_id}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 1
      duration        = "60s"
      aggregations {
        alignment_period     = "1200s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.*"]
      }
      trigger {
        count = 1
      }
    }
  }
}

# ---------------- Panel de control ----------------
locals {
  graf = [
    { t = "Peticiones por segundo según código HTTP", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/request_count\"", a = "ALIGN_RATE", r = "REDUCE_SUM", g = ["metric.label.response_code_class"] },
    { t = "Latencia p95 (ms)", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/request_latencies\"", a = "ALIGN_PERCENTILE_95", r = "REDUCE_MAX", g = [] },
    { t = "Latencia p50 (ms)", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/request_latencies\"", a = "ALIGN_PERCENTILE_50", r = "REDUCE_MAX", g = [] },
    { t = "Instancias de Cloud Run (activas / inactivas)", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/instance_count\"", a = "ALIGN_MAX", r = "REDUCE_SUM", g = ["metric.label.state"] },
    { t = "CPU de las instancias (p95)", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/cpu/utilizations\"", a = "ALIGN_PERCENTILE_95", r = "REDUCE_MAX", g = [] },
    { t = "Memoria de las instancias (p95)", f = "${local.filtro_cr} AND metric.type = \"run.googleapis.com/container/memory/utilizations\"", a = "ALIGN_PERCENTILE_95", r = "REDUCE_MAX", g = [] },
    { t = "Cloud SQL: CPU", f = "${local.filtro_db} AND metric.type = \"cloudsql.googleapis.com/database/cpu/utilization\"", a = "ALIGN_MEAN", r = "REDUCE_MAX", g = [] },
    { t = "Cloud SQL: conexiones activas", f = "${local.filtro_db} AND metric.type = \"cloudsql.googleapis.com/database/postgresql/num_backends\"", a = "ALIGN_MEAN", r = "REDUCE_SUM", g = [] },
  ]
}

resource "google_monitoring_dashboard" "panel" {
  dashboard_json = jsonencode({
    displayName = "Planta de reciclaje - operación"
    mosaicLayout = {
      columns = 12
      tiles = [for i, g in local.graf : {
        xPos   = (i % 2) * 6
        yPos   = floor(i / 2) * 4
        width  = 6
        height = 4
        widget = {
          title = g.t
          xyChart = {
            dataSets = [{
              plotType = "LINE"
              timeSeriesQuery = {
                timeSeriesFilter = {
                  filter = g.f
                  aggregation = merge({
                    alignmentPeriod    = "60s"
                    perSeriesAligner   = g.a
                    crossSeriesReducer = g.r
                  }, length(g.g) > 0 ? { groupByFields = g.g } : {})
                }
              }
            }]
          }
        }
      }]
    }
  })
  depends_on = [google_project_service.apis]
}

# ---------------- Presupuesto (FinOps) ----------------
# Se excluyen los créditos para que el presupuesto mida el consumo real aunque la prueba gratuita lo cubra.
resource "google_billing_budget" "mensual" {
  count           = var.cuenta_facturacion == "" ? 0 : 1
  billing_account = var.cuenta_facturacion
  display_name    = "Planta de reciclaje - presupuesto mensual"

  budget_filter {
    projects               = ["projects/${data.google_project.actual.number}"]
    credit_types_treatment = "EXCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      units = tostring(var.presupuesto_mensual)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.8
  }
  threshold_rules {
    threshold_percent = 1.0
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }

  depends_on = [google_project_service.apis]
}
