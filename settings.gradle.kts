pluginManagement {
    repositories {
        // the plugin portal redirects library downloads to Maven Central, which rate-limits CI with 429s
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        gradlePluginPortal()
    }
}

rootProject.name = "bliss"

include(":grid:domain")
include(":grid:application")
include(":grid:infrastructure")
include(":grid:api")
include(":grid:worker")
include(":game:domain")
include(":game:application")
include(":game:infrastructure")
include(":game:api")
include(":identity:domain")
include(":identity:application")
include(":identity:infrastructure")
include(":identity:api")
include(":survey:domain")
include(":survey:application")
include(":survey:infrastructure")
include(":survey:api")
include(":survey:worker")
include(":billing:domain")
include(":billing:application")
include(":billing:infrastructure")
include(":billing:api")
include(":billing:worker")
