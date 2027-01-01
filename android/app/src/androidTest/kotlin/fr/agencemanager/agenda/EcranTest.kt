package fr.agencemanager.agenda

import android.Manifest
import android.app.Activity
import android.app.job.JobScheduler
import android.content.Context
import android.content.Intent
import android.os.ParcelFileDescriptor
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.TextView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** L'app comme sur le téléphone : vrai écran, vrai coffre, vraie synchro automatique, vrai réseau (dépôt inexistant et fausse clé, donc refus attendu). */
@RunWith(AndroidJUnit4::class)
class EcranTest {
    @get:Rule val droits: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)
    private val instr = InstrumentationRegistry.getInstrumentation()
    private val ctx: Context = instr.targetContext
    private val js = ctx.getSystemService(JobScheduler::class.java)
    private var ecran: Activity? = null

    @Before @After fun nettoyer() {
        ecran?.let { a -> instr.runOnMainSync { a.finish() } }
        js.cancelAll()
        ctx.getSharedPreferences("agenda", Context.MODE_PRIVATE).edit().clear().commit()
    }

    private fun ouvrir(): Activity = instr.startActivitySync(Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)).also { ecran = it }
    private fun vues(v: View): List<View> = listOf(v) + if (v is ViewGroup) (0 until v.childCount).flatMap { vues(v.getChildAt(it)) } else emptyList()
    private fun textes(a: Activity): List<TextView> = vues(a.window.decorView).filterIsInstance<TextView>()
    private fun attendre(quoi: String, condition: () -> Boolean) {
        val fin = System.currentTimeMillis() + 75_000
        while (!condition()) { assertTrue("$quoi ; état : ${Reglages(ctx).dernierEtat}", System.currentTimeMillis() < fin); Thread.sleep(300) }
    }

    @Test fun premierReglagePuisSynchroAutomatique() {
        val a = ouvrir()
        instr.runOnMainSync {
            val champs = textes(a).filterIsInstance<EditText>()
            champs[0].setText("essai/depot-inexistant-am-agenda"); champs[1].setText("github_pat_fausse")
            textes(a).first { it.text.toString() == "Synchroniser maintenant" }.performClick()
        }
        attendre("la synchro se termine par un message") { Reglages(ctx).dernierEtat.startsWith("Échec") }
        assertEquals("github_pat_fausse", Reglages(ctx).cle)
        assertEquals("", Reglages(ctx).refusAuto)
        assertEquals("synchro régulière et au changement", setOf(1, 2), js.allPendingJobs.map { it.id }.toSet())

        // Réouverture avec les réglages enregistrés.
        instr.runOnMainSync { a.finish() }
        Reglages(ctx).dernierEtat = ""
        ouvrir()
        attendre("synchro à l'ouverture") { Reglages(ctx).dernierEtat.startsWith("Échec") }

        // Passage en arrière-plan, lancé par Android.
        Reglages(ctx).dernierEtat = ""
        instr.uiAutomation.executeShellCommand("cmd jobscheduler run -f ${ctx.packageName} 1").let { ParcelFileDescriptor.AutoCloseInputStream(it).use { s -> s.readBytes() } }
        attendre("synchro en arrière-plan") { Reglages(ctx).dernierEtat.startsWith("Échec") }
    }
}
