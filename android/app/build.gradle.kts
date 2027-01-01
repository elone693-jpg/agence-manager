import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application") version "8.7.3"
    id("org.jetbrains.kotlin.android") version "2.0.21"
}

// Numéro de construction GitHub Actions : chaque APK publié remplace le précédent (mise à jour sans désinstaller).
val numero = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
val cleSignature: String? = System.getenv("AGENDA_KEYSTORE")

android {
    namespace = "fr.agencemanager.agenda"
    compileSdk = 35
    defaultConfig {
        applicationId = "fr.agencemanager.agenda"
        minSdk = 26 // Android 8 : java.time disponible
        targetSdk = 35
        versionCode = numero
        versionName = "2.0.$numero"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        if (cleSignature != null) create("publication") {
            storeFile = file(cleSignature)
            storePassword = System.getenv("AGENDA_KEYSTORE_PASSWORD")
            keyAlias = "agenda"
            keyPassword = System.getenv("AGENDA_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("publication") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation(project(":format"))
    // Tests sur un Android simulé seulement : rien de tout cela n'est dans l'app installée.
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:rules:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
