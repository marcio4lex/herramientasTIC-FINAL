// TA5 - Lleva el residuo frente a la cámara y coordina los eventos con n8n.
using UnityEngine;

public class PortadorResiduos : MonoBehaviour
{
    public static PortadorResiduos Instancia { get; private set; }

    [Tooltip("Posición del residuo respecto a la cámara (x, y, z)")]
    public Vector3 offsetCarga = new Vector3(0.25f, -0.35f, 0.8f);

    ResiduoItem enMano;
    Transform puntoCarga;
    bool esperando;
    float avisoHasta;

    void Awake()
    {
        if (Instancia != null && Instancia != this) { Destroy(this); return; }
        Instancia = this;
    }

    Transform PuntoCarga()
    {
        var cam = ClienteN8n.CamaraActiva();
        if (cam == null) return null;
        if (puntoCarga == null || puntoCarga.parent != cam.transform)
        {
            if (puntoCarga == null) puntoCarga = new GameObject("PuntoCarga").transform;
            puntoCarga.SetParent(cam.transform, false);
            puntoCarga.localPosition = offsetCarga;
            puntoCarga.localRotation = Quaternion.identity;
        }
        return puntoCarga;
    }

    Vector3 PosJugador()
    {
        var cam = ClienteN8n.CamaraActiva();
        return cam != null ? cam.transform.position : Vector3.zero;
    }

    public void IntentarRecoger(ResiduoItem item)
    {
        if (esperando) return;
        if (enMano != null)
        {
            if (Time.time < avisoHasta) return;      // evita repetir el aviso al pasar junto a la mesa
            avisoHasta = Time.time + 3f;
            PanelRespuestaVR.MostrarLocal("Ya llevas un residuo",
                $"Primero deposita \"{enMano.nombreVisible}\" en un contenedor.", "#F9A825");
            return;
        }
        var punto = PuntoCarga();
        if (punto == null) return;

        enMano = item;
        item.MarcarRecogido(punto);
        // Evento "recoger": el chatbot de n8n devuelve la explicación del residuo
        ClienteN8n.Instancia.EnviarEvento("recoger", item.residuoId, item.nombreVisible, "", PosJugador(), null);
    }

    public void Depositar(ContenedorReciclaje contenedor)
    {
        if (esperando) return;
        if (enMano == null)
        {
            PanelRespuestaVR.MostrarLocal("Contenedor " + contenedor.IdCategoria.Replace('_', ' '),
                "Acércate a un residuo para recogerlo y luego tráelo aquí.", "#455A64");
            return;
        }

        esperando = true;
        var item = enMano;
        ClienteN8n.Instancia.EnviarEvento("clasificar", item.residuoId, item.nombreVisible,
            contenedor.IdCategoria, PosJugador(), r =>
            {
                esperando = false;
                if (!r.ok) return;                  // sin conexión: el jugador conserva el residuo
                enMano = null;
                if (r.correcto) item.Depositar(contenedor.transform);
                else item.Devolver();               // vuelve a la mesa para intentarlo otra vez
            });
    }

    /// <summary>Consulta al chatbot sin clasificar (punto de información).</summary>
    public void Consultar()
    {
        if (enMano == null)
        {
            ClienteN8n.Instancia.EnviarEvento("consulta", "", "", "", PosJugador(), null);
            return;
        }
        ClienteN8n.Instancia.EnviarEvento("consulta", enMano.residuoId, enMano.nombreVisible, "", PosJugador(), null);
    }
}
