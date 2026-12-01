// TA5 - Punto de información: al entrar, se consulta al chatbot de n8n por el residuo que se lleva en la mano.
using UnityEngine;

[RequireComponent(typeof(Collider))]
public class PuntoInformacion : MonoBehaviour
{
    float enfriamiento;

    void Awake()
    {
        GetComponent<Collider>().isTrigger = true;
        var rb = GetComponent<Rigidbody>();
        if (rb == null) rb = gameObject.AddComponent<Rigidbody>();
        rb.isKinematic = true;
        rb.useGravity = false;
    }

    bool camaraDentro;

    void Update()
    {
        var cam = ClienteN8n.CamaraActiva();
        if (cam == null) return;
        Vector3 d = cam.transform.position - transform.position;
        d.y = 0;
        bool dentro = d.magnitude < 1.3f;
        if (dentro && !camaraDentro && Time.time >= enfriamiento)
        {
            enfriamiento = Time.time + 2f;
            if (PortadorResiduos.Instancia != null) PortadorResiduos.Instancia.Consultar();
        }
        camaraDentro = dentro;
    }

    void OnTriggerEnter(Collider other)
    {
        if (Time.time < enfriamiento || !ClienteN8n.EsJugador(other)) return;
        enfriamiento = Time.time + 2f;
        if (PortadorResiduos.Instancia != null) PortadorResiduos.Instancia.Consultar();
    }
}
