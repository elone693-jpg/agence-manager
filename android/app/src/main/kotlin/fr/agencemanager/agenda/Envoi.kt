package fr.agencemanager.agenda

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DateFormat
import java.util.Date

class EchecEnvoi(message: String) : Exception(message)

private fun requete(methode: String, url: String, cle: String, corps: JSONObject? = null): Pair<Int, String> {
    val c = URL(url).openConnection() as HttpURLConnection
    try {
        c.requestMethod = methode
        c.connectTimeout = 20_000
        c.readTimeout = 30_000
        c.setRequestProperty("Authorization", "Bearer $cle")
        c.setRequestProperty("Accept", "application/vnd.github+json")
        c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
        c.setRequestProperty("User-Agent", "AgenceManager-Agenda")
        if (corps != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.outputStream.use { it.write(corps.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = c.responseCode
        val texte = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        return code to texte
    } finally {
        c.disconnect()
    }
}

private fun verifier(code: Int, quoi: String) {
    when {
        code in 200..299 -> return
        code == 401 -> throw EchecEnvoi("Clé refusée par GitHub (expirée ou mal copiée).")
        code == 403 -> throw EchecEnvoi("La clé n'a pas le droit Issues en écriture sur ce dépôt.")
        code == 404 -> throw EchecEnvoi("Dépôt introuvable : vérifiez « propriétaire/dépôt » et l'accès de la clé.")
        else -> throw EchecEnvoi("GitHub a répondu $code ($quoi).")
    }
}

/**
 * Envoie l'instantané au dépôt de données. Si une issue « Agenda » attend encore d'être lue par AgenceManager,
 * elle est remplacée au lieu d'en empiler une nouvelle : seule la plus récente compte.
 */
fun envoyer(ctx: Context): String {
    val r = Reglages(ctx)
    val etat = try {
        if (!r.complet) throw EchecEnvoi("Réglages incomplets : dépôt et clé.")
        if (ctx.checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED)
            throw EchecEnvoi("Accès au calendrier non autorisé.")
        val res = texteAgenda(rendezVous(ctx, r.exclus), java.time.ZoneId.systemDefault())
        val base = "https://api.github.com/repos/${r.depot}/issues"
        val (codeListe, liste) = requete("GET", "$base?state=open&per_page=50", r.cle)
        verifier(codeListe, "lecture des issues")
        val issues = JSONArray(liste)
        var existante: Int? = null
        for (i in 0 until issues.length()) {
            val o = issues.getJSONObject(i)
            if (!o.has("pull_request") && o.optString("title").trim().equals("Agenda", true) && o.optString("body").trimStart().startsWith("#AGENDA")) {
                existante = o.getInt("number"); break
            }
        }
        val corps = JSONObject().put("title", "Agenda").put("body", res.texte)
        val (code, _) = if (existante != null) requete("PATCH", "$base/$existante", r.cle, corps) else requete("POST", base, r.cle, corps)
        verifier(code, "envoi")
        val quand = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date())
        "Envoyé le $quand : ${res.nombre} rendez-vous" + (if (res.tronque) " (liste coupée, trop longue)." else ".")
    } catch (e: EchecEnvoi) {
        "Échec : ${e.message}"
    } catch (e: java.io.IOException) {
        "Échec : pas de réseau ou GitHub injoignable (${e.javaClass.simpleName})."
    } catch (e: Exception) {
        "Échec inattendu : ${e.message ?: e.javaClass.simpleName}"
    }
    r.dernierEtat = etat
    return etat
}
