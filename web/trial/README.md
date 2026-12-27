# TellMeToo trial link (not a launch)

Public trial proof so Ahmed can open the real app UI shell:
**https://tellmetoo-trial.ahmedgamalhq.workers.dev**

- Serves the built `web/` app (gate / guest / feed / inbox / discover /
  profile / creator / admin screens) over the in-memory synthetic lab.
- Clearly labelled «نسخة تجريبية · بيانات خيالية» / "Trial version ·
  fictional data" on every screen. Demo people are named «· تجربة».
- No real sign-up, no server, no real user data, nothing is stored:
  `/v1/*` returns an honest `trial_no_api` 404, and trial guest messages
  never leave the browser tab. Private confessions stay private; the
  18+ pilot gate copy stays, and trial verification says plainly that
  real age assurance is not built yet.
- Free Cloudflare Worker + KV on Ahmed's existing account. The separate
  deny-all `qna-social-staging` worker is untouched.

## Redeploy

```sh
cd web && npm ci && npm run build && npm test
node trial/prepare-assets.mjs <kv-namespace-id> /tmp/tmt-trial-payloads
for f in /tmp/tmt-trial-payloads/payload-*.json; do
  /opt/hatch/bin/cloudflare execute --arguments-json "$(cat "$f")"
done
# then re-upload trial/worker.mjs as script `tellmetoo-trial`
# with KV binding ASSETS -> the same namespace, workers.dev enabled.
```

Trial mode in the app is explicit (`web/src/trial.mjs`): only this host,
or loopback with `?trial=1` for local screenshot review. It must never be
wired to real auth/data; staging/Firebase/age assurance/moderation/APK
remain open launch gates.
