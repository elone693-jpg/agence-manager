package fr.agencemanager.agenda

import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class FormatTest {
    private val paris = ZoneId.of("Europe/Paris")
    private fun t(s: String) = Instant.parse(s).toEpochMilli()

    // Le fichier attendu est aussi lu par le test JavaScript (tests/agendaAndroid.test.mjs) : même format que le Raccourci iPhone.
    @Test
    fun `rendez-vous horaires, journee entiere et changement d'heure`() {
        val rdv = listOf(
            // Android range l'heure en UTC ; une journée entière est stockée de minuit UTC à minuit UTC (fin exclusive).
            Rdv(t("2027-01-12T08:00:00Z"), t("2027-01-12T09:30:00Z"), false, "Calendrier (Outlook)", "Comité de direction | budget 2027"),
            Rdv(t("2027-01-14T00:00:00Z"), t("2027-01-16T00:00:00Z"), true, "Calendrier (Outlook)", "Séminaire régional"),
            Rdv(t("2027-03-28T12:00:00Z"), t("2027-03-28T13:00:00Z"), false, "Personnel", "Rendez-vous banque après le changement d'heure"),
        )
        val attendu = javaClass.getResource("/exemple-attendu.txt")!!.readText().trimEnd()
        assertEquals(attendu, texteAgenda(rdv, paris).texte)
    }

    @Test
    fun `retours a la ligne et barres verticales neutralises, calendrier AgenceManager exclu, tri par debut`() {
        val rdv = listOf(
            Rdv(t("2027-01-13T08:00:00Z"), t("2027-01-13T09:00:00Z"), false, "Pro|Outlook", "Point\néquipe"),
            Rdv(t("2027-01-12T08:00:00Z"), t("2027-01-12T09:00:00Z"), false, "AgenceManager", "Tâche de l'app"),
            Rdv(t("2027-01-12T07:00:00Z"), t("2027-01-12T07:30:00Z"), false, "Pro", ""),
        )
        val r = texteAgenda(rdv, paris)
        assertEquals(
            "#AGENDA\n" +
                "2027-01-12T08:00:00+01:00|2027-01-12T08:30:00+01:00|Non|Pro|(sans titre)\n" +
                "2027-01-13T09:00:00+01:00|2027-01-13T10:00:00+01:00|Non|Pro/Outlook|Point équipe",
            r.texte,
        )
        assertEquals(2, r.nombre)
    }

    @Test
    fun `texte trop long pour une issue GitHub, coupe aux lignes entieres`() {
        val rdv = (0 until 2000).map { i -> Rdv(t("2027-01-12T08:00:00Z") + i * 60_000L, t("2027-01-12T09:00:00Z") + i * 60_000L, false, "Pro", "Réunion numéro $i avec un titre assez long pour remplir") }
        val r = texteAgenda(rdv, paris)
        assertTrue(r.texte.length <= LIMITE_CARACTERES, "${r.texte.length} caractères")
        assertTrue(r.tronque)
        assertTrue(r.texte.lines().drop(1).all { it.split("|").size >= 5 })
    }
}
