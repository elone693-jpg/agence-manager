package fr.agencemanager.agenda

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView

/** Écran unique : dépôt et clé, calendriers à envoyer, fréquence, envoi immédiat. */
class MainActivity : Activity() {
    private lateinit var r: Reglages
    private lateinit var colonne: LinearLayout
    private lateinit var etat: TextView
    private val coches = mutableMapOf<Long, CheckBox>()
    private val FREQUENCES = listOf(0 to "Pas d'envoi automatique", 1 to "Toutes les heures", 3 to "Toutes les 3 heures", 6 to "Toutes les 6 heures", 12 to "Toutes les 12 heures")
    private val SARCELLE = Color.parseColor("#00808C")

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        r = Reglages(this)
        if (checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.READ_CALENDAR), 1)
        construire()
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, resultats: IntArray) {
        super.onRequestPermissionsResult(code, permissions, resultats)
        construire()
    }

    private fun titre(t: String) = TextView(this).apply {
        text = t; textSize = 18f; setTypeface(typeface, Typeface.BOLD); setTextColor(Color.parseColor("#12343A")); setPadding(0, dp(20), 0, dp(6))
    }
    private fun note(t: String) = TextView(this).apply { text = t; textSize = 14f; setTextColor(Color.parseColor("#4A6268")) }
    private fun bouton(t: String, principal: Boolean, action: () -> Unit) = Button(this).apply {
        text = t; isAllCaps = false; textSize = 16f; minHeight = dp(48)
        if (principal) { setBackgroundColor(SARCELLE); setTextColor(Color.WHITE) }
        setOnClickListener { action() }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
    }

    private fun construire() {
        coches.clear()
        colonne = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(28), dp(20), dp(28)) }
        // Fold ouvert : colonne limitée en largeur et centrée.
        val cadre = LinearLayout(this).apply { gravity = Gravity.CENTER_HORIZONTAL; addView(colonne, LinearLayout.LayoutParams(minOf(resources.displayMetrics.widthPixels, dp(560)), LinearLayout.LayoutParams.WRAP_CONTENT)) }
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.parseColor("#F2F7F8")); addView(cadre) })

        colonne.addView(TextView(this).apply { text = "AM Agenda"; textSize = 26f; setTypeface(typeface, Typeface.BOLD); setTextColor(SARCELLE) })
        colonne.addView(note("Envoie vos rendez-vous des 31 prochains jours à AgenceManager, comme le Raccourci de l'iPhone. Ils apparaissent hachurés dans le Planning à la synchro suivante."))

        colonne.addView(titre("Dépôt de données"))
        val depot = EditText(this).apply { hint = "propriétaire/dépôt"; setText(r.depot); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS; isSingleLine = true }
        colonne.addView(depot)
        val cle = EditText(this).apply {
            hint = if (r.cle.isEmpty()) "Clé GitHub (github_pat_…)" else "Clé enregistrée (laisser vide pour la garder)"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; isSingleLine = true
        }
        colonne.addView(cle)
        colonne.addView(note("Clé « fine-grained » limitée à ce dépôt, droit Issues en lecture et écriture, rien d'autre. N'utilisez pas la clé de synchro d'AgenceManager."))

        colonne.addView(titre("Calendriers envoyés"))
        if (checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
            colonne.addView(note("L'accès au calendrier est nécessaire."))
            colonne.addView(bouton("Autoriser l'accès au calendrier", false) { requestPermissions(arrayOf(Manifest.permission.READ_CALENDAR), 1) })
        } else {
            val liste = calendriers(this)
            if (liste.isEmpty()) colonne.addView(note("Aucun calendrier visible. Dans Outlook : Paramètres, votre compte, « Synchroniser les calendriers »."))
            for (c in liste) {
                val cb = CheckBox(this).apply { text = if (c.compte.isNotBlank()) "${c.nom}  ·  ${c.compte}" else c.nom; isChecked = c.id !in r.exclus; minHeight = dp(44) }
                coches[c.id] = cb
                colonne.addView(cb)
            }
            colonne.addView(note("Le calendrier « $CALENDRIER_APP » (abonnement ICSx⁵ aux tâches de l'app) n'est jamais envoyé."))
        }

        colonne.addView(titre("Envoi automatique"))
        val groupe = RadioGroup(this)
        for ((h, libelle) in FREQUENCES) groupe.addView(RadioButton(this).apply { id = View.generateViewId(); text = libelle; tag = h; isChecked = h == r.frequenceHeures; minHeight = dp(44) })
        colonne.addView(groupe)
        colonne.addView(note("Pour que l'envoi automatique ne soit pas bloqué : Paramètres de l'app, Batterie, « Non restreinte »."))
        colonne.addView(bouton("Réglages de batterie de l'app", false) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        })

        etat = note(r.dernierEtat).apply { setPadding(0, dp(16), 0, 0) }
        val enregistrer = {
            r.depot = depot.text.toString()
            if (cle.text.isNotBlank()) r.cle = cle.text.toString()
            r.exclus = coches.filterValues { !it.isChecked }.keys
            val choisi = groupe.findViewById<RadioButton>(groupe.checkedRadioButtonId)?.tag as? Int ?: r.frequenceHeures
            r.frequenceHeures = choisi
            programmer(this, choisi)
        }
        colonne.addView(titre(""))
        colonne.addView(bouton("Enregistrer", false) { enregistrer(); etat.text = if (r.complet) "Réglages enregistrés." else "Réglages incomplets : dépôt et clé." })
        colonne.addView(bouton("Envoyer maintenant", true) {
            enregistrer()
            etat.text = "Envoi en cours…"
            Thread { val e = envoyer(applicationContext); runOnUiThread { etat.text = e } }.start()
        })
        colonne.addView(etat)
    }
}
