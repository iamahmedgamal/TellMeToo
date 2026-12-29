package com.tellmetoo.app

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder

class Google(val idToken: String, val name: String)

/**
 * Android's own Google account sheet gives a Google ID token. Firebase turns it into a
 * Firebase ID token, which is what the server checks, the same as on the website.
 */
suspend fun signInWithGoogle(activity: Activity): Google {
    if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) throw Fail("not_ready")
    val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build()
    val result = try {
        CredentialManager.create(activity).getCredential(activity, GetCredentialRequest.Builder().addCredentialOption(option).build())
    } catch (e: GetCredentialCancellationException) { throw Fail("cancelled") }
    catch (e: NoCredentialException) { throw Fail("no_google") }
    catch (e: GetCredentialException) { throw Fail("sign_in") }
    val c = result.credential
    if (c !is CustomCredential || c.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) throw Fail("sign_in")
    val g = GoogleIdTokenCredential.createFrom(c.data)
    return Google(firebaseToken(g.idToken), g.givenName ?: g.displayName?.substringBefore(' ') ?: "")
}

private suspend fun firebaseToken(googleToken: String): String = withContext(Dispatchers.IO) {
    val key = Api.call("GET", "/config").getJSONObject("firebase").optString("apiKey")
    if (key.isBlank()) throw Fail("not_ready")
    val body = JSONObject()
        .put("postBody", "id_token=${URLEncoder.encode(googleToken, "UTF-8")}&providerId=google.com")
        .put("requestUri", Api.base)
        .put("returnSecureToken", true)
        .put("returnIdpCredential", true)
    val req = Request.Builder().url("https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=$key")
        .post(body.toString().toRequestBody("application/json".toMediaType()))
        .header("X-Android-Package", BuildConfig.APPLICATION_ID)
        .build()
    val res = try { OkHttpClient().newCall(req).execute() } catch (e: IOException) { throw Fail("offline") }
    res.use { r ->
        val j = runCatching { JSONObject(r.body?.string().orEmpty()) }.getOrElse { JSONObject() }
        j.optString("idToken").ifBlank { throw Fail("sign_in") }
    }
}
