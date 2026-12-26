// survey/api Ktor edge — mirrors identity/api pinning (ADR-0056, ADR-0006).

plugins {
    kotlin("jvm")
    kotlin("plugin.serialization") version "2.3.21"
    application
    id("com.gradleup.shadow") version "9.4.2"
}

version = "0.1.0"

kotlin {
    jvmToolchain(21)
}

// Versions mirrored from identity/api/build.gradle.kts so the Ktor stack stays uniform.
val ktorVersion = "3.5.0"
val kotlinxSerializationVersion = "1.11.0"
val logbackVersion = "1.5.34"
val logstashEncoderVersion = "9.0"
val junitVersion = "5.14.4"
val assertkVersion = "0.28.1"
val konsistVersion = "0.17.3"

application {
    mainClass.set("com.bliss.survey.api.MainKt")
}

dependencies {
    // Flyway 12.8.1 pulls jackson-bom 3.1.1; force jackson 3.x to 3.2.0 since databind 3.1.1 has the polymorphic-typing/@JsonView/SSRF CVEs fixed in 3.1.4.
    constraints {
        implementation("tools.jackson.core:jackson-core:3.2.3")
        implementation("tools.jackson.core:jackson-databind:3.2.3")
    }

    // Survey bounded-context inner layers (ADR-0001 §1).
    implementation(project(":survey:domain"))
    implementation(project(":survey:application"))
    implementation(project(":survey:infrastructure"))

    // UUID v7 generator for the IdGenerator port wired in Main.kt. Mirrors identity/infrastructure.
    implementation("com.fasterxml.uuid:java-uuid-generator:5.2.0")

    // NATS JetStream client — JetStream consumer per ADR-0049.
    implementation("io.nats:jnats:2.25.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")

    // Ktor server core + CIO engine.
    implementation("io.ktor:ktor-server-core:$ktorVersion")
    implementation("io.ktor:ktor-server-cio:$ktorVersion")

    // Ktor client CIO engine — Main.kt constructs the survey Brevo EmailSender (ADR-0103).
    implementation("io.ktor:ktor-client-core:$ktorVersion")
    implementation("io.ktor:ktor-client-cio:$ktorVersion")

    // ContentNegotiation + kotlinx-serialization JSON.
    implementation("io.ktor:ktor-server-content-negotiation:$ktorVersion")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktorVersion")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:$kotlinxSerializationVersion")

    // Status pages (RFC 7807) + call logging + correlation IDs + CORS + default security headers.
    implementation("io.ktor:ktor-server-status-pages:$ktorVersion")
    implementation("io.ktor:ktor-server-call-logging:$ktorVersion")
    implementation("io.ktor:ktor-server-call-id:$ktorVersion")
    implementation("io.ktor:ktor-server-cors:$ktorVersion")
    implementation("io.ktor:ktor-server-default-headers:$ktorVersion")

    // Structured JSON logging stack (ADR-0007 §7), parity with identity/api.
    implementation("ch.qos.logback:logback-classic:$logbackVersion")
    implementation("net.logstash.logback:logstash-logback-encoder:$logstashEncoderVersion")
    implementation("org.slf4j:slf4j-api:2.0.18")

    testImplementation(platform("org.junit:junit-bom:$junitVersion"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    testImplementation("com.willowtreeapps.assertk:assertk-jvm:$assertkVersion")
    testImplementation("io.ktor:ktor-server-test-host:$ktorVersion")
    testImplementation("io.ktor:ktor-client-content-negotiation:$ktorVersion")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    testImplementation("com.lemonappdev:konsist:$konsistVersion")
}

tasks.test {
    useJUnitPlatform()
}

tasks.shadowJar {
    archiveBaseName.set("survey-api")
    archiveClassifier.set("all")
    // INCLUDE prevents Shadow 9.x from dropping Flyway SPI entries before mergeServiceFiles.
    duplicatesStrategy = org.gradle.api.file.DuplicatesStrategy.INCLUDE
    mergeServiceFiles()
}
