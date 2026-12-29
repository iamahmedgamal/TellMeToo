#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tools="$(realpath "${1:?verified Kotlin toolchain path required}")"
out="$(mktemp -d)"
trap 'rm -rf -- "$out"' EXIT
jars="$(find "$tools" -maxdepth 1 -name '*.jar' -type f -print | paste -sd: -)"
java -cp "$jars" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 -classpath "$jars" -d "$out" scripts/ParseKotlin.kt
java -cp "$out:$jars" ParseKotlinKt app/src/main/java/lab/qnasocial/nativeapp/MainActivity.kt app/src/main/java/lab/qnasocial/nativeapp/BrandTheme.kt app/src/main/java/lab/qnasocial/nativeapp/ConversationDesign.kt app/src/debug/java/lab/qnasocial/nativeapp/DebugWireActivity.kt app/src/debug/java/lab/qnasocial/nativeapp/StageIdentity.kt app/src/stagingAuth/java/lab/qnasocial/nativeapp/StageFactory.kt app/src/fixtureAuth/java/lab/qnasocial/nativeapp/StageFactory.kt app/src/debug/java/lab/qnasocial/nativeapp/RecipientSafetyScreen.kt adapter/src/main/kotlin/lab/qnasocial/wire/WireApi.kt adapter/src/test/kotlin/lab/qnasocial/wire/LoopbackChecks.kt
