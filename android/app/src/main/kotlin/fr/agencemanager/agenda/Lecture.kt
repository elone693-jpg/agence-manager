package fr.agencemanager.agenda

import android.content.ContentUris
import android.content.Context
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.time.LocalDate
import java.time.ZoneId

data class Calendrier(val id: Long, val nom: String, val compte: String)

/** Fenêtre envoyée : comme le Raccourci iPhone, les 31 prochains jours (depuis le début de la journée). */
const val HORIZON_JOURS = 31L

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

/** Rendez-vous (occurrences des séries comprises) des calendriers retenus ; annulés et refusés écartés. */
fun rendezVous(ctx: Context, exclus: Set<Long>, zone: ZoneId = ZoneId.systemDefault()): List<Rdv> {
    val debut = LocalDate.now(zone).atStartOfDay(zone).toInstant().toEpochMilli()
    val fin = LocalDate.now(zone).plusDays(HORIZON_JOURS + 1).atStartOfDay(zone).toInstant().toEpochMilli()
    val uri = Instances.CONTENT_URI.buildUpon().also { ContentUris.appendId(it, debut); ContentUris.appendId(it, fin) }.build()
    val out = mutableListOf<Rdv>()
    ctx.contentResolver.query(
        uri,
        arrayOf(Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.CALENDAR_ID, Instances.CALENDAR_DISPLAY_NAME,
            Instances.TITLE, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS),
        null, null, Instances.BEGIN,
    )?.use { c ->
        while (c.moveToNext()) {
            if (c.getLong(3) in exclus) continue
            if (!c.isNull(6) && c.getInt(6) == Events.STATUS_CANCELED) continue
            if (!c.isNull(7) && c.getInt(7) == Attendees.ATTENDEE_STATUS_DECLINED) continue
            out += Rdv(c.getLong(0), c.getLong(1), c.getInt(2) == 1, c.getString(4) ?: "", c.getString(5) ?: "")
        }
    }
    return out
}
