package fr.agencemanager.agenda

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.provider.CalendarContract

private const val PERIODIQUE = 1
private const val AU_CHANGEMENT = 2

/** Synchro automatique : à intervalle régulier, et quelques secondes après un changement dans l'agenda du téléphone. */
class SynchroJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            val etat = synchroniser(applicationContext)
            // À reprogrammer à chaque fois : Android ne surveille l'agenda que pour un seul déclenchement.
            if (Reglages(applicationContext).minutes > 0) sansArret(applicationContext) { surveiller(applicationContext) }
            jobFinished(params, params.jobId == PERIODIQUE && etat.startsWith("Échec : pas de réseau"))
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true
}

/** Si Android refuse la synchro automatique, l'app le dit et la synchro à la demande continue de marcher. */
private fun sansArret(ctx: Context, action: () -> Unit) {
    Reglages(ctx).refusAuto = try { action(); "" } catch (e: RuntimeException) { e.message ?: e.javaClass.simpleName }
}

private fun tache(ctx: Context, id: Int) = JobInfo.Builder(id, ComponentName(ctx, SynchroJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)

private fun surveiller(ctx: Context) {
    ctx.getSystemService(JobScheduler::class.java).schedule(
        tache(ctx, AU_CHANGEMENT)
            .addTriggerContentUri(JobInfo.TriggerContentUri(CalendarContract.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS))
            .setTriggerContentUpdateDelay(3_000).setTriggerContentMaxDelay(30_000)
            .build(),
    )
}

/** minutes : 15 au moins (limite d'Android), 0 = seulement à la demande. */
fun programmer(ctx: Context, minutes: Int) = sansArret(ctx) {
    val js = ctx.getSystemService(JobScheduler::class.java)
    if (minutes <= 0) { js.cancel(PERIODIQUE); js.cancel(AU_CHANGEMENT); return@sansArret }
    js.schedule(tache(ctx, PERIODIQUE).setPeriodic(minutes * 60_000L).setPersisted(true).build())
    surveiller(ctx)
}
