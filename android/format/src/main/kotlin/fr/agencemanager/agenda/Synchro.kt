package fr.agencemanager.agenda

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

// Calculs de la synchro dans les deux sens, sans Android (testés sur toute machine).
// Format des messages : voir js/core/telephone.js. Le téléphone n'écrit que « #TEL », AgenceManager que « #CANAL ».

const val CALENDRIER_APP = "AgenceManager"
const val TITRE_CANAL = "AgenceManager vers téléphone"
/** Une issue GitHub accepte 65 536 caractères. */
const val LIMITE_CARACTERES = 60_000

/**
 * Un bloc du calendrier : titre, jour, dernier jour (journée entière), début, fin, fait, répétition (« hebdo », « 2sem|2027-06-30 »).
 * Heures vides = journée entière.
 */
data class Contenu(val t: String, val d: String, val x: String = "", val h: String = "", val f: String = "", val s: Boolean = false, val r: String = "")

/** Une ligne du calendrier AgenceManager du téléphone. base : contenu à la dernière synchro ; c null : répétition non prise en charge. */
data class Ligne(val id: Long, val cle: String?, val base: Contenu?, val c: Contenu?, val supprime: Boolean = false, val notes: String = "")

/** Changement fait sur le téléphone, gardé et renvoyé jusqu'à l'accusé d'AgenceManager. ligne : ligne d'origine d'une création. */
data class Op(val n: Long, val t: Long, val type: String, val cle: String, val champs: JSONObject? = null, val ligne: Long = 0) {
    fun json(): JSONObject = JSONObject().put("n", n).put("t", t).put("type", type).put("k", cle).put("l", ligne).also { if (champs != null) it.put("c", champs) }
    companion object {
        fun lire(o: JSONObject) = Op(o.getLong("n"), o.getLong("t"), o.getString("type"), o.getString("k"), o.optJSONObject("c"), o.optLong("l"))
    }
}

data class Ordre(val id: String, val ref: String, val type: String, val champs: JSONObject)
data class Canal(val dev: String, val recu: Long, val vu: String, val tz: ZoneId, val du: String, val au: String, val ev: Map<String, Contenu>, val cmd: List<Ordre>)

// ---------- Titres et dates ----------

private val FAIT = Regex("^(?:✓|✔|✅|☑)\uFE0F?\\s*")
fun uneLigne(s: String) = s.replace(Regex("\\s+"), " ").trim()
/** Une tâche faite porte une coche devant son titre ; l'ajouter ou l'enlever change son état. */
fun lireTitre(brut: String): Pair<String, Boolean> {
    val s = uneLigne(brut)
    return s.replace(FAIT, "").take(300).ifEmpty { "(sans titre)" } to FAIT.containsMatchIn(s)
}
fun titreAffiche(c: Contenu) = if (c.s) "✓ ${c.t}" else c.t

private val HM = DateTimeFormatter.ofPattern("HH:mm")
private fun jourUtc(ms: Long): LocalDate = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate()

/** Bornes Android → jour, dernier jour, heures. Une journée entière y est rangée de minuit UTC à minuit UTC. */
fun depuisBornes(debut: Long, fin: Long, journee: Boolean, zone: ZoneId): Contenu {
    if (journee) {
        val d = jourUtc(debut)
        val x = jourUtc(maxOf(fin - 1, debut))
        return Contenu("", d.toString(), if (x > d) x.toString() else "")
    }
    val a = Instant.ofEpochMilli(debut).atZone(zone)
    val b = Instant.ofEpochMilli(maxOf(fin, debut)).atZone(zone)
    val h = a.format(HM)
    // Passé minuit : coupé à 23:59. Durée nulle : pas de fin.
    val f = if (b.toLocalDate() > a.toLocalDate()) "23:59" else b.format(HM)
    return Contenu("", a.toLocalDate().toString(), "", h, if (f > h) f else "")
}

data class Bornes(val debut: Long, val fin: Long, val journee: Boolean)
fun versBornes(c: Contenu, zone: ZoneId): Bornes {
    val d = LocalDate.parse(c.d)
    if (c.h.isEmpty()) {
        val x = if (c.x > c.d) LocalDate.parse(c.x) else d
        return Bornes(d.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(), x.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(), true)
    }
    val h = LocalTime.parse(c.h)
    fun ms(t: LocalTime) = d.atTime(t).atZone(zone).toInstant().toEpochMilli()
    val fin = if (c.f > c.h) ms(LocalTime.parse(c.f)) else ms(h)
    return Bornes(ms(h), maxOf(fin, ms(h)), false)
}

private val DUREE = Regex("^P(?:(\\d+)W)?(?:(\\d+)D)?T?(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?$")
/** Durée d'un événement répété (« P3600S », « PT1H », « P1D »), en millisecondes. */
fun duree(s: String?): Long {
    val m = DUREE.find(s ?: "") ?: return 0
    val (w, d, h, mn, sec) = m.destructured
    fun n(v: String) = v.toLongOrNull() ?: 0
    return 1000 * (n(sec) + 60 * (n(mn) + 60 * (n(h) + 24 * (n(d) + 7 * n(w)))))
}

/** RRULE Android → répétition d'AgenceManager ; "" sans répétition, null si AgenceManager ne sait pas la représenter. */
fun repetition(rrule: String?, jour: String, zone: ZoneId): String? {
    if (rrule.isNullOrBlank()) return ""
    val p = rrule.removePrefix("RRULE:").split(';').filter { it.contains('=') }.associate { it.substringBefore('=').uppercase() to it.substringAfter('=').uppercase() }
    val d = LocalDate.parse(jour)
    val intervalle = p["INTERVAL"]?.toIntOrNull() ?: 1
    if ((p.keys - setOf("FREQ", "INTERVAL", "UNTIL", "WKST", "BYDAY", "BYMONTHDAY")).isNotEmpty()) return null
    val freq = when (p["FREQ"]) {
        "WEEKLY" -> {
            if (p["BYMONTHDAY"] != null || (p["BYDAY"] ?: d.dayOfWeek.name.take(2)) != d.dayOfWeek.name.take(2)) return null
            when (intervalle) { 1 -> "hebdo"; 2 -> "2sem"; else -> return null }
        }
        "MONTHLY" -> if (intervalle == 1 && p["BYDAY"] == null && (p["BYMONTHDAY"] ?: "${d.dayOfMonth}") == "${d.dayOfMonth}") "mensuel" else return null
        else -> return null
    }
    val jusqu = p["UNTIL"] ?: return freq
    val fin = try {
        if (jusqu.length == 8) LocalDate.parse(jusqu, DateTimeFormatter.BASIC_ISO_DATE)
        else java.time.LocalDateTime.parse(jusqu.removeSuffix("Z"), DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")).atOffset(ZoneOffset.UTC).atZoneSameInstant(zone).toLocalDate()
    } catch (e: java.time.DateTimeException) { return null }
    return "$freq|$fin"
}

// ---------- Contenu ↔ JSON ----------

fun Contenu.json(): JSONObject = champs(null, this)
/** Champs à envoyer : ceux qui diffèrent de avant (tous si avant est null). Le jour et les heures voyagent ensemble. */
fun champs(avant: Contenu?, c: Contenu): JSONObject {
    val o = JSONObject()
    if (avant == null || avant.t != c.t) o.put("t", c.t)
    val repete = c.r.isNotEmpty() && c.r != avant?.r
    if (avant == null || repete || listOf(avant.d, avant.x, avant.h, avant.f) != listOf(c.d, c.x, c.h, c.f)) {
        o.put("d", c.d)
        if (c.x.isNotEmpty()) o.put("x", c.x)
        if (c.h.isNotEmpty()) o.put("h", c.h).put("f", c.f)
    }
    if (if (avant == null) c.s else avant.s != c.s) o.put("s", if (c.s) 1 else 0)
    if (repete) o.put("r", JSONObject().put("freq", c.r.substringBefore('|')).also { if ('|' in c.r) it.put("jusqu", c.r.substringAfter('|')) })
    return o
}

private val JOUR = Regex("^\\d{4}-\\d{2}-\\d{2}$")
private val HEURE = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
/** Applique des champs reçus à un contenu ; null si une date ou une heure est invalide. */
fun Contenu.avec(o: JSONObject): Contenu? {
    var c = this
    if (o.has("t")) c = c.copy(t = uneLigne(o.optString("t")).ifEmpty { "(sans titre)" })
    if (o.has("d")) {
        c = c.copy(d = o.optString("d"), x = o.optString("x"), h = o.optString("h"), f = o.optString("f"))
        if (!JOUR.matches(c.d) || runCatching { LocalDate.parse(c.d) }.isFailure) return null
        if (c.x.isNotEmpty() && (!JOUR.matches(c.x) || runCatching { LocalDate.parse(c.x) }.isFailure)) return null
        if ((c.h.isNotEmpty() && !HEURE.matches(c.h)) || (c.f.isNotEmpty() && !HEURE.matches(c.f))) return null
    }
    if (o.has("s")) c = c.copy(s = o.optInt("s") == 1)
    o.optJSONObject("r")?.let { r -> c = c.copy(r = listOf(r.optString("freq"), r.optString("jusqu")).filter { it.isNotEmpty() }.joinToString("|")) }
    return c
}
fun lireContenu(o: JSONObject): Contenu? = if (o.has("d")) Contenu("(sans titre)", "").avec(o) else null

/** Issue écrite par AgenceManager ; null si elle est vide ou illisible. */
fun lireCanal(corps: String): Canal? = try {
    val ligne = corps.lines().firstOrNull { it.startsWith("{") }
    if (!corps.startsWith("#CANAL") || ligne == null) null
    else {
        val o = JSONObject(ligne)
        val ev = LinkedHashMap<String, Contenu>()
        o.getJSONArray("ev").objets().forEach { e -> lireContenu(e)?.let { ev[e.getString("k")] = it } }
        val cmd = o.getJSONArray("cmd").objets().map { Ordre(it.getString("id"), it.getString("r"), it.getString("type"), it.optJSONObject("c") ?: JSONObject()) }
        LocalDate.parse(o.getString("du")); LocalDate.parse(o.getString("au"))
        if (o.getInt("v") != 1) null else Canal(o.getString("dev"), o.getLong("recu"), o.getString("vu"), ZoneId.of(o.getString("tz")), o.getString("du"), o.getString("au"), ev, cmd)
    }
} catch (e: org.json.JSONException) { null } catch (e: java.time.DateTimeException) { null }

fun JSONArray.objets(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

// ---------- Changements faits sur le téléphone ----------

data class Marque(val ligne: Long, val cle: String, val base: Contenu)
data class Detection(val ops: List<Op>, val marques: List<Marque>, val effacer: List<Long>)

/**
 * Compare chaque ligne à son contenu de la dernière synchro.
 * marques : lignes à considérer comme synchronisées une fois les ops enregistrées ; effacer : suppressions à terminer.
 * Une ligne simplement absente n'est jamais une suppression : seule compte celle faite par l'utilisateur.
 */
fun detecter(lignes: List<Ligne>, enAttente: List<Op>, prochain: Long, dev: String, maintenant: Long): Detection {
    val ops = mutableListOf<Op>()
    val marques = mutableListOf<Marque>()
    val effacer = mutableListOf<Long>()
    var n = prochain
    for (l in lignes) {
        if (l.supprime) {
            if (l.cle != null) ops += Op(n++, maintenant, "supprimer", l.cle)
            effacer += l.id
            continue
        }
        val c = l.c ?: continue
        if (l.cle == null) {
            val ch = champs(null, c).also { if (l.notes.isNotBlank()) it.put("n", l.notes.trim().take(5000)) }
            // Arrêt entre l'enregistrement de l'op et le marquage de la ligne : reprendre l'op au lieu de créer un double.
            val deja = enAttente.firstOrNull { it.type == "creer" && it.ligne == l.id && it.champs?.similar2(ch) == true }
            val cle = deja?.cle ?: "tel-$dev-$n"
            if (deja == null) ops += Op(n++, maintenant, "creer", cle, ch, l.id)
            marques += Marque(l.id, cle, c)
        } else if (l.base != c) {
            val ch = champs(l.base, c)
            if (ch.length() > 0) ops += Op(n++, maintenant, "modifier", l.cle, ch)
            marques += Marque(l.id, l.cle, c)
        }
    }
    return Detection(ops, marques, effacer)
}
/** JSONObject.similar n'existe pas sur Android. */
private fun JSONObject.similar2(o: JSONObject): Boolean = keys().asSequence().toSet() == o.keys().asSequence().toSet() &&
    keys().asSequence().all { k -> opt(k).toString() == o.opt(k).toString() }

// ---------- Tâches reçues d'AgenceManager ----------

data class Actions(val inserer: List<Pair<String, Contenu>>, val changer: List<Marque>, val effacer: List<Long>)

/**
 * Ce qu'il faut changer dans le calendrier du téléphone. enAttente : ops sans accusé, qui gardent la priorité à l'écran.
 * toutRecrire : le fuseau de l'agence a changé, les mêmes heures ne correspondent plus aux mêmes instants.
 */
fun appliquer(lignes: List<Ligne>, canal: Canal, enAttente: List<Op>, toutRecrire: Boolean = false): Actions {
    val voulus = LinkedHashMap(canal.ev)
    val creations = mutableSetOf<String>()
    for (o in enAttente) when (o.type) {
        "creer" -> creations += o.cle
        "supprimer" -> voulus.remove(o.cle)
        "modifier" -> voulus[o.cle]?.let { v -> o.champs?.let { v.avec(it) }?.let { voulus[o.cle] = it } }
    }
    val changer = mutableListOf<Marque>()
    val effacer = mutableListOf<Long>()
    val vus = mutableSetOf<String>()
    for (l in lignes) {
        val cle = l.cle ?: continue
        if (l.supprime || l.c == null || l.c != l.base) { vus += cle; continue } // touché à l'instant : au prochain passage
        if (!vus.add(cle)) { effacer += l.id; continue }
        val v = voulus[cle]
        if (v == null) {
            // Hors de la période annoncée, AgenceManager ne dit rien de cette tâche : la garder.
            if (cle !in creations && l.c.d >= canal.du && l.c.d <= canal.au) effacer += l.id
            else if (toutRecrire) changer += Marque(l.id, cle, l.c)
        } else if (toutRecrire || normal(v) != l.c) changer += Marque(l.id, cle, v)
    }
    return Actions(voulus.filterKeys { it !in vus }.map { it.key to it.value }, changer, effacer)
}
/** Contenu tel qu'il sera relu dans le calendrier. */
fun normal(c: Contenu): Contenu {
    val (t, s) = lireTitre(titreAffiche(c))
    return c.copy(t = t, s = s, x = if (c.h.isEmpty() && c.x > c.d) c.x else "", f = if (c.h.isNotEmpty() && c.f > c.h) c.f else "")
}

// ---------- Message envoyé ----------

/** Rendez-vous d'un autre calendrier du téléphone. ref : identifiant Android, suivi de @début pour une série. */
data class Rdv(val ref: String, val modifiable: Boolean, val calendrier: String, val c: Contenu)
data class Message(val texte: String, val empreinte: String, val nombre: Int, val tronque: Boolean)

fun message(dev: String, canal: Long, du: String, au: String, rdv: List<Rdv>, ops: List<Op>, faits: List<Pair<String, String>>): Message {
    fun composer(liste: List<JSONObject>, fin: String, h: String) = "#AGENDA\n#TEL " + JSONObject().put("v", 1).put("dev", dev).put("canal", canal).put("h", h).put("du", du).put("au", fin)
        .put("rdv", JSONArray(liste)).put("ops", JSONArray(ops.map { it.json() }))
        .put("fait", JSONArray(faits.map { (id, e) -> JSONObject().put("id", id).also { o -> if (e.isNotEmpty()) o.put("e", e) } }))
    var taille = composer(emptyList(), au, "").length + 80
    var fin = au
    val liste = mutableListOf<Pair<String, JSONObject>>()
    for (r in rdv.sortedWith(compareBy({ it.c.d }, { it.c.h }, { it.ref }))) {
        val o = r.c.json().put("r", r.ref).put("c", uneLigne(r.calendrier)).also { it.put("m", if (r.modifiable) 1 else 0) }
        taille += o.toString().length + 1
        if (taille > LIMITE_CARACTERES) { fin = LocalDate.parse(r.c.d).minusDays(1).toString(); break } // le reste n'est pas annoncé
        liste += r.c.d to o
    }
    val gardes = liste.filter { it.first <= fin }.map { it.second }
    val h = java.security.MessageDigest.getInstance("SHA-256").digest(composer(gardes, fin, "").toByteArray()).take(16).joinToString("") { "%02x".format(it) }
    return Message(composer(gardes, fin, h), h, gardes.size, fin != au)
}
