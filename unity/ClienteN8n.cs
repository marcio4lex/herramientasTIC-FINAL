// TA5 - Planta de Reciclaje VR (ODS 12)
// Envía los eventos del recorrido VR/FPS a un Webhook de n8n y entrega la respuesta a la escena.
// Flujo: interacción en VR -> POST JSON -> n8n procesa -> JSON de respuesta -> panel en VR + log CSV.
using System;
using System.Collections;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

[Serializable]
public class EventoReciclaje
{
    public string sesion;
    public string evento;          // "recoger" | "clasificar" | "consulta" | "prueba"
    public string residuo_id;
    public string residuo_nombre;
    public string contenedor;      // "aprovechable" | "organico" | "no_aprovechable" | "peligroso" | ""
    public string plataforma;      // "VR" o "FPS"
    public string escena;
    public string timestamp;       // ISO 8601
    public float pos_x;
    public float pos_y;
    public float pos_z;
}

[Serializable]
public class EstadisticasN8n
{
    public int recogidos;
    public int aciertos;
    public int errores;
    public int consultas;
    public float tasa_acierto;
}

[Serializable]
public class RespuestaN8n
{
    public bool ok;
    public string tipo;
    public bool correcto;
    public string titulo;
    public string mensaje;
    public string explicacion;
    public string color_hex;
    public string contenedor_correcto;
    public string dato_abierto;
    public bool retro_ia;          // true si la explicación la generó la IA (tutor personalizado)
    public EstadisticasN8n stats;
}

public class ClienteN8n : MonoBehaviour
{
    public static ClienteN8n Instancia { get; private set; }

    [Header("Conexión con n8n (URL de PRODUCCIÓN del nodo Webhook)")]
    [Tooltip("Con n8n en la misma PC: http://localhost:5678/webhook/reciclaje-evento")]
    public string urlWebhook = "https://reciclaje-api-et33iwgowq-uc.a.run.app/webhook/reciclaje-evento";
    [Range(2, 30)] public int timeoutSegundos = 8;

    [Header("Identificación del cliente")]
    [Tooltip("Escriba VR en el proyecto VR y FPS en Objeto3D")]
    public string plataforma = "VR";

    [Header("Evidencias")]
    public bool guardarLogLocal = true;
    [Tooltip("Envía un evento de prueba al iniciar (útil en el Meta XR Simulator, que captura el teclado)")]
    public bool pruebaAlIniciar = true;
    [Tooltip("Tecla para enviar un evento de prueba y comprobar la conexión")]
    public KeyCode teclaPrueba = KeyCode.T;

    /// <summary>Se dispara con cada respuesta (correcta o de error). Lo usan el panel y el tablero.</summary>
    public event Action<RespuestaN8n> OnRespuesta;

    public string Sesion { get; private set; }
    public string RutaLog { get; private set; }
    public RespuestaN8n UltimaRespuesta { get; private set; }

    void Awake()
    {
        if (Instancia != null && Instancia != this) { Destroy(gameObject); return; }
        Instancia = this;
        Sesion = "S" + DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
        RutaLog = Path.Combine(Application.persistentDataPath, "log_eventos_vr.csv");
        Debug.Log($"[TA5] Sesión {Sesion}. Log local: {RutaLog}");
    }

    IEnumerator Start()
    {
        yield return new WaitForSeconds(2f);
        if (pruebaAlIniciar) ProbarConexion();
    }

    void Update()
    {
        // Requiere "Active Input Handling" = Input Manager (Old) o Both
        if (teclaPrueba != KeyCode.None && Input.GetKeyDown(teclaPrueba)) ProbarConexion();
    }

    [ContextMenu("Probar conexión con n8n")]
    public void ProbarConexion()
    {
        EnviarEvento("prueba", "", "Prueba de conexión", "", Vector3.zero, null);
    }

    public void EnviarEvento(string evento, string residuoId, string residuoNombre, string contenedor,
                             Vector3 posicion, Action<RespuestaN8n> alResponder)
    {
        var e = new EventoReciclaje
        {
            sesion = Sesion,
            evento = evento,
            residuo_id = residuoId ?? "",
            residuo_nombre = residuoNombre ?? "",
            contenedor = contenedor ?? "",
            plataforma = plataforma,
            escena = UnityEngine.SceneManagement.SceneManager.GetActiveScene().name,
            timestamp = DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
            pos_x = (float)Math.Round(posicion.x, 2),
            pos_y = (float)Math.Round(posicion.y, 2),
            pos_z = (float)Math.Round(posicion.z, 2)
        };
        StartCoroutine(Enviar(e, alResponder));
    }

    IEnumerator Enviar(EventoReciclaje e, Action<RespuestaN8n> alResponder)
    {
        string json = JsonUtility.ToJson(e);
        float t0 = Time.realtimeSinceStartup;

        using (var req = new UnityWebRequest(urlWebhook, UnityWebRequest.kHttpVerbPOST))
        {
            req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type", "application/json");
            req.timeout = timeoutSegundos;

            yield return req.SendWebRequest();

            int ms = Mathf.RoundToInt((Time.realtimeSinceStartup - t0) * 1000f);
            RespuestaN8n r;

            if (req.result == UnityWebRequest.Result.Success)
            {
                try
                {
                    r = JsonUtility.FromJson<RespuestaN8n>(req.downloadHandler.text);
                    if (r == null) r = Error("n8n respondió vacío", "Revise el nodo 'Responder a Unity'.");
                }
                catch (Exception ex)
                {
                    r = Error("Respuesta no válida", ex.Message);
                }
            }
            else
            {
                r = Error("Sin conexión con n8n",
                    $"{req.error}. ¿El workflow está activo y la URL es /webhook/ (no /webhook-test/)?");
            }

            Debug.Log($"[TA5] {e.evento} {e.residuo_id} -> {e.contenedor} | HTTP {req.responseCode} | {ms} ms | {r.titulo}");
            if (guardarLogLocal) EscribirLog(e, r, req.responseCode, ms);

            UltimaRespuesta = r;
            alResponder?.Invoke(r);
            OnRespuesta?.Invoke(r);
        }
    }

    static RespuestaN8n Error(string titulo, string detalle)
    {
        return new RespuestaN8n
        {
            ok = false, tipo = "error", correcto = false,
            titulo = titulo, mensaje = detalle, explicacion = "", color_hex = "#B71C1C",
            contenedor_correcto = "", dato_abierto = "", stats = new EstadisticasN8n()
        };
    }

    void EscribirLog(EventoReciclaje e, RespuestaN8n r, long http, int ms)
    {
        try
        {
            bool nuevo = !File.Exists(RutaLog);
            using (var sw = new StreamWriter(RutaLog, true, new UTF8Encoding(true)))
            {
                if (nuevo)
                    sw.WriteLine("timestamp;sesion;plataforma;evento;residuo_id;contenedor;http;latencia_ms;ok;correcto;titulo;aciertos;errores");
                var s = r.stats ?? new EstadisticasN8n();
                sw.WriteLine(string.Join(";", new[]
                {
                    e.timestamp, e.sesion, e.plataforma, e.evento, e.residuo_id, e.contenedor,
                    http.ToString(), ms.ToString(), r.ok ? "1" : "0", r.correcto ? "1" : "0",
                    (r.titulo ?? "").Replace(";", ","), s.aciertos.ToString(), s.errores.ToString()
                }));
            }
        }
        catch (Exception ex)
        {
            Debug.LogWarning("[TA5] No se pudo escribir el log: " + ex.Message);
        }
    }

    /// <summary>Busca al jugador (FPSController u OVRPlayerController) a partir de un collider.</summary>
    public static bool EsJugador(Collider c)
    {
        if (c == null) return false;
        if (c.GetComponentInParent<CharacterController>() != null) return true;
        return c.CompareTag("Player");
    }

    /// <summary>Cámara activa: Main Camera, CenterEyeAnchor del Camera Rig o la primera cámara habilitada.</summary>
    public static Camera CamaraActiva()
    {
        if (Camera.main != null && Camera.main.isActiveAndEnabled) return Camera.main;
        foreach (var cam in Camera.allCameras)
            if (cam.isActiveAndEnabled && cam.targetTexture == null) return cam;
        return null;
    }
}
