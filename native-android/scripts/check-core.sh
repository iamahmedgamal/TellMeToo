#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
trap 'rm -rf -- "$OUT"' EXIT
src=(core/src/main/java/lab/qnasocial/core/LabStore.java core/src/test/java/lab/qnasocial/core/ContractChecks.java)
if command -v javac > /dev/null; then
  javac --release 17 -d "$OUT" "${src[@]}"
else
  # Some cloud JRE images ship jdk.compiler but not javac or ct.sym.
  java -m jdk.compiler/com.sun.tools.javac.Main -source 17 -target 17 -d "$OUT" "${src[@]}"
fi
java -cp "$OUT" lab.qnasocial.core.ContractChecks
