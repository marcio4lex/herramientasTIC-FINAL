// TA5 - Panel flotante (world space) que muestra la respuesta de n8n frente al jugador.
// Funciona igual con la Main Camera del FPSController y con el CenterEyeAnchor del Camera Rig de Meta XR.
using UnityEngine;
using UnityEngine.UI;

public class PanelRespuestaVR : MonoBehaviour
{
    static PanelRespuestaVR instancia;

    [Header("Ubicación respecto a la cámara")]
    public float distancia = 1.1f;
    public float alturaRelativa = 0.15f;
    public float suavizado = 4f;
    [Header("Tiempo visible (segundos)")]
    public float duracion = 9f;
    [Tooltip("Opcional. Si se deja vacío se usa la fuente integrada LegacyRuntime.ttf")]
    public Font fuente;

    Canvas canvas;
    Image fondo;
    Text txtTitulo, txtMensaje, txtExplicacion, txtDato, txtStats;
    float ocultarEn;

    void Awake()
    {
        instancia = this;
        Construir();
        canvas.gameObject.SetActive(false);
    }

    void OnEnable()
    {
        if (ClienteN8n.Instancia != null) ClienteN8n.Instancia.OnRespuesta += Mostrar;
    }

    void Start()
    {
        // por si ClienteN8n se inicializó después que este componente
        if (ClienteN8n.Instancia != null)
        {
            ClienteN8n.Instancia.OnRespuesta -= Mostrar;
            ClienteN8n.Instancia.OnRespuesta += Mostrar;
        }
    }

    void OnDisable()
    {
        if (ClienteN8n.Instancia != null) ClienteN8n.Instancia.OnRespuesta -= Mostrar;
    }

    void LateUpdate()
    {
        if (!canvas.gameObject.activeSelf) return;
        if (Time.time > ocultarEn) { canvas.gameObject.SetActive(false); return; }

        var cam = ClienteN8n.CamaraActiva();
        if (cam == null) return;
        Vector3 adelante = Vector3.ProjectOnPlane(cam.transform.forward, Vector3.up).normalized;
        if (adelante.sqrMagnitude < 0.01f) adelante = cam.transform.forward;
        Vector3 destino = cam.transform.position + adelante * distancia + Vector3.up * alturaRelativa;
        Transform t = canvas.transform;
        t.position = Vector3.Lerp(t.position, destino, Time.deltaTime * suavizado);
        t.rotation = Quaternion.LookRotation(t.position - cam.transform.position, Vector3.up);
    }

    public static void MostrarLocal(string titulo, string mensaje, string colorHex)
    {
        if (instancia == null) return;
        instancia.Mostrar(new RespuestaN8n
        {
            ok = true, tipo = "local", titulo = titulo, mensaje = mensaje,
            explicacion = "", dato_abierto = "", color_hex = colorHex
        });
    }

    public void Mostrar(RespuestaN8n r)
    {
        if (r == null) return;
        Color c;
        if (!ColorUtility.TryParseHtmlString(string.IsNullOrEmpty(r.color_hex) ? "#263238" : r.color_hex, out c))
            c = new Color(0.15f, 0.2f, 0.22f);
        c.a = 0.92f;
        fondo.color = c;

        txtTitulo.text = r.titulo;
        txtMensaje.text = r.mensaje;
        txtExplicacion.text = r.retro_ia ? "Tutor IA: " + r.explicacion : r.explicacion;
        txtDato.text = string.IsNullOrEmpty(r.dato_abierto) ? "" : "Dato abierto: " + r.dato_abierto;
        txtStats.text = (r.stats != null && r.tipo != "local")
            ? $"Aciertos {r.stats.aciertos}   Errores {r.stats.errores}   Precisión {r.stats.tasa_acierto:0}%   Consultas {r.stats.consultas}"
            : "";

        var cam = ClienteN8n.CamaraActiva();
        if (!canvas.gameObject.activeSelf && cam != null)
            canvas.transform.position = cam.transform.position + cam.transform.forward * distancia;
        canvas.gameObject.SetActive(true);
        ocultarEn = Time.time + duracion;
    }

    // ---------- construcción de la UI por código (no requiere prefabs ni TextMeshPro) ----------
    Material encima;

    void Construir()
    {
        if (fuente == null) fuente = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");

        var go = new GameObject("CanvasRespuestaN8n");
        go.transform.SetParent(transform, false);
        canvas = go.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.WorldSpace;
        go.AddComponent<CanvasScaler>().dynamicPixelsPerUnit = 10;
        var rt = go.GetComponent<RectTransform>();
        rt.sizeDelta = new Vector2(1000, 600);
        canvas.sortingOrder = 100; // se dibuja encima de las etiquetas 3D
        go.transform.localScale = Vector3.one * 0.0012f;

        // Material de UI que se dibuja siempre encima de la escena (como un HUD), aunque haya objetos delante.
        encima = new Material(Shader.Find("UI/Default"));
        encima.SetInt("unity_GUIZTestMode", (int)UnityEngine.Rendering.CompareFunction.Always);
        encima.renderQueue = 4000;

        fondo = CrearImagen(go.transform, "Fondo", Vector2.zero, Vector2.one);
        txtTitulo = CrearTexto(go.transform, "Titulo", 40, FontStyle.Bold, new Vector2(0.04f, 0.78f), new Vector2(0.96f, 0.97f));
        txtMensaje = CrearTexto(go.transform, "Mensaje", 34, FontStyle.Normal, new Vector2(0.04f, 0.55f), new Vector2(0.96f, 0.80f));
        txtExplicacion = CrearTexto(go.transform, "Explicacion", 30, FontStyle.Italic, new Vector2(0.04f, 0.30f), new Vector2(0.96f, 0.55f));
        txtDato = CrearTexto(go.transform, "DatoAbierto", 26, FontStyle.Normal, new Vector2(0.04f, 0.12f), new Vector2(0.96f, 0.30f));
        txtStats = CrearTexto(go.transform, "Stats", 26, FontStyle.Bold, new Vector2(0.04f, 0.02f), new Vector2(0.96f, 0.12f));
    }

    Image CrearImagen(Transform padre, string nombre, Vector2 min, Vector2 max)
    {
        var go = new GameObject(nombre);
        go.transform.SetParent(padre, false);
        var img = go.AddComponent<Image>();
        img.material = encima;
        var rt = img.rectTransform;
        rt.anchorMin = min; rt.anchorMax = max; rt.offsetMin = rt.offsetMax = Vector2.zero;
        return img;
    }

    Text CrearTexto(Transform padre, string nombre, int tam, FontStyle estilo, Vector2 min, Vector2 max)
    {
        var go = new GameObject(nombre);
        go.transform.SetParent(padre, false);
        var t = go.AddComponent<Text>();
        t.material = encima;
        t.font = fuente;
        t.fontSize = tam;
        t.fontStyle = estilo;
        t.color = Color.white;
        t.alignment = TextAnchor.MiddleLeft;
        t.horizontalOverflow = HorizontalWrapMode.Wrap;
        t.verticalOverflow = VerticalWrapMode.Truncate;
        t.resizeTextForBestFit = true;   // el texto se achica para no cortarse
        t.resizeTextMinSize = 18;
        t.resizeTextMaxSize = tam;
        var rt = t.rectTransform;
        rt.anchorMin = min; rt.anchorMax = max; rt.offsetMin = rt.offsetMax = Vector2.zero;
        return t;
    }
}
