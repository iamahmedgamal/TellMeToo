# TellMeToo for Android

A native Kotlin app (Jetpack Compose), built on the setup of the earlier `native-android` project (AGP 8.10.1, Kotlin 2.2.21,
SDK 36, min Android 8). It talks to the same server as the site (`app/worker`), with a bearer session instead of a cookie.

- Sign-in: Android's Google account sheet (Credential Manager) gives a Google ID token, Firebase's `signInWithIdp` turns it
  into a Firebase ID token, and `/api/login` or `/api/signup` with `client: "android"` returns the session.
- Screens: start, sign-up (link name, name, birth year, rules), inbox with Filtered, message sheet (publish or private reply,
  delete, block, report), question, settings (pause, notifications, name, page colour, light/dark, hidden words, language,
  download data, sign out, delete account). Story pictures are drawn on the phone and go to Android's share sheet.
- Notifications: a WorkManager check every 15 minutes against `/api/me`. No Firebase Messaging, nothing to pay for.
- Senders don't need the app: they write from the link in a browser.

## Settings (`gradle.properties`)
- `apiHost`: the server's address.
- `googleWebClientId`: the Firebase project's Web OAuth client id (public). Firebase console > Authentication > Sign-in
  method > Google > Web SDK configuration. The app's SHA-1 (debug and Play signing keys) must also be added to the Android app
  in the Firebase project, or Google's sheet refuses the app.

## Build and test
- `gradle :app:assembleDebug` builds a test APK. GitHub Actions builds one on every push (artifact `TellMeToo-android`).
- `gradle :app:testDebugUnitTest -Dtmt.server=http://127.0.0.1:8799 -Dtmt.token=<session> -Dtmt.shots=<dir>` runs the real
  screens on Robolectric against the local server from `npm run dev` in `app/` and saves pictures of them. CI does this too
  (artifact `TellMeToo-android-screens`).
- The package name `com.tellmetoo.app` can't change after the first Play upload.
- Fonts: Lalezar and IBM Plex Sans Arabic, SIL Open Font License (`FONTS-OFL.txt`).
