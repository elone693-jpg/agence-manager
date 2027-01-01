// AM Agenda : relie l'agenda Android à AgenceManager, dans les deux sens.
// « format » : calculs de la synchro et messages (JVM, testée partout) ; « app » : l'application Android, construite
// seulement là où le SDK Android est installé (GitHub Actions).
pluginManagement {
    repositories { maven("https://repo1.maven.org/maven2"); maven("https://maven.google.com"); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { maven("https://repo1.maven.org/maven2"); maven("https://maven.google.com") }
}
rootProject.name = "agenda-android"
include(":format")
if (System.getenv("ANDROID_HOME") != null || System.getenv("ANDROID_SDK_ROOT") != null || file("local.properties").exists()) include(":app")
