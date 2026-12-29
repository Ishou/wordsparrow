// grid/api — Ktor JVM HTTP server (ADR-0006). Outermost layer of the grid
// bounded context per ADR-0001 §1; the v1 health-only skeleton has no
// inter-module deps. The first product endpoint pulls in grid/application/.
//
// shadowJar lands at: build/libs/grid-api-<version>-all.jar
// Workstream 2's Dockerfile and deploy workflow rely on this exact name.

plugins {
    kotlin("jvm")
    kotlin("plugin.serialization") version "2.3.21"
    application
    id("com.gradleup.shadow") version "9.4.2"
}

// Bump on each release. Workstream 2 reads this for artifact name.
version = "0.1.0"

kotlin {
    jvmToolchain(21)
}

val ktorVersion = "3.5.0"
val kotlinxSerializationVersion = "1.11.0"
val logbackVersion = "1.5.34"
val logstashEncoderVersion = "9.0"
val javaUuidGeneratorVersion = "5.2.0"
val junitVersion = "5.14.4"
val assertkVersion = "0.28.1"
val konsistVersion = "0.17.3"
val postgresqlJdbcVersion = "42.7.12"
val hikariVersion = "7.1.0"
// Flyway 12 retry — bumped 2026-05-10 after the 11.10.4 → 12.6.0 release
// span (~9 months). The original 12.x revert (see git history for the prior
// shape of this comment) was caused by `Flyway.<init>()` autoloading
// `classpath:db/callback` and crashing the shadowJar on startup with
// `FlywayException: Unknown prefix for location`. Our runtime call site
// uses `Flyway.configure().dataSource().locations().load().migrate()`
// (BlissDatabase.runMigrations); `load()` constructs Flyway internally,
// so any constructor-time autoload still applies. CI testcontainers
// exercises this path; post-deploy `/v1/health` plus previous-container
// log watch is the prod gate. If the same crash recurs, revert and
// restore the original comment block from git history.
val flywayVersion = "12.8.1"
val testcontainersVersion = "1.21.4"
val kotestPropertyVersion = "6.1.11"
val commonsCsvVersion = "1.14.1"

application {
    mainClass.set("com.bliss.grid.api.MainKt")
    // Ktor auto-reload: watches classpath dirs for class changes and reloads
    // modules without restart. Only affects `./gradlew :grid:api:run` — the
    // production Docker image runs `java -jar` directly (no application plugin).
    applicationDefaultJvmArgs = listOf("-Dio.ktor.development=true")
}

dependencies {
    // Pin transitive Netty 4.2.x to 4.2.15.Final (current Ktor pin is .12).
    // Fixes a cluster of HTTP-request-smuggling, decompression-bomb, and
    // resource-exhaustion CVEs in netty-codec-http / -http2 / -compression
    // and an epoll DoS in -transport-native-epoll, plus an fd-descriptor
    // leak in -transport-native-kqueue (GHSA-w573-9ffj-6ff9). GHSA refs: v8h7-rr48-vmmv,
    // m4cv-j2px-7723, xxqh-mfjm-7mv9, 38f8-5428-x5cv, 57rv-r2g8-2cj3,
    // f6hv-jmp6-3vwv, rwm7-x88c-3g2p, mj4r-2hfc-f8p6.
    //
    // Pin transitive Jackson to versions that fix DoS CVEs in number-length
    // and document-length parsing limits.
    //   com.fasterxml.jackson.core (Jackson 2.x line, used by Logstash
    //     encoder): 2.21.1 — GHSA-72hv-8253-57qq.
    //   tools.jackson.core (Jackson 3.x line, pulled in transitively): 3.1.1
    //     — GHSA-72hv-8253-57qq, GHSA-6v53-7c9g-w56r, GHSA-2m67-wjpj-xhg9.
    constraints {
        implementation("io.netty:netty-codec-http:4.2.17.Final")
        implementation("io.netty:netty-codec-http2:4.2.16.Final")
        implementation("io.netty:netty-codec-compression:4.2.16.Final")
        implementation("io.netty:netty-transport-native-epoll:4.2.15.Final")
        implementation("io.netty:netty-transport-native-kqueue:4.2.15.Final")
        implementation("com.fasterxml.jackson.core:jackson-core:2.22.0")
        implementation("tools.jackson.core:jackson-core:3.2.3")
    }

    // Grid bounded-context inner layers (ADR-0001 §1, MANIFESTO Architecture).
    // The api layer composes domain generation with infrastructure adapters
    // and maps domain types to wire DTOs (ADR-0003 §4).
    implementation(project(":grid:domain"))
    implementation(project(":grid:application"))
    implementation(project(":grid:infrastructure"))

    // Ktor server core + Netty engine (ADR-0006 §1).
    implementation("io.ktor:ktor-server-core:$ktorVersion")
    implementation("io.ktor:ktor-server-netty:$ktorVersion")

    // ContentNegotiation + kotlinx-serialization JSON (ADR-0006 §2).
    implementation("io.ktor:ktor-server-content-negotiation:$ktorVersion")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktorVersion")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:$kotlinxSerializationVersion")

    // Status pages (RFC 7807) + call logging + correlation IDs — ADR-0003 §6, MANIFESTO Observability.
    implementation("io.ktor:ktor-server-status-pages:$ktorVersion")
    implementation("io.ktor:ktor-server-call-logging:$ktorVersion")
    implementation("io.ktor:ktor-server-call-id:$ktorVersion")

    // CORS — browsers block wordsparrow.io → api.wordsparrow.io without it.
    // Previews are frontend-only via MSW (ADR-0007 §5), so the allowlist is
    // narrow: prod apex + www + local Vite dev.
    implementation("io.ktor:ktor-server-cors:$ktorVersion")

    // Default-headers — applies fixed security headers (HSTS, X-Content-Type-Options,
    // Referrer-Policy, X-Frame-Options) to every response.
    implementation("io.ktor:ktor-server-default-headers:$ktorVersion")

    // Ktor client — used by Module.kt to wire MatomoAnalyticsAdapter (ADR-0025).
    // The client posts events to the self-hosted Matomo Tracking API.
    implementation("io.ktor:ktor-client-core:$ktorVersion")
    implementation("io.ktor:ktor-client-cio:$ktorVersion")

    // UUID v7 generation (ADR-0003 §6 — wire convention: UUID v7 ids).
    implementation("com.fasterxml.uuid:java-uuid-generator:$javaUuidGeneratorVersion")

    // Structured JSON logging stack (ADR-0007 §7).
    implementation("ch.qos.logback:logback-classic:$logbackVersion")
    implementation("net.logstash.logback:logstash-logback-encoder:$logstashEncoderVersion")

    // Postgres JDBC + connection pool + Flyway (ADR-0013 §6).
    // The API runs Flyway on startup against the CNPG cluster (ADR-0009),
    // sharing the schema with the worker module (ADR-0013 §7).
    implementation("org.postgresql:postgresql:$postgresqlJdbcVersion")
    implementation("com.zaxxer:HikariCP:$hikariVersion")
    implementation("org.flywaydb:flyway-core:$flywayVersion")
    implementation("org.flywaydb:flyway-database-postgresql:$flywayVersion")

    // Apache Commons CSV — RFC 4180 reader for words-<lang>.csv (ADR-0013 §8).
    // Mirrors the worker's `export-words` writer dependency to keep the format
    // contract enforced by the same library on both sides.
    implementation("org.apache.commons:commons-csv:$commonsCsvVersion")

    // NATS JetStream client — cross-context event subscribers (ADR-0049).
    implementation("io.nats:jnats:2.25.3")

    testImplementation(platform("org.junit:junit-bom:$junitVersion"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    testImplementation("com.willowtreeapps.assertk:assertk-jvm:$assertkVersion")
    testImplementation("io.ktor:ktor-server-test-host:$ktorVersion")
    testImplementation("io.ktor:ktor-client-content-negotiation:$ktorVersion")
    testImplementation("com.lemonappdev:konsist:$konsistVersion")

    // Testcontainers — real Postgres for migration/contract tests (ADR-0013 §6).
    testImplementation("org.testcontainers:testcontainers:$testcontainersVersion")
    testImplementation("org.testcontainers:junit-jupiter:$testcontainersVersion")
    testImplementation("org.testcontainers:postgresql:$testcontainersVersion")

    // Property-based tests for parsers and serialization (CLAUDE.md).
    testImplementation("io.kotest:kotest-property-jvm:$kotestPropertyVersion")
}

tasks.test {
    // Default lane: skip `@Tag("stress")` and `@Tag("bench")` tests. Those
    // exercise the full generation pipeline end-to-end (mock corpus, ADR-0097)
    // and dominate CI wall time (the stress test alone takes >20 min). Run
    // them on demand via the dedicated `stressTest` / `benchTest` tasks below.
    useJUnitPlatform {
        excludeTags("stress", "bench")
    }
    environment("WORD_VALIDATE_SERVICE_TOKEN", "test-service-token")
    inputs.file("openapi.yaml")
}

// Corpus no longer on the classpath (ADR-0097); point test JVMs at the committed mock.
val mockCorpusDir =
    layout.buildDirectory
        .dir("resources/test/mock-corpus")
        .get()
        .asFile.absolutePath

tasks.processTestResources {
    filteringCharset = "UTF-8"
    inputs.property("mockPlaceholders", "numbered per row")
    // A grid never shows one clue twice, so each mock row needs its own placeholder text.
    filesMatching("mock-corpus/**/*.csv") {
        val file = name.removeSuffix(".csv")
        var row = 0
        filter { line -> line.replace(Regex("Définition|Thème")) { "${it.value} $file ${row++}" } }
    }
}

tasks.withType<Test>().configureEach {
    // Unconditional: only `benchTest` below may override CORPUS_DIR from the caller's shell.
    environment("CORPUS_DIR", mockCorpusDir)
    // best-of-4 (prod is 16): strict POS fill occasionally misses a single-shot on the mock corpus's largest grids; 4 tries keep route tests reliable without the 16x cost.
    environment("PUZZLE_BEST_OF_N", "4")
}

val stressTest by tasks.registering(Test::class) {
    description = "Runs @Tag(\"stress\") tests against the committed mock corpus (ADR-0097; not production-scale)."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform {
        includeTags("stress")
    }
    shouldRunAfter(tasks.test)
}

val benchTest by tasks.registering(Test::class) {
    description =
        "Runs @Tag(\"bench\") tests against whatever corpus CORPUS_DIR names, falling back to the committed mock (ADR-0097; not production-scale)."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform {
        includeTags("bench")
    }
    environment("CORPUS_DIR", providers.environmentVariable("CORPUS_DIR").getOrElse(mockCorpusDir))
    environment("BENCH_LABEL", providers.environmentVariable("BENCH_LABEL").getOrElse("corpus"))
    environment("BENCH_N", providers.environmentVariable("BENCH_N").getOrElse(""))
    shouldRunAfter(tasks.test)
}

tasks.shadowJar {
    archiveBaseName.set("grid-api")
    archiveClassifier.set("all")
    // Shadow 9.x defaults `duplicatesStrategy` to EXCLUDE on the shadow jar
    // task. EXCLUDE drops same-path duplicates BEFORE they reach the
    // transformer chain, so `mergeServiceFiles()` only ever sees one of
    // each `META-INF/services/<name>` file across the input jars and the
    // others are silently lost. Documented in shadow's source (see
    // ShadowJar.kt's duplicatesStrategy KDoc) and on
    // https://gradleup.com/shadow/configuration/merging/#handling-duplicates-strategy
    //
    // The concrete prod blast radius for grid-api: flyway-core ships 28
    // entries in `META-INF/services/org.flywaydb.core.extensibility.Plugin`
    // (including `CoreResourceTypeProvider`, the SPI registration that
    // tells Flyway `.sql` is a migration extension), flyway-database-
    // postgresql ships its own 3-entry copy at the same path, and EXCLUDE
    // kept only postgresql's. Flyway then booted, connected fine, scanned
    // db/migration/, and rejected every .sql because no resource-type
    // provider claimed the extension — silent zero-migration boot.
    duplicatesStrategy = org.gradle.api.file.DuplicatesStrategy.INCLUDE
    mergeServiceFiles()
}
