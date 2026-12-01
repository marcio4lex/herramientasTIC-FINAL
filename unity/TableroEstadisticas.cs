// Tablero fijo dentro de la planta: muestra los contadores que devuelve la API en la nube.
// Es el "dashboard dentro de VR"; el dashboard web completo lo sirve n8n en /webhook/reciclaje-dashboard.
using UnityEngine;

public class TableroEstadisticas : MonoBehaviour
{
    public TextMesh texto;
    public string titulo = "PLANTA DE RECICLAJE - ODS 12";

    void Start()
    {
        if (texto == null) texto = GetComponentInChildren<TextMesh>();
        if (ClienteN8n.Instancia != null) ClienteN8n.Instancia.OnRespuesta += Actualizar;
        Pintar(null);
    }

    void OnDestroy()
    {
        if (ClienteN8n.Instancia != null) ClienteN8n.Instancia.OnRespuesta -= Actualizar;
    }

    void Actualizar(RespuestaN8n r) => Pintar(r);

    static string Corto(string t, int max) => string.IsNullOrEmpty(t) || t.Length <= max ? t : t.Substring(0, max - 1) + "…";

    void Pintar(RespuestaN8n r)
    {
        if (texto == null) return;
        if (r == null || r.stats == null || !r.ok)
        {
            texto.text = $"{titulo}\n\nNube: {(r == null ? "esperando eventos" : "SIN CONEXIÓN")}\n" +
                         "Recoge un residuo y llévalo al tacho\ndel color correcto (NTP 900.058:2019)";
            return;
        }
        var s = r.stats;
        texto.text = $"{titulo}\n\n" +
                     $"Recogidos: {s.recogidos}\n" +
                     $"Aciertos:  {s.aciertos}\n" +
                     $"Errores:   {s.errores}\n" +
                     $"Precisión: {s.tasa_acierto:0}%\n" +
                     $"Consultas al chatbot: {s.consultas}\n\n" +
                     $"Último: {Corto(r.titulo, 34)}";
    }
}
