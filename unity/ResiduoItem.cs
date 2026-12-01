// TA5 - Residuo que el jugador recoge al acercarse (no necesita manos ni controles VR).
using UnityEngine;

public class ResiduoItem : MonoBehaviour
{
    [Tooltip("Debe coincidir con un id del catálogo de n8n (ver Data/catalogo_residuos_vr.csv)")]
    public string residuoId = "botella_pet";
    public string nombreVisible = "Botella PET";
    [Tooltip("Distancia a la que se recoge el residuo")]
    public float radioRecojo = 0.9f;

    Vector3 posInicial;
    Quaternion rotInicial;
    Transform padreInicial;
    Vector3 escalaInicial;
    SphereCollider zona;
    float bloqueadoHasta;

    public bool Recogido { get; private set; }

    void Awake()
    {
        posInicial = transform.position;
        rotInicial = transform.rotation;
        padreInicial = transform.parent;
        escalaInicial = transform.localScale;

        // Zona de recojo (trigger) + Rigidbody cinemático para que el CharacterController la detecte
        zona = gameObject.AddComponent<SphereCollider>();
        zona.isTrigger = true;
        float escala = Mathf.Max(0.01f, Mathf.Max(transform.lossyScale.x, transform.lossyScale.z));
        zona.radius = radioRecojo / escala;

        var rb = GetComponent<Rigidbody>();
        if (rb == null) rb = gameObject.AddComponent<Rigidbody>();
        rb.isKinematic = true;
        rb.useGravity = false;
    }

    // En el Meta XR Simulator, W/A/S/D mueven el visor: por eso también se mide la distancia a la cámara.
    void Update()
    {
        if (Recogido || Time.time < bloqueadoHasta || PortadorResiduos.Instancia == null) return;
        var cam = ClienteN8n.CamaraActiva();
        if (cam == null) return;
        Vector3 d = cam.transform.position - transform.position;
        float alto = d.y;
        d.y = 0;
        if (d.magnitude < radioRecojo && alto > -0.5f && alto < 2.5f)
        {
            bloqueadoHasta = Time.time + 1f;
            PortadorResiduos.Instancia.IntentarRecoger(this);
        }
    }

    void OnTriggerEnter(Collider other)
    {
        if (Recogido || Time.time < bloqueadoHasta) return;
        if (!ClienteN8n.EsJugador(other)) return;
        if (PortadorResiduos.Instancia != null) PortadorResiduos.Instancia.IntentarRecoger(this);
    }

    public void MarcarRecogido(Transform puntoCarga)
    {
        Recogido = true;
        zona.enabled = false;
        foreach (var c in GetComponentsInChildren<Collider>()) c.enabled = false;
        transform.SetParent(puntoCarga, false);
        transform.localPosition = Vector3.zero;
        transform.localRotation = Quaternion.identity;
        transform.localScale = escalaInicial * 0.8f;
    }

    /// <summary>Devuelve el residuo a su lugar (clasificación incorrecta).</summary>
    public void Devolver()
    {
        transform.SetParent(padreInicial, true);
        transform.SetPositionAndRotation(posInicial, rotInicial);
        transform.localScale = escalaInicial;
        foreach (var c in GetComponentsInChildren<Collider>()) c.enabled = true;
        Recogido = false;
        bloqueadoHasta = Time.time + 2f;   // evita recogerlo otra vez en el mismo instante
    }

    /// <summary>Clasificación correcta: el residuo "cae" dentro del contenedor y desaparece.</summary>
    public void Depositar(Transform contenedor)
    {
        transform.SetParent(null, true);
        StartCoroutine(Caer(contenedor.position + Vector3.up * 0.4f));
    }

    System.Collections.IEnumerator Caer(Vector3 destino)
    {
        Vector3 inicio = transform.position;
        Vector3 escala = transform.localScale;
        for (float t = 0; t < 1f; t += Time.deltaTime * 2.5f)
        {
            transform.position = Vector3.Lerp(inicio, destino, t);
            transform.localScale = Vector3.Lerp(escala, escala * 0.2f, t);
            yield return null;
        }
        gameObject.SetActive(false);
    }
}
