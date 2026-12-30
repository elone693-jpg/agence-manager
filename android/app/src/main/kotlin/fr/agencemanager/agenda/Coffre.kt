package fr.agencemanager.agenda

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Chiffrement de la clé GitHub (AES-256-GCM) par une clé du Keystore Android, qui ne sort jamais du téléphone. */
object Coffre {
    private const val MAGASIN = "AndroidKeyStore"
    private const val ALIAS = "cle-github"
    private const val MODE = "AES/GCM/NoPadding"
    private const val TAILLE_IV = 12

    @Synchronized
    private fun cle(): SecretKey {
        val magasin = KeyStore.getInstance(MAGASIN).apply { load(null) }
        (magasin.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, MAGASIN).apply {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
        }.generateKey()
    }

    fun chiffrer(texte: String): String {
        val c = Cipher.getInstance(MODE).apply { init(Cipher.ENCRYPT_MODE, cle()) }
        return Base64.encodeToString(c.iv + c.doFinal(texte.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    }

    /** null si illisible (Keystore réinitialisé) : la clé GitHub est alors à ressaisir. */
    fun dechiffrer(code: String): String? = try {
        val b = Base64.decode(code, Base64.NO_WRAP)
        val c = Cipher.getInstance(MODE).apply { init(Cipher.DECRYPT_MODE, cle(), GCMParameterSpec(128, b, 0, TAILLE_IV)) }
        String(c.doFinal(b, TAILLE_IV, b.size - TAILLE_IV), Charsets.UTF_8)
    } catch (e: Exception) {
        null
    }
}
