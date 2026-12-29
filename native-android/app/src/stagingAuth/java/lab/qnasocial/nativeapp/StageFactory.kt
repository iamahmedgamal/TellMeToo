package lab.qnasocial.nativeapp

import android.app.Activity
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import lab.qnasocial.core.StageConfig
import lab.qnasocial.core.StageAuthRecovery
import lab.qnasocial.core.StageSessionGuard
import lab.qnasocial.wire.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType.Companion.toMediaType
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.io.IOException

internal fun createStageIdentity(activity:Activity):StageIdentity?{
    val cfg=StageConfig.parse(BuildConfig.QNA_STAGE_AUTH,BuildConfig.QNA_STAGE_PROJECT,BuildConfig.QNA_STAGE_API_KEY,
        BuildConfig.QNA_STAGE_APP_ID,BuildConfig.QNA_STAGE_WEB_CLIENT,BuildConfig.QNA_STAGE_API_ORIGIN)?:return null
    return try{
        // Named app, programmatic public SDK config from the approved stage.
        // No default Firebase project or automatic FirebaseInitProvider.
        val name="tellmetoo-private-stage"
        val firebase=FirebaseApp.getApps(activity).firstOrNull{it.name==name}
            ?:FirebaseApp.initializeApp(activity,FirebaseOptions.Builder().setProjectId(cfg.projectId)
                .setApiKey(cfg.apiKey).setApplicationId(cfg.appId).build(),name)
        if(firebase.options.projectId!=cfg.projectId||firebase.options.applicationId!=cfg.appId)return null
        val auth=FirebaseAuth.getInstance(firebase)
        // Never restore a persisted provider session as an admitted service account.
        auth.signOut()
        FirebaseStageIdentity(activity,cfg,auth)
    }catch(_:Exception){null}
}

private class FirebaseStageIdentity(private val activity:Activity,private val cfg:StageConfig,private val auth:FirebaseAuth):StageIdentity{
    private val credentials=CredentialManager.create(activity)
    private var guard:StageSessionGuard?=null
    private var transport:StageHttpsTransport?=null
    @Volatile private var disposed=false
    private fun invalidate(){
        guard?.close();transport?.close();guard=null;transport=null
    }
    private suspend fun googleCredential():com.google.firebase.auth.AuthCredential{
        if(disposed)throw ApiError(401,"no_session")
        val option=GetSignInWithGoogleOption.Builder(cfg.webClientId).build()
        val request=GetCredentialRequest.Builder().addCredentialOption(option).build()
        // System provider UI only after the operator taps; no username/password fields.
        val credential=credentials.getCredential(context=activity,request=request).credential
        if(credential !is CustomCredential||credential.type!=GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
            throw ApiError(401,"provider_sign_in_failed")
        val token=GoogleIdTokenCredential.createFrom(credential.data).idToken
        return GoogleAuthProvider.getCredential(token,null)
    }
    // SDK errors may be wrapped by Tasks.await; classify typed causes without reading
    // or reporting their raw messages (which can include account/provider information).
    private fun failureSignal(e:Exception):StageAuthRecovery.Signal{
        val causes=generateSequence<Throwable>(e){it.cause?.takeIf{cause->cause!==it}}.take(12).toList()
        return when {
            causes.any{it is GetCredentialCancellationException}->StageAuthRecovery.Signal.PROVIDER_CANCELLED
            causes.any{it is NoCredentialException}->StageAuthRecovery.Signal.NO_CREDENTIAL
            causes.any{it is TimeoutException}->StageAuthRecovery.Signal.TIMEOUT
            causes.any{it is IOException||it is FirebaseNetworkException}->StageAuthRecovery.Signal.NETWORK
            e is ApiError->StageAuthRecovery.Signal.API
            e is ProtocolError->StageAuthRecovery.Signal.PROTOCOL
            else->StageAuthRecovery.Signal.OTHER
        }
    }
    override suspend fun signIn():StageAdmission{
        invalidate();auth.signOut()
        var phase=StageAuthRecovery.Phase.CREDENTIAL
        try{
            val credential=googleCredential()
            phase=StageAuthRecovery.Phase.FIREBASE
            val user=withContext(Dispatchers.IO){Tasks.await(auth.signInWithCredential(credential),20,TimeUnit.SECONDS).user}
                ?:throw ApiError(401,"provider_sign_in_failed")
            if(disposed||auth.currentUser?.uid!=user.uid)throw ApiError(401,"no_session")
            val bound=StageSessionGuard(user.uid)
            val https=StageHttpsTransport(cfg,bound){auth.currentUser?.uid}
            guard=bound;transport=https
            val api=WireApi(https){
                if(!bound.accepts(auth.currentUser?.uid))throw ApiError(401,"no_session")
                val token=Tasks.await(user.getIdToken(false),10,TimeUnit.SECONDS).token
                if(!bound.accepts(auth.currentUser?.uid)||token.isNullOrBlank())throw ApiError(401,"no_session")
                token
            }
            phase=StageAuthRecovery.Phase.ADMISSION
            val me=withContext(Dispatchers.IO){api.me()}
            if(!bound.accepts(auth.currentUser?.uid)||me.role !in listOf("user","creator","admin"))throw ApiError(401,"no_session")
            return StageAdmission(api,me)
        }catch(e:CancellationException){invalidate();auth.signOut();throw e}
         catch(e:Exception){
            invalidate();auth.signOut()
            val result=StageAuthRecovery.classify(phase,failureSignal(e),(e as? ApiError)?.status?:0,(e as? ApiError)?.code)
            throw ApiError(result.status(),result.code())
         }
    }
    override suspend fun reauthenticate(){
        val current=auth.currentUser?:throw ApiError(401,"no_session")
        val session=guard?:throw ApiError(401,"no_session")
        if(!session.accepts(current.uid))throw ApiError(401,"no_session")
        try{
            val credential=googleCredential()
            withContext(Dispatchers.IO){
                Tasks.await(current.reauthenticate(credential),20,TimeUnit.SECONDS)
                if(!session.accepts(auth.currentUser?.uid))throw ApiError(401,"no_session")
                Tasks.await(current.getIdToken(true),10,TimeUnit.SECONDS)
            }
        }catch(e:CancellationException){throw e}
         catch(e:Exception){throw ApiError(401,if(failureSignal(e)==StageAuthRecovery.Signal.PROVIDER_CANCELLED)"reauthentication_cancelled" else "reauthentication_failed")}
    }
    override suspend fun signOut(){
        invalidate();auth.signOut()
        try{credentials.clearCredentialState(ClearCredentialStateRequest())}
        catch(e:CancellationException){throw e}
        catch(_:Exception){throw ApiError(400,"provider_clear_failed")}
    }
    override fun observeIdentityLoss(onLost:()->Unit):()->Unit{
        val listener=FirebaseAuth.AuthStateListener{
            val session=guard
            if(session!=null&&!session.accepts(auth.currentUser?.uid)){invalidate();onLost()}
        }
        auth.addAuthStateListener(listener)
        return {auth.removeAuthStateListener(listener)}
    }
    override fun close(){disposed=true;invalidate();auth.signOut()}
}

private class StageHttpsTransport(private val cfg:StageConfig,private val guard:StageSessionGuard,private val uid:()->String?):Transport {
    private val base=cfg.apiOrigin.toHttpUrl()
    private val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .connectTimeout(8,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS).callTimeout(20,TimeUnit.SECONDS).build()
    fun close(){client.dispatcher.cancelAll()}
    override fun exchange(method:String,path:String,body:String?,bearer:String?,idempotencyKey:String?,adultGuestProof:String?):Response{
        if(!guard.accepts(uid())||bearer.isNullOrBlank())throw ApiError(401,"no_session")
        require(method in listOf("GET","POST","PATCH")&&path.startsWith("/v1/")&&!path.contains('\r')&&!path.contains('\n')&&adultGuestProof==null)
        val url=(cfg.apiOrigin+path).toHttpUrl()
        require(url.scheme=="https"&&url.host==base.host&&url.port==443&&url.encodedPath.startsWith("/v1/")
            &&!url.encodedPath.startsWith("/v1/guest/")&&!url.encodedPath.startsWith("/v1/receipts/"))
        val req=Request.Builder().url(url).header("Accept","application/json").header("Authorization","Bearer $bearer")
        idempotencyKey?.let{req.header("Idempotency-Key",it)}
        val payload=body?.toRequestBody("application/json; charset=utf-8".toMediaType())
        client.newCall(req.method(method,payload).build()).execute().use{r->
            if(!guard.accepts(uid()))throw ApiError(401,"no_session")
            val b=r.body?:throw ProtocolError()
            if(b.contentLength()>1_000_000||r.header("Cache-Control")!="no-store")throw ProtocolError()
            val src=b.source();src.request(1_000_001L)
            if(src.buffer.size>1_000_000L||!guard.accepts(uid()))throw ProtocolError()
            return Response(r.code,src.readUtf8())
        }
    }
}
