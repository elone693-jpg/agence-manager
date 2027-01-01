package fr.agencemanager.agenda

import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SynchroTest {
    private val paris = ZoneId.of("Europe/Paris")
    private fun ms(s: String) = Instant.parse(s).toEpochMilli()
    private val rdv9 = Contenu("Point équipe", "2027-01-12", h = "09:00", f = "10:00")
    private fun canal(ev: Map<String, Contenu>, recu: Long = 0) = Canal("dev", recu, "", paris, "2027-01-01", "2027-12-31", ev, emptyList())
    private fun ligne(id: Long, cle: String?, c: Contenu, base: Contenu? = c) = Ligne(id, cle, base, c)

    @Test
    fun `bornes Android aller-retour, journee entiere, changement d'heure, passage de minuit`() {
        assertEquals(Contenu("", "2027-01-12", "", "09:00", "10:30"), depuisBornes(ms("2027-01-12T08:00:00Z"), ms("2027-01-12T09:30:00Z"), false, paris))
        assertEquals(Contenu("", "2027-01-14", "2027-01-15"), depuisBornes(ms("2027-01-14T00:00:00Z"), ms("2027-01-16T00:00:00Z"), true, paris))
        assertEquals("23:59", depuisBornes(ms("2027-01-12T21:00:00Z"), ms("2027-01-13T01:00:00Z"), false, paris).f)
        for (c in listOf(Contenu("", "2027-03-28", h = "14:00", f = "15:00"), Contenu("", "2027-07-01", "2027-07-03"), Contenu("", "2027-10-31")))
            versBornes(c, paris).let { assertEquals(c, depuisBornes(it.debut, it.fin, it.journee, paris)) }
        assertEquals(3_600_000L, duree("P3600S")); assertEquals(5_400_000L, duree("PT1H30M")); assertEquals(86_400_000L, duree("P1D"))
    }

    @Test
    fun `repetitions connues d'AgenceManager, les autres refusees`() {
        assertEquals("", repetition(null, "2027-01-12", paris))
        assertEquals("hebdo", repetition("FREQ=WEEKLY;WKST=MO;BYDAY=TU", "2027-01-12", paris))
        assertEquals("2sem|2027-06-29", repetition("FREQ=WEEKLY;INTERVAL=2;UNTIL=20270629T215959Z", "2027-01-12", paris))
        assertEquals("mensuel", repetition("FREQ=MONTHLY;BYMONTHDAY=12", "2027-01-12", paris))
        for (r in listOf("FREQ=DAILY", "FREQ=WEEKLY;BYDAY=MO,TU", "FREQ=WEEKLY;COUNT=4", "FREQ=WEEKLY;INTERVAL=3", "FREQ=MONTHLY;BYDAY=2TU")) assertNull(repetition(r, "2027-01-12", paris), r)
    }

    @Test
    fun `detection - creation, modification, suppression, rien sinon`() {
        val lignes = listOf(
            ligne(1, "a", rdv9),
            ligne(2, "b", rdv9.copy(h = "11:00", f = "12:00"), rdv9),
            ligne(3, "c", rdv9.copy(s = true), rdv9),
            Ligne(4, "d", rdv9, rdv9, supprime = true),
            Ligne(5, null, null, Contenu("Nouveau", "2027-02-01"), notes = " salle 2 "),
            Ligne(6, null, null, null),
        )
        val d = detecter(lignes, emptyList(), 7, "dev", 1000)
        assertEquals(listOf("modifier b", "modifier c", "supprimer d", "creer tel-dev-10"), d.ops.map { "${it.type} ${it.cle}" })
        assertEquals(setOf("d", "h", "f"), d.ops[0].champs!!.keySet())
        assertEquals(setOf("s"), d.ops[1].champs!!.keySet())
        assertEquals("salle 2", d.ops[3].champs!!.getString("n"))
        assertEquals(listOf(4L), d.effacer)
        assertEquals(listOf(2L, 3L, 5L), d.marques.map { it.ligne })
    }

    @Test
    fun `arret entre l'enregistrement et le marquage - la creation n'est pas doublee`() {
        val l = listOf(Ligne(5, null, null, Contenu("Nouveau", "2027-02-01")))
        val un = detecter(l, emptyList(), 1, "dev", 1000)
        val deux = detecter(l, un.ops.map { Op.lire(JSONObject(it.json().toString())) }, 2, "dev", 2000)
        assertTrue(deux.ops.isEmpty())
        assertEquals("tel-dev-1", deux.marques.single().cle)
    }

    @Test
    fun `application - ajout, changement, retrait, et rien quand tout est a jour`() {
        val act = appliquer(listOf(ligne(1, "a", rdv9), ligne(2, "b", rdv9), ligne(3, "c", rdv9)), canal(mapOf("a" to rdv9, "b" to rdv9.copy(t = "Autre"), "n" to rdv9)), emptyList())
        assertEquals(listOf("n"), act.inserer.map { it.first })
        assertEquals(listOf(Marque(2, "b", rdv9.copy(t = "Autre"))), act.changer)
        assertEquals(listOf(3L), act.effacer)
        assertEquals(Actions(emptyList(), emptyList(), emptyList()), appliquer(listOf(ligne(1, "a", rdv9)), canal(mapOf("a" to rdv9)), emptyList()))
    }

    @Test
    fun `un changement sans accuse n'est pas ecrase par l'ancienne version`() {
        val h11 = rdv9.copy(h = "11:00", f = "12:00")
        val attente = listOf(Op(1, 0, "modifier", "a", champs(rdv9, h11)), Op(2, 0, "supprimer", "b"), Op(3, 0, "creer", "tel-dev-3", champs(null, rdv9)))
        val act = appliquer(listOf(ligne(1, "a", h11), ligne(3, "tel-dev-3", rdv9)), canal(mapOf("a" to rdv9, "b" to rdv9)), attente)
        assertEquals(Actions(emptyList(), emptyList(), emptyList()), act)
    }

    @Test
    fun `une ligne touchee a l'instant attend le passage suivant, hors periode elle est gardee, en double elle est retiree`() {
        val act = appliquer(listOf(ligne(1, "a", rdv9.copy(t = "Vient de changer"), rdv9), ligne(2, "loin", rdv9.copy(d = "2029-01-01")), ligne(3, "b", rdv9), ligne(4, "b", rdv9)), canal(mapOf("a" to rdv9, "b" to rdv9)), emptyList())
        assertEquals(Actions(emptyList(), emptyList(), listOf(4L)), act)
    }

    @Test
    fun `serie creee sur le telephone - remplacee par ses occurrences apres accuse, sans fausse modification`() {
        val serie = rdv9.copy(r = "hebdo|2027-02-01")
        val relue = lireContenu(serie.json())!!
        assertEquals(serie, relue)
        val l = ligne(1, "tel-dev-1", serie, relue)
        assertTrue(detecter(listOf(l), emptyList(), 2, "dev", 0).ops.isEmpty())
        val act = appliquer(listOf(l), canal(mapOf("tel-dev-1@2027-01-12" to rdv9), 1), emptyList())
        assertEquals(listOf(1L), act.effacer); assertEquals(1, act.inserer.size)
    }

    @Test
    fun `coche devant le titre`() {
        assertEquals("Visas" to true, lireTitre("✅ Visas")); assertEquals("Visas" to true, lireTitre("✓Visas")); assertEquals("Ok Corral" to false, lireTitre("Ok  Corral"))
        val fait = rdv9.copy(s = true)
        assertEquals(fait, normal(fait))
    }

    // Les deux fichiers sont partagés avec tests/telephone.test.mjs : chaque côté lit ce que l'autre écrit.
    @Test
    fun `message du telephone conforme au fichier partage`() {
        val ops = listOf(
            Op(3, 1_800_000_000_000, "creer", "tel-abc123def456-3", champs(null, Contenu("Visas", "2027-01-20", h = "14:00", f = "15:00")).put("n", "salle 2"), 9),
            Op(4, 1_800_000_001_000, "modifier", "t1", champs(rdv9, rdv9.copy(d = "2027-01-13"))),
            Op(5, 1_800_000_002_000, "supprimer", "t2"),
        )
        val rdv = listOf(
            Rdv("42", true, "Calendrier (Outlook)", Contenu("Comité | budget \"2027\"", "2027-01-12", h = "09:00", f = "10:30")),
            Rdv("43@1799884800000", false, "Calendrier (Outlook)", Contenu("Séminaire", "2027-01-14", "2027-01-15")),
        )
        val m = message("abc123def456", 12, "2027-01-11", "2027-03-12", rdv, ops, listOf("o1" to "", "o2" to "il a des invités"))
        fun json(s: String) = JSONObject(s.lines()[1].removePrefix("#TEL "))
        val attendu = json(javaClass.getResource("/message-telephone.txt")!!.readText())
        assertTrue(json(m.texte).also { it.remove("h") }.similar(attendu.also { it.remove("h") }), m.texte)
        assertEquals(32, m.empreinte.length)
    }

    @Test
    fun `issue d'AgenceManager relue, contenus illisibles ecartes`() {
        val c = lireCanal(javaClass.getResource("/message-canal.txt")!!.readText())!!
        assertEquals("abc123def456", c.dev); assertEquals(5L, c.recu); assertEquals(paris, c.tz)
        assertEquals(Contenu("Point équipe", "2027-01-12", h = "09:00", f = "10:00", s = true), c.ev["t1"])
        assertEquals(Contenu("Visas", "2027-01-20"), c.ev["t3"])
        assertEquals(listOf("o3 42 modifier"), c.cmd.map { "${it.id} ${it.ref} ${it.type}" })
        for (mauvais in listOf("", "#CANAL", "#CANAL\n{", "#CANAL\n{\"v\":1}", "autre")) assertNull(lireCanal(mauvais))
        assertNull(lireContenu(JSONObject("""{"t":"x","d":"2027-13-45"}"""))); assertNull(lireContenu(JSONObject("""{"t":"x","d":"2027-01-01","h":"25:00"}""")))
    }

    @Test
    fun `trop de rendez-vous - coupe a un jour entier et l'annonce`() {
        val rdv = (0 until 2000).map { Rdv("$it", true, "Pro", Contenu("Réunion numéro $it avec un titre assez long", java.time.LocalDate.parse("2027-01-11").plusDays(it / 40L).toString(), h = "09:00", f = "10:00")) }
        val m = message("dev", 1, "2027-01-11", "2027-03-12", rdv, emptyList(), emptyList())
        assertTrue(m.texte.length <= LIMITE_CARACTERES + 200 && m.tronque && m.nombre % 40 == 0, "${m.texte.length} ${m.nombre}")
    }
}
