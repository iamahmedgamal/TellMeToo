# TellMeToo native identity — internal checkpoint
Base f5558eb0d2cbaaf00537ace3fd52b40a8fd4619a. Scope: display label, adaptive and fallback launcher vectors, shared in-app mark, light/dark/system color schemes, accessible theme controls. Geometry copied from the coordinated web identity source; no AI illustration, raster asset, additional font or dependency. Name remains visibly marked internal/local lab in both Arabic and English. The native brand name is live text (not a fixed-size outline), so system font scaling and screen readers are retained. Accent: cobalt #2748CF, near-black #12151C, off-white #F7F7F2, grey #E4E8F0; dark text accent #AAB9FF. Explicit filled action has off-white text on cobalt in both modes. Semantic error, neutral private state, and success colors are separate; labels and actual eligibility gates are unchanged. No icon mirroring. System is initial mode; theme selection is retained across Activity recreation using saved UI state only. Debug local screen uses same palette with its own visual selector.

No package ID, signing, version, Google services, workflow, release variant, backend/adapter, authentication, user record, permission or network behavior changes. The existing release gate stays closed.

## Host evidence
- `python scripts/check-brand.py`: 15 calibrated WCAG color pairs, localized labels, valid XML, exact shared motif geometry, theme selection/controls and safe main manifest. Filled action 6.71:1; light/dark body 17.00:1; dark link 8.61:1; outlines 3.52/5.08:1. These are measured token-pair ratios, not screen measurements.
- `python scripts/check-entry.py`: 15 source checks.
- `python scripts/check-ux.py`: 11 source checks (old dark Boolean guard updated to verify explicit system mode; no safety assertion removed).
- `python scripts/check-safety-ui.py`: 11 source checks.
- `bash scripts/check-core.sh`: 40 actual Java domain tests, no behavior edits.
- `bash scripts/check-kotlin-parse.sh <verified Kotlin jar directory>`: syntax-only PSI parse; normalize CRLF in parser input only (original PSI tool treated CRLF as errors). No Android type resolution.
- Runtime HOLD: build exact commit on cached Android tools; verify resource compilation, icon shape/safe area and native screenshots in both Arabic/English, Light/Dark/System, 320dp and enlarged fonts, plus one complete synthetic question/private/safety smoke. No device/Gradle used in this source-only lane. No production release.
