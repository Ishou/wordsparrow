import com.github.jengelman.gradle.plugins.shadow.tasks.ShadowJar
import com.github.jengelman.gradle.plugins.shadow.transformers.ApacheLicenseResourceTransformer
import com.github.jengelman.gradle.plugins.shadow.transformers.ApacheNoticeResourceTransformer

// plugins{} DSL deps resolve through this root buildscript classpath too; Shadow 9.4.2 pulls log4j-core 2.25.3 on it (verified via `./gradlew buildEnvironment`).
buildscript {
    configurations.configureEach {
        resolutionStrategy.eachDependency {
            if (requested.group == "org.apache.logging.log4j") useVersion("2.25.5")
            if ("${requested.group}:${requested.name}" == "org.codehaus.plexus:plexus-utils") useVersion("4.0.3")
        }
    }
}

plugins {
    kotlin("jvm") version "2.3.21" apply false
    id("com.diffplug.spotless") version "8.6.0"
    // apply false puts Shadow on the root script classpath so the shadowJar block below can name its transformer types.
    id("com.gradleup.shadow") version "9.4.2" apply false
    id("com.github.jk1.dependency-license-report") version "2.9" apply false
}

allprojects {
    repositories {
        // Google's Maven Central mirror first: Central rate-limits CI with 429s
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}

subprojects {
    apply(plugin = "com.diffplug.spotless")
    extensions.configure<com.diffplug.gradle.spotless.SpotlessExtension> {
        kotlin {
            target("src/**/*.kt")
            ktlint("1.5.0")
        }
        kotlinGradle {
            target("*.gradle.kts")
            ktlint("1.5.0")
        }
    }

    // resolution rule because every dep here is a transitive we can't pin at source
    configurations.configureEach {
        resolutionStrategy.eachDependency {
            when ("${requested.group}:${requested.name}") {
                "org.apache.commons:commons-compress" -> {
                    useVersion("1.26.0")
                    because("Testcontainers 1.21.4 still ships 1.24.0")
                }
                "org.apache.commons:commons-lang3" -> {
                    useVersion("3.18.0")
                    because("commons-compress 1.26.0 pulls 3.14.0 — uncontrolled recursion CVE")
                }
                "org.apache.logging.log4j:log4j-core", "org.apache.logging.log4j:log4j-api" -> {
                    useVersion("2.25.5")
                    because("Shadow plugin 9.4.1 still ships 2.25.3")
                }
                "org.codehaus.plexus:plexus-utils" -> {
                    useVersion("4.0.3")
                    because("Shadow plugin 9.4.1 ships 4.0.2 — path traversal in extractFile")
                }
                "org.bouncycastle:bcprov-lts8on" -> {
                    useVersion("2.73.12")
                    because("jnats 2.25.3 ships 2.73.10 — CVE-2026-8763")
                }
                "com.squareup.okio:okio" -> {
                    useVersion("3.4.0")
                    because("moshi 1.13.0 (via lingua 1.2.2 → survey:infrastructure) pulls okio 2.10.0 — GHSA-jq43-q8mx-r7mq")
                }
                "tools.jackson.core:jackson-core", "tools.jackson.core:jackson-databind" -> {
                    useVersion("3.2.3")
                    because("Flyway 12.8.1 pulls 3.1.1 into the workers — high-severity databind CVEs")
                }
                "com.fasterxml.jackson.core:jackson-core", "com.fasterxml.jackson.core:jackson-databind" -> {
                    useVersion("2.18.11")
                    because("the Mollie client in billing pulls 2.18.8 — high-severity databind CVEs")
                }
                "org.apache.httpcomponents.client5:httpclient5" -> {
                    useVersion("5.6.4")
                    because("the Ktor test client pulls 5.5.1 — critical CVE")
                }
                "org.apache.httpcomponents.core5:httpcore5", "org.apache.httpcomponents.core5:httpcore5-h2" -> {
                    useVersion("5.4.3")
                    because("httpclient5 5.6.4 is built against 5.4.3")
                }
            }
        }
    }

    buildscript {
        configurations.configureEach {
            resolutionStrategy.eachDependency {
                when ("${requested.group}:${requested.name}") {
                    "org.apache.logging.log4j:log4j-core", "org.apache.logging.log4j:log4j-api" -> useVersion("2.25.5")
                    "org.codehaus.plexus:plexus-utils" -> useVersion("4.0.3")
                }
            }
        }
    }

    // Shadow clobbers same-path META-INF/LICENSE*/NOTICE* when it merges the ~40 bundled jars; restore them plus an aggregated list so each fat jar keeps its Apache-2.0 §4(d) / MIT / BSD redistribution notices.
    plugins.withId("com.gradleup.shadow") {
        apply(plugin = "com.github.jk1.dependency-license-report")

        val thirdPartyLicenses =
            layout.buildDirectory.file("reports/dependency-license/THIRD-PARTY-LICENSES.txt")

        extensions.configure<com.github.jk1.license.LicenseReportExtension> {
            configurations = arrayOf("runtimeClasspath")
            renderers = arrayOf(com.github.jk1.license.render.TextReportRenderer("THIRD-PARTY-LICENSES.txt"))
        }

        tasks.named<ShadowJar>("shadowJar") {
            dependsOn("generateLicenseReport")
            // Merge (not clobber) the license/notice files the jars do carry.
            transform<ApacheLicenseResourceTransformer>()
            transform<ApacheNoticeResourceTransformer>()
            // Aggregated fallback for MIT/BSD deps whose jars omit a bundled license.
            from(thirdPartyLicenses) {
                into("META-INF")
            }
        }
    }
}
