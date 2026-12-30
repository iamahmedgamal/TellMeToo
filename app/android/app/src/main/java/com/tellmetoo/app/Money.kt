package com.tellmetoo.app

import android.app.Activity
import android.content.Context
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.android.billingclient.api.*
import com.google.android.gms.ads.*
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback
import com.google.android.ump.ConsentInformation
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch

/* The two ways the app earns: ads for free accounts and the Plus subscription. Staff open each from the
   dashboard; while closed, the ad library is never started and nothing is offered for sale. */

private fun Context.activity(): Activity? = generateSequence(this) { (it as? android.content.ContextWrapper)?.baseContext }.filterIsInstance<Activity>().firstOrNull()

object Ads {
    /** True once consent has been settled and the ad library is running. */
    var ready by mutableStateOf(false); private set
    private var started = false

    fun wanted(me: Me) = Api.opened("ads") && !me.plus
    private fun unit(key: String) = Api.config?.optString(key).orEmpty()
    // Test builds always show Google's sample ads: tapping our own real ads would get the account banned.
    val banner get() = if (BuildConfig.DEBUG) "ca-app-pub-3940256099942544/9214589741" else unit("adBanner")
    val rewarded get() = if (BuildConfig.DEBUG) "ca-app-pub-3940256099942544/5224354917" else unit("adRewarded")

    /** Where the law asks for it (Europe), people must be able to change their answer later. */
    fun canChangeConsent(context: Context) = UserMessagingPlatform.getConsentInformation(context).privacyOptionsRequirementStatus ==
        ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED
    fun changeConsent(context: Context) { context.activity()?.let { UserMessagingPlatform.showPrivacyOptionsForm(it) {} } }

    /** Asks where the law requires it, then starts the library. Only ever called when an ad is about to show. */
    fun start(activity: Activity) {
        if (started) return
        started = true
        val info = UserMessagingPlatform.getConsentInformation(activity)
        fun go() {
            if (ready || !info.canRequestAds()) return
            // Family-safe ads only. Sensitive categories are also blocked in the AdMob account.
            MobileAds.setRequestConfiguration(RequestConfiguration.Builder().setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G).build())
            MobileAds.initialize(activity.applicationContext)
            ready = true
        }
        info.requestConsentInfoUpdate(activity, ConsentRequestParameters.Builder().build(),
            { UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity) { go() } }, { go() })
        go() // consent from an earlier visit still stands
    }
}

/** A small banner, in Explore only, for free accounts. */
@Composable
fun AdBanner(me: Me) {
    if (!Ads.wanted(me) || Ads.banner.isEmpty()) return
    val context = LocalContext.current
    LaunchedEffect(Unit) { context.activity()?.let { Ads.start(it) } }
    if (!Ads.ready) return
    BoxWithConstraints(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        val width = maxWidth.value.toInt()
        AndroidView({ c ->
            AdView(c).apply {
                adUnitId = Ads.banner
                setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(c, width))
                loadAd(AdRequest.Builder().build())
            }
        }, onRelease = { it.destroy() })
    }
}

/** A missed day can be won back by choosing to watch one ad. */
@Composable
fun StreakMend(me: Me, setMe: (Me) -> Unit) {
    if (!Api.opened("ads") || !Api.opened("streakAds") || me.plus) return
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var lost by remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    suspend fun check() { lost = runCatching { Api.streak().optJSONObject("lost")?.optInt("was") }.getOrNull() }
    LaunchedEffect(me.streak) { check(); if (lost != null) context.activity()?.let { Ads.start(it) } }
    val was = lost ?: return
    Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 10.dp).border(2.dp, l.ink, RoundedCornerShape(14.dp)).padding(16.dp)) {
        Text(t("فاتك يوم", "You missed a day"), style = strong.copy(fontSize = 19.sp))
        Text(t("كان عندك ${num(was.toLong())} أيام ورا بعض. اتفرّج على إعلان وارجّع اليوم.", "You had ${num(was.toLong())} days in a row. Watch an ad to win the day back."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 8.dp))
        if (error.isNotEmpty()) Err(error)
        Btn(t("اتفرّج ورجّع اليوم", "Watch and restore"), {
            val activity = context.activity() ?: return@Btn
            busy = true; error = ""
            val none = t("مفيش إعلان متاح دلوقتي. جرّب كمان شوية.", "No ad is available right now. Try again in a bit.")
            RewardedAd.load(activity, Ads.rewarded, AdRequest.Builder().build(), object : RewardedAdLoadCallback() {
                override fun onAdFailedToLoad(e: LoadAdError) { busy = false; error = none }
                override fun onAdLoaded(ad: RewardedAd) {
                    ad.fullScreenContentCallback = object : FullScreenContentCallback() {
                        override fun onAdDismissedFullScreenContent() { busy = false }
                        override fun onAdFailedToShowFullScreenContent(e: AdError) { busy = false; error = none }
                    }
                    ad.show(activity) { scope.launch { try { Api.mendStreak(); setMe(Api.me()); check() } catch (e: Fail) { error = why(e) } } }
                }
            })
        }, wide = true, enabled = !busy && Ads.ready)
    }
}

/** Google Play's side of TellMeToo Plus. The server, not the phone, decides whether a purchase counts. */
object Store {
    private const val PRODUCT = "plus_monthly"
    private val scope: CoroutineScope by lazy { MainScope() }
    /** Set by the screen that is waiting for a purchase. */
    private var done: (String) -> Unit = {}

    private fun client(context: Context, listener: PurchasesUpdatedListener) = BillingClient.newBuilder(context.applicationContext)
        .setListener(listener).enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()).build()

    private fun BillingClient.connect(ready: () -> Unit, failed: () -> Unit = {}) = startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(r: BillingResult) { if (r.responseCode == BillingClient.BillingResponseCode.OK) ready() else failed() }
        override fun onBillingServiceDisconnected() {}
    })

    /** Sends each paid subscription to the server, which gives or renews Plus. */
    private fun claim(purchases: List<Purchase>, after: (String) -> Unit) {
        val paid = purchases.filter { it.purchaseState == Purchase.PurchaseState.PURCHASED && PRODUCT in it.products }
        if (paid.isEmpty()) return
        scope.launch(Dispatchers.Main) {
            var error = ""
            for (p in paid) try { Api.claimPlus(p.purchaseToken) } catch (e: Fail) {
                error = if (e.code == "purchase_used") t("الاشتراك ده متسجّل على حساب تاني.", "This subscription belongs to another account.") else why(e)
            }
            after(error)
        }
    }

    /** On start: renewals, and purchases whose claim never reached the server. */
    fun restore(context: Context) {
        runCatching {
            lateinit var client: BillingClient
            client = client(context) { _, _ -> }
            client.connect({
                client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()) { _, list ->
                    claim(list) {}
                    client.endConnection()
                }
            })
        }
    }

    class Offer(val client: BillingClient, val details: ProductDetails, val token: String, val price: String)

    /** The price as Play words it for this person's country, or null when Plus can't be bought here yet. */
    fun offer(context: Context, result: (Offer?) -> Unit) {
        lateinit var client: BillingClient
        client = client(context) { r, list ->
            if (r.responseCode == BillingClient.BillingResponseCode.OK) claim(list.orEmpty()) { done(it) }
            else if (r.responseCode != BillingClient.BillingResponseCode.USER_CANCELED) scope.launch { done(t("الشرا ماكملش.", "The purchase didn’t go through.")) }
        }
        client.connect({
            val wanted = QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT).setProductType(BillingClient.ProductType.SUBS).build()
            client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(listOf(wanted)).build()) { _, found ->
                val d = found.productDetailsList.firstOrNull()
                val o = d?.subscriptionOfferDetails?.firstOrNull()
                val price = o?.pricingPhases?.pricingPhaseList?.lastOrNull()?.formattedPrice
                scope.launch { result(if (d != null && o != null && price != null) Offer(client, d, o.offerToken, price) else null) }
            }
        }, { scope.launch { result(null) } })
    }

    fun buy(activity: Activity, offer: Offer, after: (String) -> Unit) {
        done = after
        val item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(offer.details).setOfferToken(offer.token).build()
        offer.client.launchBillingFlow(activity, BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(item)).build())
    }
}

/** On your profile, while Plus is on sale and you don't have it. */
@Composable
fun PlusOffer(me: Me, setMe: (Me) -> Unit) {
    if (!Api.opened("plusSale") || me.plus) return
    var open by remember { mutableStateOf(false) }
    Btn(t("اشترك في Plus", "Get TellMeToo Plus"), { open = true }, wide = true, modifier = Modifier.padding(vertical = 8.dp))
    if (open) PlusSheet(setMe, onClose = { open = false })
}

@Composable
private fun PlusSheet(setMe: (Me) -> Unit, onClose: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var offer by remember { mutableStateOf<Store.Offer?>(null) }
    var looked by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    DisposableEffect(Unit) {
        Store.offer(context) { offer = it; looked = true }
        onDispose { offer?.client?.endConnection() }
    }
    Sheet(onClose) {
        Text("TellMeToo Plus", style = big.copy(fontSize = 28.sp, lineHeight = 34.sp))
        // Only what a subscriber gets today.
        listOfNotNull(
            if (Api.opened("ads")) t("من غير إعلانات", "No ads") else null,
            if (Api.on("voice")) t("رد بصوتك على الرسايل", "Reply to messages with your voice") else null,
            if (Api.on("visitors")) t("اعرف كام واحد زار صفحتك", "See how many people visited your page") else null,
            if (Api.on("streak")) t("أيام حماية لسلسلتك كل شهر", "Streak protection days every month") else null,
            t("علامة Plus على صورتك", "The Plus frame on your picture"),
        ).forEach { line -> Text("✓  $line", modifier = Modifier.padding(top = 10.dp)) }
        if (error.isNotEmpty()) Err(error)
        val o = offer
        if (o != null) {
            Btn(t("اشترك بـ ${o.price} في الشهر", "Subscribe for ${o.price} a month"), {
                val activity = context.activity() ?: return@Btn
                error = ""
                Store.buy(activity, o) { problem ->
                    error = problem
                    if (problem.isEmpty()) scope.launch { runCatching { setMe(Api.me()) }; onClose() }
                }
            }, wide = true, modifier = Modifier.padding(top = 18.dp))
            Text(t("بيتجدد كل شهر، وتقدر تلغيه في أي وقت من جوجل بلاي.", "Renews monthly. Cancel any time in Google Play."), style = fine, color = l.soft, modifier = Modifier.padding(top = 8.dp))
        } else Text(if (looked) t("الاشتراك لسه مش متاح على الموبايل ده.", "Plus isn’t available on this phone yet.") else t("بيحمّل…", "Loading…"), color = l.soft, modifier = Modifier.padding(top = 18.dp))
    }
}
