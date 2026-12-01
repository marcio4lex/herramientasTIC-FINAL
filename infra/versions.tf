terraform {
  required_version = ">= 1.4"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 6.14, < 8.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "google" {
  project = var.proyecto_id
  region  = var.region
  # Necesario para la API de presupuestos cuando se usan las credenciales del usuario (Cloud Shell).
  user_project_override = true
  billing_project       = var.proyecto_id
}
