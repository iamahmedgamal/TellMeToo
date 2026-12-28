# Native private staging Google sign-in recovery — 2026-12-28

Exact base: fa8aa1a49eccbfa00555f9c8aacb87f6b8e2cc47. Review source only; no production, no new live auth attempt, no user accounts/photos/messages, no changes to staging bindings, billing, package, signing, permissions or release gating.

## What was wrong
- Native staging sign-in entered Credential Manager, exchanged the Google credential through Firebase, then checked the service's GET /v1/me. Generic exceptions across all three phases were rewritten as provider_sign_in_failed. This misled users when they canceled the account chooser, lacked a Google account, lost their network, or Google had succeeded but TellMeToo's service verification was unavailable/malformed.
- Existing documented host runner check-core.sh compiled only LabStore and ContractChecks even though its test now imports ProductNavigation, StageConfig and StageSessionGuard; exact base runner failed with 25 missing-symbol errors. Directly compiling all core Java sources on the base succeeded: 56 checks.
- Existing Kotlin PSI runner did not cover either staging or fixture StageFactory; now explicitly includes both and StageIdentity. PSI parsing is syntax only, not Android type/ABI compilation.

## Fix
- Auth recovery uses typed SDK exception causes (including wrappers around Tasks.await; bounded traversal) and explicit credential/Firebase/server-admission phases. It distinguishes provider cancellation/no eligible account/network, stage unavailable/invalid response/rate limit, and existing identity loss/admission rejection. No raw provider/exception text or untrusted server code is shown for staging login failures.
- Explicit, actionable bilingual Arabic/English messages. If Google completed but backend admission failed, clearly state that no app session was opened. Reauthentication cancellation has its own message, never automatic retry or mutation replay.
- Invalidate/close the guarded service transport and sign out Firebase before returning any sign-in error; coroutine cancellation still propagates. Successful Google authentication cannot admit a user without actual server /v1/me and known role, and unsupported or absent configuration cannot fall back to fixtures.
- Restored host runner to compile all current core classes, and extended Kotlin syntax runner to cover staging sources.

## Actual evidence
- Exact unchanged base direct Java core: 56/56; documented host-script baseline failed (25 missing symbols).
- Updated actual documented host runner: 83/83 core checks (+27), synthetic only. New source boundary regression: 9/9; exact base 3/9 (six missing recovery wiring checks, three existing safety conditions preserved).
- Entry static checks: 15/15. Safety UI source checks: 11/11. Existing UX static checker has one stale string predicate for creator initial tab, same failure on exact base and updated source; unchanged rather than weakening this unrelated check; functional Java navigation checks pass.
- Kotlin compiler 2.3.21 PSI with pinned official Maven Central JARs, publisher SHA-1 verified and SHA-256 recorded locally. Original runner 7 syntax parses and standalone staging/modified debug 2 syntax parses passed; updated runner includes StageIdentity and both StageFactories. This does not establish Android type resolution or APK compilation.
- CRLF-aware git diff check passes (existing DebugWireActivity is CRLF).

## Remaining
Android SDK/Gradle device build and a real staging login require separate verified environment; this checkpoint does not claim APK build, actual device authentication, backend hosting, identity admission, Firebase account creation or consumer-facing readiness. Existing owner-only Google selection proof was canceled and no Firebase user was created; this source change addresses clarity and recovery, not the unresolved external browser input limitation.
