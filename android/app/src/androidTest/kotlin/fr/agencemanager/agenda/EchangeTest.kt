package fr.agencemanager.agenda

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.CalendarContract
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Passages complets sur le vrai fournisseur de calendrier d'Android, avec un faux GitHub. Les changements « à la main » passent par l'accès ordinaire d'une app d'agenda. */
@RunWith(AndroidJUnit4::class)
class EchangeTest {
    @get:Rule val droits: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)
    private val ctx: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private val cr = ctx.contentResolver
    private val zone = ZoneId.systemDefault()
    private val demain = LocalDate.now(zone).plusDays(1)
    private var pro = 0L

    private val issues = sortedMapOf<Int, JSONObject>()
    private var public = false
    private val github: Transport = { methode, url, corps ->
        val n = Regex("/issues/(\\d+)$").find(url)?.groupValues?.get(1)?.toInt()
        when {
            methode == "GET" && url.endsWith("/issues?state=open&per_page=100") -> 200 to JSONArray(issues.values.filter { it.optString("state") == "open" }).toString()
            methode == "GET" && n != null -> issues[n]?.let { 200 to it.toString() } ?: (404 to "{}")
            methode == "GET" -> 200 to JSONObject().put("private", !public).toString()
            methode == "POST" -> { val k = issues.size + 1; issues[k] = JSONObject(corps.toString()).put("number", k).put("state", "open"); 201 to issues[k].toString() }
            else -> { corps!!.keys().forEach { issues[n]!!.put(it, corps.get(it)) }; 200 to issues[n].toString() }
        }
    }
    private val envoye get() = JSONObject(issues.values.first { it.getString("title") == "Agenda" }.getString("body").lines()[1].removePrefix("#TEL "))
    private val ops get() = envoye.getJSONArray("ops").objets()

    private fun passer(): String = synchroniser(ctx, github).also { assertTrue(it, it.startsWith("Synchronisé")) }
    /** Ce qu'écrirait AgenceManager : tâches, ordres, et accusé de tout ce qui est arrivé. */
    private fun agenceManager(ev: List<JSONObject>, cmd: List<JSONObject> = emptyList(), tz: String = zone.id) {
        val m = envoye
        val recu = m.getJSONArray("ops").objets().maxOfOrNull { it.getLong("n") } ?: (Reglages(ctx).prochain - 1)
        issues[m.getInt("canal")]!!.put("body", "#CANAL\n" + JSONObject().put("v", 1).put("dev", m.getString("dev")).put("recu", recu).put("vu", m.getString("h")).put("tz", tz)
            .put("du", demain.minusDays(15).toString()).put("au", demain.plusDays(364).toString()).put("ev", JSONArray(ev)).put("cmd", JSONArray(cmd)))
    }
    private fun ev(k: String, t: String, d: LocalDate = demain, h: String = "09:00", f: String = "10:00") = JSONObject().put("k", k).put("t", t).put("d", "$d").put("h", h).put("f", f)

    private fun ms(d: LocalDate, h: String) = d.atTime(LocalTime.parse(h)).atZone(zone).toInstant().toEpochMilli()
    private fun evenement(cal: Long, titre: String, d: LocalDate = demain, h: String = "09:00", rrule: String? = null, compte: String? = null): Long = ContentUris.parseId(cr.insert(if (compte == null) Events.CONTENT_URI else commeCompte(Events.CONTENT_URI), ContentValues().apply {
        if (compte != null) put(Events._SYNC_ID, compte)
        put(Events.CALENDAR_ID, cal); put(Events.TITLE, titre); put(Events.DTSTART, ms(d, h)); put(Events.EVENT_TIMEZONE, zone.id)
        if (rrule == null) put(Events.DTEND, ms(d, h) + 3_600_000) else { put(Events.DURATION, "P3600S"); put(Events.RRULE, rrule) }
    })!!)
    private fun changer(id: Long, vararg v: Pair<String, Any>) = assertEquals(1, cr.update(ContentUris.withAppendedId(Events.CONTENT_URI, id), ContentValues().apply {
        v.forEach { (k, x) -> if (x is Long) put(k, x) else put(k, x.toString()) }
    }, null, null))
    /** Ce que voit une app d'agenda : titre → début. */
    private fun visibles(cal: Long): Map<String, Long> {
        val uri = Instances.CONTENT_URI.buildUpon().also { ContentUris.appendId(it, ms(demain.minusDays(1), "00:00")); ContentUris.appendId(it, ms(demain.plusDays(40), "00:00")) }.build()
        val out = mutableMapOf<String, Long>()
        cr.query(uri, arrayOf(Instances.TITLE, Instances.BEGIN, Instances.STATUS), "${Instances.CALENDAR_ID} = $cal", null, Instances.BEGIN)!!.use { c ->
            while (c.moveToNext()) if (c.isNull(2) || c.getInt(2) != Events.STATUS_CANCELED) out["${c.getString(0)}${if (c.getString(0) in out) " ${out.size}" else ""}"] = c.getLong(1)
        }
        return out
    }
    /** État complet d'un calendrier, joint aux échecs. */
    private fun etat(cal: Long): String {
        val sb = StringBuilder("\nÉvénements :")
        cr.query(Events.CONTENT_URI, arrayOf("_id", "title", "dtstart", "dtend", "duration", "rrule", "_sync_id", "original_id", "original_sync_id", "originalInstanceTime", "eventStatus", "deleted", "lastDate"), "calendar_id = $cal", null, "_id")!!.use { c ->
            while (c.moveToNext()) sb.append("\n" + (0 until c.columnCount).joinToString(" | ") { "${c.getColumnName(it)}=${c.getString(it)}" })
        }
        return sb.append("\nInstances : ${visibles(cal)}").toString()
    }
    private val app get() = CalendrierApp(ctx).trouver()!!
    private fun idDe(titre: String): Long = cr.query(Events.CONTENT_URI, arrayOf(Events._ID), "${Events.TITLE} = ? AND ${Events.DELETED} = 0", arrayOf(titre), null)!!.use { assertTrue(titre, it.moveToFirst()); it.getLong(0) }
    private fun commeCompte(u: Uri) = u.buildUpon().appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
        .appendQueryParameter(Calendars.ACCOUNT_NAME, "essai").appendQueryParameter(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL).build()

    @Before fun preparer() {
        nettoyer()
        Reglages(ctx).apply { depot = "essai/donnees"; cle = "fausse"; exclus = emptySet() }
        pro = ContentUris.parseId(cr.insert(commeCompte(Calendars.CONTENT_URI), ContentValues().apply {
            put(Calendars.ACCOUNT_NAME, "essai"); put(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL); put(Calendars.NAME, "Pro"); put(Calendars.CALENDAR_DISPLAY_NAME, "Pro")
            put(Calendars.CALENDAR_COLOR, 0xff0000); put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER); put(Calendars.OWNER_ACCOUNT, "essai"); put(Calendars.VISIBLE, 1); put(Calendars.SYNC_EVENTS, 1)
        })!!)
    }
    @After fun nettoyer() {
        CalendrierApp(ctx).retirer()
        cr.delete(commeCompte(Calendars.CONTENT_URI), "${Calendars.ACCOUNT_NAME} = ?", arrayOf("essai"))
        ctx.getSharedPreferences("agenda", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test fun tachesDansLesDeuxSens() {
        passer()
        assertEquals("closed", issues[envoye.getInt("canal")]!!.getString("state"))
        agenceManager(listOf(ev("a", "Point"), ev("b", "Visas", h = "11:00", f = "12:00"), ev("c", "Bilan", h = "14:00", f = "15:00")))
        passer()
        assertEquals(mapOf("Point" to ms(demain, "09:00"), "Visas" to ms(demain, "11:00"), "Bilan" to ms(demain, "14:00")), visibles(app))
        assertEquals(0, ops.size)
        passer(); assertEquals("rien à signaler sans changement", 0, ops.size)

        // Comme dans Samsung Calendar : déplacer, supprimer, créer, cocher.
        changer(idDe("Point"), Events.DTSTART to ms(demain.plusDays(2), "16:00"), Events.DTEND to ms(demain.plusDays(2), "17:00"))
        assertEquals(1, cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, idDe("Visas")), null, null))
        changer(idDe("Bilan"), Events.TITLE to "✅ Bilan")
        evenement(app, "Nouvelle tâche", demain.plusDays(3))
        assertTrue(passer().contains("4 changement(s)"))
        val o = ops.associateBy { it.getString("type") + " " + it.getString("k").substringBefore('-') }
        assertEquals(setOf("modifier a", "supprimer b", "modifier c", "creer tel"), o.keys)
        assertEquals("${demain.plusDays(2)} 16:00 17:00", o["modifier a"]!!.getJSONObject("c").run { "${getString("d")} ${getString("h")} ${getString("f")}" })
        assertEquals(1, o["modifier c"]!!.getJSONObject("c").getInt("s"))
        passer(); assertEquals("gardés jusqu'à l'accusé, sans doublon", 4, ops.size)
        assertTrue("l'ancienne version ne revient pas", "Visas" !in visibles(app))

        val cle = o["creer tel"]!!.getString("k")
        agenceManager(listOf(ev("a", "Point", demain.plusDays(2), "16:00", "17:00"), ev("c", "Bilan", h = "14:00", f = "15:00").put("s", 1), ev(cle, "Nouvelle tâche", demain.plusDays(3))))
        val id = idDe("Nouvelle tâche")
        passer()
        assertEquals(0, ops.size); assertEquals(id, idDe("Nouvelle tâche"))
        assertEquals(setOf("Point", "✅ Bilan", "Nouvelle tâche"), visibles(app).keys)

        // Changement venu d'AgenceManager.
        agenceManager(listOf(ev("a", "Point bis", h = "08:00", f = "08:30")))
        passer()
        assertEquals(mapOf("Point bis" to ms(demain, "08:00")), visibles(app)); assertEquals(0, ops.size)
    }

    @Test fun serieCreeeSurLeTelephone() {
        passer()
        evenement(app, "Hebdo", rrule = "FREQ=WEEKLY")
        evenement(app, "Tous les jours", rrule = "FREQ=DAILY;COUNT=3")
        assertTrue(passer().contains("1 tâche(s) avec une répétition"))
        assertEquals("hebdo", ops.single().getJSONObject("c").getJSONObject("r").getString("freq"))
        val k = ops.single().getString("k")
        agenceManager((0L..2L).map { ev("$k@${demain.plusWeeks(it)}", "Hebdo", demain.plusWeeks(it)) })
        passer()
        assertEquals(3, visibles(app).keys.count { it.startsWith("Hebdo") }); assertEquals(3, visibles(app).keys.count { it.startsWith("Tous") }); assertEquals(0, ops.size)
    }

    @Test fun calendrierEffaceOuFuseauChange_aucuneSuppressionEnvoyee() {
        passer(); agenceManager(listOf(ev("a", "Point"))); passer()
        CalendrierApp(ctx).retirer()
        passer(); assertEquals(0, ops.size); assertEquals(setOf("Point"), visibles(app).keys)
        agenceManager(listOf(ev("a", "Point")), tz = "America/Guadeloupe")
        passer(); passer()
        assertEquals(0, ops.size)
        assertEquals(demain.atTime(9, 0).atZone(ZoneId.of("America/Guadeloupe")).toInstant().toEpochMilli(), visibles(app)["Point"])
    }

    @Test fun ordresSurLesAutresRendezVous() {
        val banque = evenement(pro, "Banque")
        evenement(pro, "Série", h = "11:00", rrule = "FREQ=WEEKLY;COUNT=3", compte = "serie-1")
        evenement(pro, "Locale", h = "17:00", rrule = "FREQ=WEEKLY;COUNT=3")
        val reunion = evenement(pro, "Réunion", h = "15:00")
        for (m in listOf("a@exemple.fr", "b@exemple.fr")) cr.insert(Attendees.CONTENT_URI, ContentValues().apply { put(Attendees.EVENT_ID, reunion); put(Attendees.ATTENDEE_EMAIL, m); put(Attendees.ATTENDEE_RELATIONSHIP, Attendees.RELATIONSHIP_ATTENDEE) })
        passer()
        val rdv = envoye.getJSONArray("rdv").objets()
        assertEquals(mapOf("Banque" to 1, "Série" to 1, "Locale" to 0, "Réunion" to 0), rdv.associate { it.getString("t") to it.getInt("m") })
        assertEquals(8, rdv.size)
        val refs = rdv.filter { it.getString("t") == "Série" }.map { it.getString("r") }
        val locale = rdv.first { it.getString("t") == "Locale" }.getString("r")
        fun cmd(id: String, r: String, type: String, c: JSONObject = JSONObject()) = JSONObject().put("id", id).put("r", r).put("type", type).put("c", c)
        val ordres = listOf(
            cmd("o1", "$banque", "modifier", ev("", "Banque 2", demain.plusDays(1), "10:00", "10:30")),
            cmd("o2", refs[1], "modifier", ev("", "Série", demain.plusDays(8), "12:00", "13:00").also { it.remove("t") }),
            cmd("o3", refs[2], "supprimer"),
            cmd("o4", "$reunion", "supprimer"),
            cmd("o5", "999999", "modifier", JSONObject().put("t", "x")),
            cmd("o8", locale, "supprimer"),
        )
        agenceManager(emptyList(), ordres)
        passer()
        assertEquals(mapOf("o1" to "", "o2" to "", "o3" to "", "o4" to "il a des invités", "o5" to "il n'existe plus sur le téléphone",
            "o8" to "c'est un rendez-vous répété sans compte, à changer dans l'agenda du téléphone"), envoye.getJSONArray("fait").objets().associate { it.getString("id") to it.optString("e") })
        val v = visibles(pro)
        assertEquals(ms(demain.plusDays(1), "10:00"), v["Banque 2"])
        assertEquals(etat(pro), listOf(ms(demain, "11:00"), ms(demain.plusDays(8), "12:00")), v.filterKeys { it.startsWith("Série") }.values.sorted())
        assertTrue("Réunion" in v); assertEquals(3, v.keys.count { it.startsWith("Locale") })

        // L'ordre n'est exécuté qu'une fois, même encore présent au passage suivant.
        changer(banque, Events.TITLE to "Banque 3")
        passer(); assertTrue("Banque 3" in visibles(pro))
        // La date détachée, puis supprimée, ne revient pas à sa place d'origine.
        val detachee = envoye.getJSONArray("rdv").objets().first { it.getString("t") == "Série" && it.getString("h") == "12:00" }.getString("r")
        agenceManager(emptyList(), listOf(cmd("o6", detachee, "supprimer"), cmd("o7", "$banque", "supprimer")))
        passer()
        assertEquals(etat(pro), setOf("Série", "Réunion"), visibles(pro).keys.filterNot { it.startsWith("Locale") }.toSet())
    }

    @Test fun depotPublicOuCalendrierExclu_rienNEstEnvoye() {
        evenement(pro, "Privé")
        public = true
        assertTrue(synchroniser(ctx, github).contains("public")); assertTrue(issues.isEmpty())
        public = false
        Reglages(ctx).exclus = setOf(pro)
        passer(); assertEquals(0, envoye.getJSONArray("rdv").length())
        assertNull(lireCanal(issues[envoye.getInt("canal")]!!.getString("body")))
    }
}
