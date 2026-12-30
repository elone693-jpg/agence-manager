package fr.agencemanager.agenda

import android.content.Context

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
    /** 0 = pas d'envoi automatique. */
    var frequenceHeures: Int
        get() = p.getInt("frequence", 3)
        set(v) = p.edit().putInt("frequence", v).apply()
    var dernierEtat: String
        get() = p.getString("etat", "Aucun envoi pour l'instant.") ?: ""
        set(v) = p.edit().putString("etat", v).apply()

    val complet get() = Regex("^[\\w.-]+/[\\w.-]+$").matches(depot) && cle.isNotEmpty()
}
