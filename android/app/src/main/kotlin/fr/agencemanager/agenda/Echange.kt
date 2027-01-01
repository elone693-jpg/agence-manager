package fr.agencemanager.agenda

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DateFormat
import java.time.LocalDate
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

/** GitHub : méthode, adresse, corps → code et réponse. Remplacé par un faux serveur dans les tests. */
typealias Transport = (String, String, JSONObject?) -> Pair<Int, String>

private val verrou = Any()

/** Un passage complet, dans les deux sens. Renvoie la phrase affichée à l'utilisateur. */
fun synchroniser(ctx: Context, transport: Transport? = null): String = synchronized(verrou) {
    val r = Reglages(ctx)
    val etat = try {
        if (!r.complet) throw EchecEnvoi("Réglages incomplets : dépôt et clé.")
        for (p in PERMISSIONS) if (ctx.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) throw EchecEnvoi("Accès au calendrier non autorisé.")
        val cle = r.cle
        passage(ctx, r, transport ?: { m, u, c -> requete(m, u, cle, c) })
    } catch (e: EchecEnvoi) {
        "Échec : ${e.message}"
    } catch (e: java.io.IOException) {
        "Échec : pas de réseau ou GitHub injoignable (${e.javaClass.simpleName})."
    } catch (e: Exception) {
        "Échec inattendu : ${e.message ?: e.javaClass.simpleName}"
    } + r.refusAuto.let { if (it.isEmpty()) "" else " Synchro automatique refusée par Android ($it) : utilisez « Synchroniser maintenant »." }
    r.dernierEtat = etat
    etat
}

val PERMISSIONS = arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)

private fun passage(ctx: Context, r: Reglages, http: Transport): String {
    val depot = "https://api.github.com/repos/${r.depot}"
    val cal = CalendrierApp(ctx)

    // 1. Changements faits dans le calendrier AgenceManager : enregistrés avant d'être marqués, pour n'en perdre aucun.
    val det = detecter(cal.lignes(r.zone), r.ops, r.prochain, r.dev, System.currentTimeMillis())
    if (det.ops.isNotEmpty()) r.ajouterOps(det.ops)
    det.marques.forEach { cal.marquer(it) }
    det.effacer.forEach { cal.effacer(it) }

    // 2. Tâches et ordres d'AgenceManager.
    val canal = lireIssueCanal(r, depot, http)
    if (canal != null && canal.dev == r.dev) {
        r.ops = r.ops.filter { it.n > canal.recu }
        val act = appliquer(cal.lignes(r.zone), canal, r.ops, toutRecrire = r.zone != canal.tz)
        act.effacer.forEach { cal.effacer(it) }
        act.changer.forEach { cal.ecrire(it.ligne, it.cle, it.base, canal.tz) }
        act.inserer.forEach { (cle, c) -> cal.ecrire(null, cle, c, canal.tz) }
        if (r.zone != canal.tz) r.zone = canal.tz
        val autres = AutresRendezVous(ctx, r.exclus, canal.tz)
        val faits = r.faits.filter { f -> canal.cmd.any { it.id == f.first } }.toMutableList()
        r.faits = faits
        for (o in canal.cmd) if (faits.none { it.first == o.id }) {
            faits += o.id to autres.executer(o)
            r.faits = faits // enregistré après chaque ordre : un arrêt n'en rejoue qu'un
        }
    }

    // 3. Rendez-vous des autres calendriers et changements en attente.
    val zone = r.zone
    val du = LocalDate.now(zone)
    val au = du.plusDays(HORIZON_JOURS)
    val msg = message(r.dev, r.canal, du.toString(), au.toString(), AutresRendezVous(ctx, r.exclus, zone).lire(du, au), r.ops, r.faits)
    if (canal?.vu != msg.empreinte) envoyer(depot, msg, http)

    val taches = cal.lignes(zone)
    val quand = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date())
    val ignorees = taches.count { it.c == null }
    return "Synchronisé le $quand : ${taches.size} tâches dans l'agenda, ${msg.nombre} rendez-vous envoyés." +
        (if (canal == null) " Ouvrez AgenceManager, puis synchronisez encore ici pour recevoir vos tâches." else "") +
        (if (r.ops.isNotEmpty()) " ${r.ops.size} changement(s) partis, pris en compte à la prochaine ouverture d'AgenceManager." else "") +
        (if (ignorees > 0) " $ignorees tâche(s) avec une répétition qu'AgenceManager ne connaît pas : gardées seulement ici." else "") +
        (if (msg.tronque) " Liste de rendez-vous coupée, trop longue." else "")
}

/** L'issue où AgenceManager écrit. Le téléphone la crée, puis la ferme pour qu'elle ne soit pas prise pour une dictée. */
private fun lireIssueCanal(r: Reglages, depot: String, http: Transport): Canal? {
    if (r.canal > 0) {
        val (code, texte) = http("GET", "$depot/issues/${r.canal}", null)
        if (code != 404 && code != 410) {
            verifier(code, "lecture des tâches")
            val o = JSONObject(texte)
            if (o.optString("title") == TITRE_CANAL) return lireCanal(if (o.isNull("body")) "" else o.getString("body"))
        } else verifierPrive(depot, http) // dépôt introuvable plutôt qu'issue supprimée : erreur ici
    } else verifierPrive(depot, http)
    val (code, texte) = http("POST", "$depot/issues", JSONObject().put("title", TITRE_CANAL).put("body", "#CANAL"))
    verifier(code, "création de l'échange")
    val numero = JSONObject(texte).getLong("number")
    r.canal = numero
    verifier(http("PATCH", "$depot/issues/$numero", JSONObject().put("state", "closed")).first, "création de l'échange")
    return null
}

private fun verifierPrive(depot: String, http: Transport) {
    val (code, texte) = http("GET", depot, null)
    verifier(code, "lecture du dépôt")
    if (!JSONObject(texte).optBoolean("private")) throw EchecEnvoi("Ce dépôt est public : rien n'est envoyé.")
}

/** Une seule issue « Agenda », récrite sur place. */
private fun envoyer(depot: String, msg: Message, http: Transport) {
    verifierPrive(depot, http)
    val (codeListe, liste) = http("GET", "$depot/issues?state=open&per_page=100", null)
    verifier(codeListe, "lecture des issues")
    val existante = JSONArray(liste).objets().firstOrNull {
        !it.has("pull_request") && it.optString("title").trim().equals("Agenda", true) && it.optString("body").trimStart().startsWith("#AGENDA")
    }
    if (existante?.optString("body") == msg.texte) return
    val corps = JSONObject().put("title", "Agenda").put("body", msg.texte)
    val (code, _) = if (existante != null) http("PATCH", "$depot/issues/${existante.getInt("number")}", corps) else http("POST", "$depot/issues", corps)
    verifier(code, "envoi")
}
