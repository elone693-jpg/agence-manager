package fr.agencemanager.agenda

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

// Mise en forme identique au Raccourci iPhone « Agenda vers AgenceManager » (lu par js/core/agendaIphone.js) :
//   #AGENDA
//   début|fin|Oui ou Non (journée entière)|calendrier|titre
// Dates ISO 8601 avec décalage horaire. Le titre peut contenir « | » (le lecteur recolle la fin de ligne),
// le calendrier non.

/** Un rendez-vous lu dans le calendrier Android (heures en millisecondes depuis 1970, UTC). */
data class Rdv(val debut: Long, val fin: Long, val journee: Boolean, val calendrier: String, val titre: String)

data class Resultat(val texte: String, val nombre: Int, val tronque: Boolean)

/** Calendrier abonné de l'app (ICSx⁵) : jamais renvoyé, sinon les tâches reviendraient en rendez-vous. */
const val CALENDRIER_APP = "AgenceManager"

/** Une issue GitHub accepte 65 536 caractères ; marge pour l'en-tête. */
const val LIMITE_CARACTERES = 60_000

private val ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssxxx")

private fun uneLigne(s: String) = s.replace(Regex("\\s+"), " ").trim()

private fun date(ms: Long, journee: Boolean, zone: ZoneId): String =
    if (journee) {
        // Android range une journée entière à minuit UTC : on garde ce jour-là, à minuit dans le fuseau de l'appareil.
        Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate().atStartOfDay(zone).format(ISO)
    } else {
        OffsetDateTime.ofInstant(Instant.ofEpochMilli(ms), zone).format(ISO)
    }

fun texteAgenda(rdv: List<Rdv>, zone: ZoneId): Resultat {
    val lignes = rdv
        .filter { !it.calendrier.trim().equals(CALENDRIER_APP, ignoreCase = true) }
        .sortedWith(compareBy({ it.debut }, { it.titre }))
        .map { r ->
            val cal = uneLigne(r.calendrier).replace('|', '/')
            val titre = uneLigne(r.titre).ifEmpty { "(sans titre)" }
            "${date(r.debut, r.journee, zone)}|${date(r.fin, r.journee, zone)}|${if (r.journee) "Oui" else "Non"}|$cal|$titre"
        }
    val sb = StringBuilder("#AGENDA")
    var n = 0
    for (l in lignes) {
        if (sb.length + 1 + l.length > LIMITE_CARACTERES) break
        sb.append('\n').append(l)
        n++
    }
    return Resultat(sb.toString(), n, n < lignes.size)
}
