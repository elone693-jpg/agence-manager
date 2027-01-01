package fr.agencemanager.agenda

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.ZoneId

/** Réglages enregistrés dans l'espace privé de l'app (non sauvegardé : allowBackup=false). */
class Reglages(ctx: Context) {
    private val p = ctx.getSharedPreferences("agenda", Context.MODE_PRIVATE)

    var depot: String
        get() = p.getString("depot", "") ?: ""
        set(v) = p.edit().putString("depot", v.trim().removePrefix("https://github.com/").trim('/')).apply()
    var cle: String
        get() {
            // Versions précédentes : clé en clair, chiffrée à la première lecture.
            p.getString("cle", null)?.let { ancienne -> runCatching { cle = ancienne }; return ancienne }
            return p.getString("cle_chiffree", null)?.let { Coffre.dechiffrer(it) } ?: ""
        }
        set(v) = p.edit().putString("cle_chiffree", Coffre.chiffrer(v.trim())).remove("cle").apply()
    /** Calendriers décochés (identifiants Android). Un calendrier ajouté plus tard est inclus d'office. */
    var exclus: Set<Long>
        get() = (p.getStringSet("exclus", emptySet()) ?: emptySet()).mapNotNull { it.toLongOrNull() }.toSet()
        set(v) = p.edit().putStringSet("exclus", v.map { it.toString() }.toSet()).apply()
    /** 0 = pas de synchro automatique. */
    var minutes: Int
        get() = p.getInt("minutes", 15)
        set(v) = p.edit().putInt("minutes", v).apply()

    // ---------- État de la synchro : écrit tout de suite (commit), il doit survivre à un arrêt de l'app ----------
    /** Identifiant de cette installation. */
    val dev: String
        get() = p.getString("dev", null) ?: java.util.UUID.randomUUID().toString().replace("-", "").take(12).also { p.edit().putString("dev", it).commit() }
    var canal: Long
        get() = p.getLong("canal", 0)
        set(v) { p.edit().putLong("canal", v).commit() }
    val prochain: Long get() = p.getLong("prochain", 1)
    var ops: List<Op>
        get() = JSONArray(p.getString("ops", "[]")).objets().map { Op.lire(it) }
        set(v) { p.edit().putString("ops", JSONArray(v.map { it.json() }).toString()).commit() }
    fun ajouterOps(nouvelles: List<Op>) {
        val ecrit = p.edit().putString("ops", JSONArray((ops + nouvelles).map { it.json() }).toString()).putLong("prochain", nouvelles.last().n + 1).commit()
        if (!ecrit) throw EchecEnvoi("Stockage du téléphone plein.")
    }
    /** Ordres exécutés : identifiant et erreur éventuelle, jusqu'à ce qu'AgenceManager les retire. */
    var faits: List<Pair<String, String>>
        get() = JSONArray(p.getString("faits", "[]")).objets().map { it.getString("id") to it.optString("e") }
        set(v) { p.edit().putString("faits", JSONArray(v.map { JSONObject().put("id", it.first).put("e", it.second) }).toString()).commit() }
    /** Fuseau de l'agence, reçu d'AgenceManager ; celui du téléphone en attendant. */
    var zone: ZoneId
        get() = p.getString("zone", null)?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: ZoneId.systemDefault()
        set(v) { p.edit().putString("zone", v.id).commit() }
    /** Autre dépôt : tout l'échange repart de zéro. */
    fun oublierEchange() { p.edit().remove("dev").remove("canal").remove("prochain").remove("ops").remove("faits").remove("zone").commit() }

    var dernierEtat: String
        get() = p.getString("etat", "Aucune synchro pour l'instant.") ?: ""
        set(v) = p.edit().putString("etat", v).apply()

    /** Raison donnée par Android s'il refuse la synchro automatique. */
    var refusAuto: String
        get() = p.getString("refusAuto", "") ?: ""
        set(v) = p.edit().putString("refusAuto", v).apply()

    val complet get() = Regex("^[\\w.-]+/[\\w.-]+$").matches(depot) && cle.isNotEmpty()
}
