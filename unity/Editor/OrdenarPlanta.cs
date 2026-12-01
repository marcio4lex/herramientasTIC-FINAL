// Ordena los elementos de la planta de reciclaje para que no se vean amontonados.
// Menú: TA5 > Ordenar planta de reciclaje. Se puede ejecutar varias veces; siempre deja el mismo resultado.
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class OrdenarPlanta
{
    [MenuItem("TA5/Ordenar planta de reciclaje")]
    public static void Ordenar()
    {
        var zona = GameObject.Find("ZonaReciclaje_TA5");
        if (zona == null) { Debug.LogWarning("[Orden] No se encontró ZonaReciclaje_TA5 en la escena."); return; }
        var raiz = zona.transform;
        int cambios = 0;

        // 0) El terreno de la plaza sube hacia atrás y tapaba parte de la planta: se aplana el terreno bajo el piso
        //    a la altura del lado de entrada y la planta se apoya justo encima.
        var ter = Terrain.activeTerrain;
        if (ter != null)
        {
            var td = ter.terrainData;
            Vector3 tp = ter.transform.position;
            Vector3 c0 = raiz.position;
            // Altura del lado por donde llega el jugador (el más bajo): así se entra caminando y atrás queda la ladera.
            float h0 = float.MaxValue;
            float hCentro = ter.SampleHeight(new Vector3(c0.x, 0, c0.z)) + tp.y;
            for (float dx = -5.5f; dx <= 5.51f; dx += 0.5f) h0 = Mathf.Min(h0, ter.SampleHeight(new Vector3(c0.x + dx, 0, c0.z - 5.6f)) + tp.y);
            if (Mathf.Abs(hCentro - c0.y) < 0.05f) h0 = c0.y; // ya está aplanado: no se vuelve a tocar
            string muestra = "";
            foreach (var d in new[] { new Vector2(-5.5f, -4f), new Vector2(5.5f, -4f), new Vector2(-5.5f, 5f), new Vector2(5.5f, 5f), new Vector2(0, -4f), new Vector2(0, 5f) })
                muestra += $" ({d.x},{d.y})={ter.SampleHeight(new Vector3(c0.x + d.x, 0, c0.z + d.y)) + tp.y:0.00}";
            int res = td.heightmapResolution;
            int x0 = Mathf.Clamp(Mathf.FloorToInt((c0.x - 6.5f - tp.x) / td.size.x * (res - 1)), 0, res - 1);
            int x1 = Mathf.Clamp(Mathf.CeilToInt((c0.x + 6.5f - tp.x) / td.size.x * (res - 1)), 0, res - 1);
            int z0 = Mathf.Clamp(Mathf.FloorToInt((c0.z - 5f - tp.z) / td.size.z * (res - 1)), 0, res - 1);
            int z1 = Mathf.Clamp(Mathf.CeilToInt((c0.z + 6.5f - tp.z) / td.size.z * (res - 1)), 0, res - 1);
            int w = x1 - x0 + 1, hgt = z1 - z0 + 1;
            var alturas = new float[hgt, w];
            float norm = Mathf.Clamp01((h0 - tp.y) / td.size.y);
            for (int i = 0; i < hgt; i++) for (int j = 0; j < w; j++) alturas[i, j] = norm;
            Undo.RegisterCompleteObjectUndo(td, "Aplanar plaza");
            td.SetHeights(x0, z0, alturas);
            Undo.RecordObject(raiz, "Ordenar");
            raiz.position = new Vector3(c0.x, h0, c0.z);
            EditorUtility.SetDirty(td);
            AssetDatabase.SaveAssets();
            Debug.Log($"[Orden] Terreno aplanado bajo la planta a y = {h0:0.00} (antes:{muestra}).");
            cambios++;
        }

        // 1) Etiquetas de los contenedores: más pequeñas y pegadas a la tapa.
        foreach (var c in zona.GetComponentsInChildren<ContenedorReciclaje>(true))
        {
            var tm = c.GetComponentInChildren<TextMesh>(true);
            if (tm == null) continue;
            Undo.RecordObject(tm, "Ordenar"); Undo.RecordObject(tm.transform, "Ordenar");
            tm.characterSize = 0.022f;
            tm.transform.localPosition = new Vector3(0f, 1.5f, 0f);
            cambios++;
        }

        // 2) Tablero de estadísticas: más alto, más atrás y más ancho, para que no choque con las etiquetas.
        var tablero = zona.GetComponentInChildren<TableroEstadisticas>(true);
        if (tablero != null)
        {
            Undo.RecordObject(tablero.transform, "Ordenar");
            tablero.transform.localPosition = new Vector3(0f, 3.7f, 5.4f);
            tablero.transform.localScale = new Vector3(6f, 2.2f, 0.1f);
            if (tablero.texto != null)
            {
                Undo.RecordObject(tablero.texto, "Ordenar"); Undo.RecordObject(tablero.texto.transform, "Ordenar");
                tablero.texto.transform.localPosition = new Vector3(-2.8f, 4.65f, 5.3f);
                tablero.texto.characterSize = 0.026f;
                tablero.texto.anchor = TextAnchor.UpperLeft;
                tablero.texto.alignment = TextAlignment.Left;
            }
            cambios++;
        }

        // 3) Nombres de los residuos: como etiquetas de precio, inclinadas sobre la mesa delante de cada residuo,
        //    para que no tapen los contenedores que están detrás.
        var etiquetas = new System.Collections.Generic.List<TextMesh>();
        foreach (Transform hijo in raiz)
        {
            var tm = hijo.GetComponent<TextMesh>();
            if (tm != null) etiquetas.Add(tm);
        }
        // Las dos filas quedan intercaladas (la de atrás corrida media posición) para que ningún residuo tape el nombre de otro.
        var todos = new System.Collections.Generic.List<ResiduoItem>(zona.GetComponentsInChildren<ResiduoItem>(true));
        var delante = todos.FindAll(r => r.transform.localPosition.z < -1.5f);
        var atras = todos.FindAll(r => r.transform.localPosition.z >= -1.5f);
        delante.Sort((a, b) => a.transform.localPosition.x.CompareTo(b.transform.localPosition.x));
        atras.Sort((a, b) => a.transform.localPosition.x.CompareTo(b.transform.localPosition.x));
        for (int i = 0; i < delante.Count; i++) Colocar(delante[i], -2.1f + i * 0.85f, -1.75f);
        for (int i = 0; i < atras.Count; i++) Colocar(atras[i], -1.675f + i * 0.85f, -1.25f);

        foreach (var item in todos)
        {
            Vector3 p = item.transform.localPosition;
            TextMesh mejor = etiquetas.Find(tm => tm.text == item.nombreVisible);
            if (mejor == null) continue;
            Undo.RecordObject(mejor, "Ordenar"); Undo.RecordObject(mejor.transform, "Ordenar");
            mejor.characterSize = 0.01f;
            mejor.anchor = TextAnchor.MiddleCenter;
            mejor.transform.localPosition = new Vector3(p.x, 0.93f, p.z - 0.2f);
            mejor.transform.localRotation = Quaternion.Euler(60f, 0f, 0f);
            cambios++;
        }

        // 4) Punto de información de ReciBot.
        foreach (var tm in etiquetas)
        {
            if (tm.text == null || !tm.text.Contains("ReciBot")) continue;
            Undo.RecordObject(tm, "Ordenar"); Undo.RecordObject(tm.transform, "Ordenar");
            tm.text = "ReciBot (IA)\nPregunta aquí";
            tm.characterSize = 0.028f;
            tm.transform.localPosition = new Vector3(5f, 1.9f, -1.5f);
            cambios++;
        }

        // 5) Panel flotante de respuestas: un poco más cerca de la vista.
        var panel = zona.GetComponentInChildren<PanelRespuestaVR>(true);
        if (panel != null) { Undo.RecordObject(panel, "Ordenar"); panel.distancia = 1.1f; cambios++; }

        // 6) Todas las etiquetas 3D respetan la profundidad (antes se dibujaban encima de todo).
        var shader = Shader.Find("TA5/TextoConProfundidad");
        if (shader != null)
        {
            var fuente = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            const string ruta = "Assets/TA5_Reciclaje/Materiales/M_TextoProfundidad.mat";
            var mat = AssetDatabase.LoadAssetAtPath<Material>(ruta);
            if (mat == null) { mat = new Material(shader); AssetDatabase.CreateAsset(mat, ruta); }
            mat.shader = shader;
            mat.mainTexture = fuente.material.mainTexture;
            EditorUtility.SetDirty(mat);
            foreach (var tm in zona.GetComponentsInChildren<TextMesh>(true))
            {
                var mr = tm.GetComponent<MeshRenderer>();
                Undo.RecordObject(mr, "Ordenar");
                mr.sharedMaterial = mat;
            }
            cambios++;
        }
        else Debug.LogWarning("[Orden] No se encontró el shader TA5/TextoConProfundidad.");

        EditorSceneManager.MarkSceneDirty(zona.scene);
        EditorSceneManager.SaveScene(zona.scene);
        Debug.Log($"[Orden] Planta ordenada ({cambios} cambios) y escena guardada.");
    }

    static void Colocar(ResiduoItem r, float x, float z)
    {
        Undo.RecordObject(r.transform, "Ordenar");
        var p = r.transform.localPosition;
        r.transform.localPosition = new Vector3(x, p.y, z);
    }

    // ---- Ayudas para las capturas de la demo (no guardan la escena) ----
    [MenuItem("TA5/Demo/Preparar captura frente al contenedor negro")]
    public static void PrepararCaptura() => Mover(new Vector3(151.2f, AlturaPlanta() + 1.1f, 153.3f), new Vector3(1.2f, 0f, 1.3f));

    [MenuItem("TA5/Demo/Vista general de la planta")]
    public static void VistaGeneral() => Mover(new Vector3(150f, AlturaPlanta() + 1.1f, 147.5f), new Vector3(-0.4f, 0f, -1.75f));

    static float AlturaPlanta()
    {
        var zona = GameObject.Find("ZonaReciclaje_TA5");
        return zona != null ? zona.transform.position.y : 0f;
    }

    [MenuItem("TA5/Demo/Restaurar posiciones")]
    public static void Restaurar()
    {
        var ter = Terrain.activeTerrain;
        float y = ter != null ? ter.SampleHeight(new Vector3(150f, 0, 135f)) + ter.transform.position.y + 1.1f : 1.1f;
        Mover(new Vector3(150f, y, 135f), new Vector3(-0.4f, 0f, -1.75f));
        var zona = GameObject.Find("ZonaReciclaje_TA5");
        if (zona != null) EditorSceneManager.SaveScene(zona.scene);
    }

    static void Mover(Vector3 jugador, Vector3 periodico)
    {
        var j = GameObject.Find("OVRPlayerController");
        if (j != null) { Undo.RecordObject(j.transform, "Demo"); j.transform.position = jugador; j.transform.rotation = Quaternion.identity; }
        var zona = GameObject.Find("ZonaReciclaje_TA5");
        if (zona == null) return;
        var r = zona.transform.Find("Residuo_periodico");
        if (r != null) { Undo.RecordObject(r, "Demo"); r.localPosition = new Vector3(periodico.x, r.localPosition.y, periodico.z); }
        EditorSceneManager.MarkSceneDirty(zona.scene);
        Debug.Log("[Demo] Posiciones aplicadas.");
    }
}
#endif
