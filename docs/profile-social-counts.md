# Profile social counts (isolated source review)

Authenticated, active, adult-verified accounts that accepted terms can call:
- `GET /v1/me/social-counts`
- `GET /v1/profiles/{username}/social-counts`

Response exactly `{"followers":0,"following":0}` (nonnegative integer counts, **actual data**, not placeholders). There is no guest/anonymous endpoint, list, UID or relationship identity. A blocked or inaccessible profile yields the normal 404. Graph edges count only eligible user accounts with existing profiles, not suspended/inactive/minor/staff synthetic accounts. Target-relative counts do not change based on the requester's separate unrelated blocks. Block/unfollow/account deletion preserve existing removal semantics. No effects on anonymous or private question data.

The outgoing primary key covers outgoing lookups; local D1 migration 0009 adds the target-side index for followers. No remote application or deployment done. Creator's existing count now uses the same eligibility filter.

The signed-in Web profile/detail loads counts separately, and shows them only if a strict aggregate response is received; missing/invalid response is not zero. Navigation invalidates stale in-flight profile/count results. The local Web/native lab derives counts from existing synthetic edges, never invented incoming users. Native wire adapter parses the same narrow aggregate response; debug own-profile UI loads counts on the authorized loopback session only. No real provider, accounts or messaging changes. Actual native Compose compile and locked Worker runtime retest remain separate validation gates; see tests for local coverage.
