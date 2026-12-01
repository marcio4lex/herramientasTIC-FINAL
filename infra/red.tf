# ---------------- Red ----------------
# VPC personalizada (sin subredes automáticas)
#   snet-app      10.20.0.0/24   IPs de las instancias de Cloud Run (Direct VPC egress)
#   psa-cloudsql  10.30.0.0/20   rango reservado para servicios administrados (Cloud SQL con IP privada)
# El ingreso público lo recibe el Google Front End de Cloud Run (HTTPS, balanceo multizona);
# la VPC no expone ningún puerto a internet.
resource "google_compute_network" "vpc" {
  name                    = "vpc-reciclaje"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "app" {
  name                     = "snet-app"
  ip_cidr_range            = "10.20.0.0/24"
  region                   = var.region
  network                  = google_compute_network.vpc.id
  private_ip_google_access = true # llega a APIs de Google (Storage, Secret Manager) sin salir a internet

  log_config {
    aggregation_interval = "INTERVAL_10_MIN"
    flow_sampling        = 0.2
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

# Rango privado para Cloud SQL (Private Service Access, peering con la red de Google).
resource "google_compute_global_address" "psa" {
  name          = "psa-cloudsql"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  address       = "10.30.0.0"
  prefix_length = 20
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "psa" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.psa.name]
  deletion_policy         = "ABANDON" # evita que terraform destroy falle mientras Cloud SQL libera el peering
}

# ---------------- Firewall ----------------
# Solo se permite el tráfico de la subred de la app hacia PostgreSQL; todo ingreso desde internet se niega.
resource "google_compute_firewall" "app_a_sql" {
  name               = "permitir-app-a-postgres"
  network            = google_compute_network.vpc.name
  direction          = "EGRESS"
  priority           = 1000
  destination_ranges = ["10.30.0.0/20"]
  allow {
    protocol = "tcp"
    ports    = ["5432"]
  }
}

resource "google_compute_firewall" "denegar_ingreso" {
  name          = "denegar-ingreso-internet"
  network       = google_compute_network.vpc.name
  direction     = "INGRESS"
  priority      = 65000
  source_ranges = ["0.0.0.0/0"]
  deny {
    protocol = "all"
  }
  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# ---------------- Cloud NAT (opcional) ----------------
resource "google_compute_router" "router" {
  count   = var.usar_cloud_nat ? 1 : 0
  name    = "router-reciclaje"
  region  = var.region
  network = google_compute_network.vpc.id
}

resource "google_compute_router_nat" "nat" {
  count                              = var.usar_cloud_nat ? 1 : 0
  name                               = "nat-reciclaje"
  router                             = google_compute_router.router[0].name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"
  subnetwork {
    name                    = google_compute_subnetwork.app.id
    source_ip_ranges_to_nat = ["ALL_IP_RANGES"]
  }
}
