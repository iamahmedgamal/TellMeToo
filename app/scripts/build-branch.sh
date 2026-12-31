#!/bin/sh
# Builds the site and Worker and pushes them to the public branch claude/tellmetoo-build,
# where the test deployer reads them. Prints the commit to deploy.
set -e
cd "$(dirname "$0")/.."
npx vite build >/dev/null
rm -rf .dry-run && npx wrangler deploy --dry-run --outdir .dry-run >/dev/null 2>&1
out=$(mktemp -d); src=$(git rev-parse --short HEAD)
cp .dry-run/index.js "$out/" && cp -r dist "$out/dist"
(cd "$out/dist" && find . -type f | sed 's|^\.||' | sort) > "$out/files.txt"
echo "$src" > "$out/version.txt"
cd "$out" && git init -q && git add -A && git -c user.name=Claude -c user.email=noreply@anthropic.com commit -qm "Build of $src for the test site"
git push -q -f "$(cd - >/dev/null && git remote get-url origin)" HEAD:refs/heads/claude/tellmetoo-build 2>/dev/null
git rev-parse HEAD
