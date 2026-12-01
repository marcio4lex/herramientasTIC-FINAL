// TA5 - Contenedor con código de colores NTP 900.058:2019 (ámbito municipal).
// Al entrar el jugador con un residuo en la mano, se envía el evento "clasificar" a n8n.
using UnityEngine;

public enum CategoriaNTP
{
    Aprovechable,     // verde
    Organico,         // marrón
    NoAprovechable,   // negro
    Peligroso         // rojo
}

public class ContenedorReciclaje : MonoBehaviour
{
    public CategoriaNTP categoria = CategoriaNTP.Aprovechable;
    [Tooltip("Tamaño de la zona que activa el depósito")]
    public Vector3 zonaDeposito = new Vector3(1.2f, 2f, 1.2f);

    float enfriamiento;
    bool camaraDentro;

    public string IdCategoria
    {
        get
        {
            switch (categoria)
            {
                case CategoriaNTP.Organico: return "organico";
                case CategoriaNTP.NoAprovechable: return "no_aprovechable";
                case CategoriaNTP.Peligroso: return "peligroso";
                default: return "aprovechable";
            }
        }
    }

    public static Color ColorDe(CategoriaNTP c)
    {
        switch (c)
        {
            case CategoriaNTP.Organico: return new Color(0.45f, 0.27f, 0.12f);
            case CategoriaNTP.NoAprovechable: return new Color(0.08f, 0.08f, 0.08f);
            case CategoriaNTP.Peligroso: return new Color(0.80f, 0.10f, 0.10f);
            default: return new Color(0.10f, 0.55f, 0.20f);
        }
    }

    void Awake()
    {
        // Zona de depósito independiente del modelo 3D del tacho
        var zona = new GameObject("ZonaDeposito");
        zona.transform.SetParent(transform, false);
        zona.transform.localPosition = new Vector3(0, zonaDeposito.y * 0.5f, 0);
        var box = zona.AddComponent<BoxCollider>();
        box.isTrigger = true;
        Vector3 s = transform.lossyScale;
        box.size = new Vector3(zonaDeposito.x / Mathf.Max(s.x, 0.01f),
                               zonaDeposito.y / Mathf.Max(s.y, 0.01f),
                               zonaDeposito.z / Mathf.Max(s.z, 0.01f));
        var rb = zona.AddComponent<Rigidbody>();
        rb.isKinematic = true;
        rb.useGravity = false;
        zona.AddComponent<ReenvioTrigger>().destino = this;
    }

    // Detección por cercanía del visor (Meta XR Simulator mueve la cámara con W/A/S/D)
    void Update()
    {
        var cam = ClienteN8n.CamaraActiva();
        if (cam == null) return;
        Vector3 d = cam.transform.position - transform.position;
        bool dentro = Mathf.Abs(d.x) < zonaDeposito.x * 0.5f + 0.45f &&
                      Mathf.Abs(d.z) < zonaDeposito.z * 0.5f + 0.45f &&
                      d.y > -0.5f && d.y < 3f;
        if (dentro && !camaraDentro) JugadorEntro();
        camaraDentro = dentro;
    }

    public void JugadorEntro()
    {
        if (Time.time < enfriamiento) return;
        enfriamiento = Time.time + 1.5f;
        if (PortadorResiduos.Instancia != null) PortadorResiduos.Instancia.Depositar(this);
    }
}

/// <summary>Pasa el OnTriggerEnter de la zona hija al contenedor.</summary>
public class ReenvioTrigger : MonoBehaviour
{
    public ContenedorReciclaje destino;
    void OnTriggerEnter(Collider other)
    {
        if (destino != null && ClienteN8n.EsJugador(other)) destino.JugadorEntro();
    }
}
