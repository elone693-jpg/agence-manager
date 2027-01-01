package fr.agencemanager.agenda

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.graphics.Color
import android.net.Uri
import android.provider.CalendarContract
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.time.LocalDate
import java.time.ZoneId

data class Calendrier(val id: Long, val nom: String, val compte: String)

/** Rendez-vous envoyés à AgenceManager : d'aujourd'hui à 60 jours. */
const val HORIZON_JOURS = 60L

fun calendriers(ctx: Context): List<Calendrier> {
    val out = mutableListOf<Calendrier>()
    ctx.contentResolver.query(
        Calendars.CONTENT_URI,
        arrayOf(Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME),
        "${Calendars.VISIBLE} = 1", null, "${Calendars.ACCOUNT_NAME}, ${Calendars.CALENDAR_DISPLAY_NAME}",
    )?.use { c ->
        while (c.moveToNext()) out += Calendrier(c.getLong(0), c.getString(1) ?: "(sans nom)", c.getString(2) ?: "")
    }
    return out.filter { !it.nom.trim().equals(CALENDRIER_APP, ignoreCase = true) }
}

/**
 * Le calendrier « AgenceManager » du téléphone : local, rattaché à aucun compte Google ou Samsung, donc jamais envoyé chez eux.
 * Notre clé est rangée dans _SYNC_ID et le contenu de la dernière synchro dans SYNC_DATA1 : Android garde ainsi la trace
 * d'une suppression faite par l'utilisateur (DELETED = 1) jusqu'à ce que nous l'ayons lue.
 */
class CalendrierApp(ctx: Context) {
    private val cr = ctx.contentResolver
    private fun Uri.synchro(): Uri = buildUpon()
        .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
        .appendQueryParameter(Calendars.ACCOUNT_NAME, CALENDRIER_APP)
        .appendQueryParameter(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL).build()
    private val evenements = Events.CONTENT_URI.synchro()

    val id: Long by lazy { trouver() ?: creer() }

    fun trouver(): Long? = cr.query(
        Calendars.CONTENT_URI, arrayOf(Calendars._ID), "${Calendars.ACCOUNT_NAME} = ? AND ${Calendars.ACCOUNT_TYPE} = ?",
        arrayOf(CALENDRIER_APP, CalendarContract.ACCOUNT_TYPE_LOCAL), null,
    )?.use { if (it.moveToFirst()) it.getLong(0) else null }

    private fun creer(): Long = ContentUris.parseId(cr.insert(Calendars.CONTENT_URI.synchro(), ContentValues().apply {
        put(Calendars.ACCOUNT_NAME, CALENDRIER_APP)
        put(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
        put(Calendars.NAME, CALENDRIER_APP)
        put(Calendars.CALENDAR_DISPLAY_NAME, CALENDRIER_APP)
        put(Calendars.CALENDAR_COLOR, Color.parseColor("#00808C"))
        put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER)
        put(Calendars.OWNER_ACCOUNT, CALENDRIER_APP)
        put(Calendars.CALENDAR_TIME_ZONE, ZoneId.systemDefault().id)
        put(Calendars.VISIBLE, 1)
        put(Calendars.SYNC_EVENTS, 1)
    }) ?: throw EchecEnvoi("Le téléphone refuse la création du calendrier « $CALENDRIER_APP »."))

    fun lignes(zone: ZoneId): List<Ligne> {
        val out = mutableListOf<Ligne>()
        cr.query(
            evenements,
            arrayOf(Events._ID, Events._SYNC_ID, Events.SYNC_DATA1, Events.DELETED, Events.TITLE, Events.DESCRIPTION, Events.DTSTART, Events.DTEND,
                Events.DURATION, Events.ALL_DAY, Events.RRULE, Events.RDATE),
            "${Events.CALENDAR_ID} = ? AND ${Events.ORIGINAL_ID} IS NULL", arrayOf("$id"), Events._ID,
        )?.use { c ->
            while (c.moveToNext()) {
                val base = c.getString(2)?.let { runCatching { lireContenu(org.json.JSONObject(it)) }.getOrNull() }
                out += Ligne(c.getLong(0), c.getString(1), base, if (c.isNull(6)) null else contenu(c, zone), c.getInt(3) == 1, c.getString(5) ?: "")
            }
        } ?: throw EchecEnvoi("Calendrier du téléphone illisible.")
        return out
    }

    private fun contenu(c: Cursor, zone: ZoneId): Contenu? {
        val debut = c.getLong(6)
        val fin = if (c.isNull(7)) debut + duree(c.getString(8)) else c.getLong(7)
        val (t, s) = lireTitre(c.getString(4) ?: "")
        val b = depuisBornes(debut, fin, c.getInt(9) == 1, zone)
        if (!c.getString(11).isNullOrBlank()) return null
        val r = repetition(c.getString(10), b.d, zone) ?: return null
        return b.copy(t = t, s = s, r = r)
    }

    fun marquer(m: Marque) {
        val v = ContentValues().apply { put(Events._SYNC_ID, m.cle); put(Events.SYNC_DATA1, m.base.json().toString()); put(Events.DIRTY, 0) }
        cr.update(ContentUris.withAppendedId(evenements, m.ligne), v, null, null)
    }
    fun effacer(ligne: Long) { cr.delete(ContentUris.withAppendedId(evenements, ligne), null, null) }
    fun ecrire(ligne: Long?, cle: String, c: Contenu, zone: ZoneId) {
        val b = versBornes(c, zone)
        val v = ContentValues().apply {
            put(Events.TITLE, titreAffiche(c))
            put(Events.DTSTART, b.debut); put(Events.DTEND, b.fin); put(Events.ALL_DAY, if (b.journee) 1 else 0)
            put(Events.EVENT_TIMEZONE, if (b.journee) "UTC" else zone.id)
            put(Events._SYNC_ID, cle); put(Events.SYNC_DATA1, normal(c).json().toString()); put(Events.DIRTY, 0)
        }
        if (ligne == null) {
            v.put(Events.CALENDAR_ID, id)
            cr.insert(evenements, v) ?: throw EchecEnvoi("Écriture refusée dans le calendrier du téléphone.")
        } else cr.update(ContentUris.withAppendedId(evenements, ligne), v, null, null)
    }
    /** Pour repartir de zéro : supprime le calendrier, sans toucher aux tâches d'AgenceManager. */
    fun retirer() { trouver()?.let { cr.delete(ContentUris.withAppendedId(Calendars.CONTENT_URI.synchro(), it), null, null) } }
}

/** Les rendez-vous des autres calendriers. */
class AutresRendezVous(private val ctx: Context, private val exclus: Set<Long>, private val zone: ZoneId) {
    private val cr = ctx.contentResolver

    /** Occurrences des séries comprises ; annulés et refusés écartés. */
    fun lire(du: LocalDate, au: LocalDate): List<Rdv> {
        val debut = du.atStartOfDay(zone).toInstant().toEpochMilli()
        val fin = au.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1
        val uri = Instances.CONTENT_URI.buildUpon().also { ContentUris.appendId(it, debut); ContentUris.appendId(it, fin) }.build()
        val lus = mutableListOf<Triple<Long, Boolean, Rdv>>()
        cr.query(
            uri,
            arrayOf(Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.CALENDAR_ID, Instances.CALENDAR_DISPLAY_NAME, Instances.TITLE,
                Instances.STATUS, Instances.SELF_ATTENDEE_STATUS, Instances.EVENT_ID, Instances.RRULE, Instances.RDATE, Instances.CALENDAR_ACCESS_LEVEL),
            null, null, Instances.BEGIN,
        )?.use { c ->
            while (c.moveToNext()) {
                if (c.getLong(3) in exclus || (c.getString(4) ?: "").trim().equals(CALENDRIER_APP, true)) continue
                if (!c.isNull(6) && c.getInt(6) == Events.STATUS_CANCELED) continue
                if (!c.isNull(7) && c.getInt(7) == Attendees.ATTENDEE_STATUS_DECLINED) continue
                val ev = c.getLong(8)
                val serie = !c.getString(9).isNullOrBlank() || !c.getString(10).isNullOrBlank()
                val b = depuisBornes(c.getLong(0), c.getLong(1), c.getInt(2) == 1, zone)
                // Journée entière vue depuis un autre fuseau : Android peut déborder d'un jour.
                if ((b.x.ifEmpty { b.d }) < du.toString() || b.d > au.toString()) continue
                lus += Triple(ev, c.getInt(11) >= Calendars.CAL_ACCESS_CONTRIBUTOR,
                    Rdv(if (serie) "$ev@${c.getLong(0)}" else "$ev", false, c.getString(4) ?: "", b.copy(t = uneLigne(c.getString(5) ?: "").ifEmpty { "(sans titre)" })))
            }
        }
        val ids = lus.map { it.first }.toSet()
        val fixes = avecInvites(ids) + repetesSansCompte(ids)
        return lus.map { (ev, droit, r) -> r.copy(modifiable = droit && ev !in fixes) }
    }

    /** Événements avec au moins deux participants : les modifier pourrait leur envoyer un message. */
    private fun avecInvites(ids: Set<Long>): Set<Long> {
        val nb = mutableMapOf<Long, Int>()
        for (lot in ids.chunked(200)) cr.query(
            Attendees.CONTENT_URI, arrayOf(Attendees.EVENT_ID), "${Attendees.EVENT_ID} IN (${lot.joinToString(",")})", null, null,
        )?.use { c -> while (c.moveToNext()) nb.merge(c.getLong(0), 1, Int::plus) }
        return nb.filterValues { it > 1 }.keys
    }

    /**
     * Répétitions (ou dates détachées) qu'aucun compte n'a synchronisées. Android ne sait pas en changer une seule date :
     * il efface toutes les occurrences affichées et ne recalcule que la date changée.
     */
    private fun repetesSansCompte(ids: Set<Long>): Set<Long> {
        val out = mutableSetOf<Long>()
        for (lot in ids.chunked(200)) cr.query(
            Events.CONTENT_URI, arrayOf(Events._ID),
            "${Events._ID} IN (${lot.joinToString(",")}) AND (((${Events.RRULE} IS NOT NULL OR ${Events.RDATE} IS NOT NULL) AND ${Events._SYNC_ID} IS NULL) " +
                "OR (${Events.ORIGINAL_ID} IS NOT NULL AND ${Events.ORIGINAL_SYNC_ID} IS NULL))",
            null, null,
        )?.use { c -> while (c.moveToNext()) out += c.getLong(0) }
        return out
    }

    /** Exécute un ordre d'AgenceManager. Renvoie "" ou la raison du refus. */
    fun executer(o: Ordre): String {
        val m = Regex("^(\\d{1,18})(?:@(\\d{1,18}))?$").find(o.ref) ?: return "rendez-vous inconnu"
        val ev = m.groupValues[1].toLong()
        val instance = m.groupValues[2].toLongOrNull()
        val uri = ContentUris.withAppendedId(Events.CONTENT_URI, ev)
        var exception = false
        var avant: Contenu? = null
        cr.query(
            uri, arrayOf(Events.CALENDAR_ID, Events.CALENDAR_ACCESS_LEVEL, Events.DTSTART, Events.DTEND, Events.DURATION, Events.ALL_DAY, Events.TITLE,
                Events.RRULE, Events.RDATE, Events.ORIGINAL_ID, Events.DELETED),
            null, null, null,
        )?.use { c ->
            if (!c.moveToFirst() || c.getInt(10) == 1) return if (o.type == "supprimer") "" else "il n'existe plus sur le téléphone"
            if (c.getLong(0) in exclus) return "son calendrier n'est plus relié"
            if (c.getInt(1) < Calendars.CAL_ACCESS_CONTRIBUTOR) return "son calendrier est en lecture seule"
            val serie = !c.getString(7).isNullOrBlank() || !c.getString(8).isNullOrBlank()
            if (serie != (instance != null)) return "sa répétition a changé sur le téléphone"
            exception = !c.isNull(9)
            val debut = instance ?: c.getLong(2)
            val fin = if (instance != null || c.isNull(3)) debut + (if (c.isNull(4)) c.getLong(3) - c.getLong(2) else duree(c.getString(4))) else c.getLong(3)
            avant = depuisBornes(debut, fin, c.getInt(5) == 1, zone).copy(t = c.getString(6) ?: "")
        } ?: return "calendrier illisible"
        if (ev in avecInvites(setOf(ev))) return "il a des invités"
        if (ev in repetesSansCompte(setOf(ev))) return "c'est un rendez-vous répété sans compte, à changer dans l'agenda du téléphone"
        val exceptions = ContentUris.withAppendedId(Events.CONTENT_EXCEPTION_URI, ev)
        if (o.type == "supprimer") {
            val annule = ContentValues().apply { put(Events.STATUS, Events.STATUS_CANCELED) }
            val ok = when {
                instance != null -> cr.insert(exceptions, annule.apply { put(Events.ORIGINAL_INSTANCE_TIME, instance) }) != null
                // Date déjà détachée d'une série : l'effacer la ferait réapparaître à sa place d'origine.
                exception -> cr.update(uri, annule, null, null) > 0
                else -> cr.delete(uri, null, null) > 0
            }
            return if (ok) "" else "suppression refusée"
        }
        val c = avant?.avec(o.champs) ?: return "date ou heure invalide"
        val b = versBornes(c, zone)
        val v = ContentValues().apply {
            if (o.champs.has("t")) put(Events.TITLE, c.t)
            if (instance != null) put(Events.ORIGINAL_INSTANCE_TIME, instance)
            if (o.champs.has("d")) {
                put(Events.DTSTART, b.debut); put(Events.ALL_DAY, if (b.journee) 1 else 0)
                put(Events.EVENT_TIMEZONE, if (b.journee) "UTC" else zone.id)
                if (instance != null) put(Events.DURATION, if (b.journee) "P${(b.fin - b.debut) / 86_400_000}D" else "P${(b.fin - b.debut) / 1000}S")
                else put(Events.DTEND, b.fin)
            }
        }
        val ok = if (instance != null) cr.insert(exceptions, v) != null else cr.update(uri, v, null, null) > 0
        return if (ok) "" else "modification refusée"
    }
}
