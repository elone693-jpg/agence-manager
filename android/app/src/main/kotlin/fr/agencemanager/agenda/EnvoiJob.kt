package fr.agencemanager.agenda

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context

private const val ID_TACHE = 1

/** Envoi automatique, réveillé par Android (l'économiseur de batterie peut le retarder). */
class EnvoiJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            val etat = envoyer(applicationContext)
            jobFinished(params, etat.startsWith("Échec : pas de réseau"))
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true
}

fun programmer(ctx: Context, heures: Int) {
    val js = ctx.getSystemService(JobScheduler::class.java)
    if (heures <= 0) { js.cancel(ID_TACHE); return }
    val periode = heures * 3_600_000L
    js.schedule(
        JobInfo.Builder(ID_TACHE, ComponentName(ctx, EnvoiJob::class.java))
            .setPeriodic(periode, minOf(periode / 4, 30 * 60_000L))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true)
            .build(),
    )
}
