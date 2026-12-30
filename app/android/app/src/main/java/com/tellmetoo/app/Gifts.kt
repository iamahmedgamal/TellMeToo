package com.tellmetoo.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONObject

/* Gifts on answers and paid places at the top of Explore. Both stay closed until staff open them
   from the dashboard, which waits for payments; coins only come from staff until then. */

val GIFTBOX = PathParser().parsePathString("M4 11h16v9.5H4zM3 7.5h18V11H3zM12 7.5v13M12 7.5C10 3 6 3.5 7 6s5 1.5 5 1.5C14 3 18 3.5 17 6s-5 1.5-5 1.5").toPath()

private val GIFT = mapOf("rose" to "🌹", "coffee" to "☕", "star" to "⭐", "crown" to "👑")
private fun giftName(kind: String) = when (kind) {
    "rose" -> t("وردة", "Rose"); "coffee" -> t("قهوة", "Coffee"); "star" -> t("نجمة", "Star"); "crown" -> t("تاج", "Crown"); else -> kind
}

private fun paid(e: Fail) = when (e.code) {
    "no_coins" -> t("معندكش عملات كفاية.", "You don’t have enough coins.")
    "already_boosted" -> t("عندك رد مروَّج دلوقتي.", "You already have a promoted answer.")
    else -> why(e)
}

@Composable
fun GiftSheet(a: Answer, onClose: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var w by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var sent by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { try { w = Api.wallet() } catch (e: Fail) { error = why(e) } }
    Sheet(onClose) {
        if (sent) {
            Text(t("الهدية وصلت", "Gift sent"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
            Btn(t("تمام", "OK"), onClose, wide = true, modifier = Modifier.padding(top = 16.dp)); return@Sheet
        }
        Text(t("ابعت هدية", "Send a gift"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
        val coins = w?.optInt("coins") ?: 0
        Text(t("صاحب الرد مش هيعرف إنها منك.", "They won’t know it’s from you.") + (if (w != null) " " + t("معاك ${num(coins.toLong())} عملة.", "You have ${num(coins.toLong())} coins.") else ""),
            style = fine, color = l.soft, modifier = Modifier.padding(vertical = 8.dp))
        if (error.isNotEmpty()) Err(error)
        val catalog = w?.optJSONArray("catalog")
        if (catalog != null) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (i in 0 until catalog.length()) {
                val g = catalog.getJSONObject(i); val kind = g.getString("kind"); val price = g.getInt("coins")
                val can = !busy && coins >= price
                Column(Modifier.weight(1f).alpha(if (can) 1f else .45f).clip(RoundedCornerShape(14.dp)).border(2.dp, l.ink, RoundedCornerShape(14.dp))
                    .clickable(enabled = can, role = Role.Button) { scope.launch { busy = true; error = ""; try { Api.gift(a.id, kind); sent = true } catch (e: Fail) { error = paid(e) } finally { busy = false } } }
                    .padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(GIFT[kind] ?: "🎁", fontSize = 30.sp); Text(giftName(kind), style = strong); Text(num(price.toLong()), style = fine, color = l.soft)
                }
            }
        }
    }
}

/** Under your own profile: what people sent you, and your coins. */
@Composable
fun GiftsRow() {
    if (!Api.opened("gifts")) return
    val l = look
    var w by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(Unit) { w = runCatching { Api.wallet() }.getOrNull() }
    val x = w ?: return
    Column(Modifier.fillMaxWidth().padding(top = 18.dp)) {
        SectionHead(t("هداياك", "Your gifts"))
        val got = x.optJSONObject("received")
        val kinds = got?.keys()?.asSequence()?.toList().orEmpty()
        if (kinds.isEmpty()) Text(t("لما حد يبعتلك هدية على رد، هتظهر هنا. مش هتعرف مين.", "Gifts people send on your answers show here. You won’t see who."), style = fine, color = l.soft)
        else Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { kinds.forEach { Text("${GIFT[it] ?: "🎁"} ${num(got!!.optLong(it))}", fontSize = 20.sp) } }
        Text(t("معاك ${num(x.optLong("coins"))} عملة.", "You have ${num(x.optLong("coins"))} coins."), style = fine, color = l.soft, modifier = Modifier.padding(top = 6.dp))
    }
}

/** Inside the answer's own menu: how long it sits at the top of Explore. */
@Composable
fun ColumnScope.BoostForm(a: Answer, onClose: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var w by remember { mutableStateOf<JSONObject?>(null) }
    var hours by remember { mutableIntStateOf(3) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { try { w = Api.wallet() } catch (e: Fail) { error = why(e) } }
    if (done) {
        Text(t("ردك فوق في استكشف دلوقتي", "Your answer is at the top of Explore now"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
        Btn(t("تمام", "OK"), onClose, wide = true, modifier = Modifier.padding(top = 16.dp)); return
    }
    Text(t("روّج الرد في استكشف", "Promote in Explore"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
    Text(t("ردك هيظهر في أول استكشف مع علامة \"مروَّج\".", "Your answer shows at the top of Explore, marked “Promoted”."), modifier = Modifier.padding(vertical = 8.dp))
    val coins = w?.optInt("coins") ?: 0
    val cost = (w?.optInt("boostHour", 10) ?: 10) * hours
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for (h in listOf(1, 3, 6, 24).filter { it <= (w?.optInt("boostMaxHours", 24) ?: 24) }) {
            val on = h == hours
            Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(if (on) Yellow else l.paper).border(2.dp, l.ink, RoundedCornerShape(14.dp))
                .semantics { selected = on }.clickable(role = Role.RadioButton) { hours = h }.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(num(h.toLong()), style = strong, color = if (on) androidx.compose.ui.graphics.Color.Black else l.ink)
                Text(t("ساعة", if (h == 1) "hour" else "hours"), style = fine, color = if (on) androidx.compose.ui.graphics.Color.Black else l.soft, textAlign = TextAlign.Center)
            }
        }
    }
    Text(t("التكلفة ${num(cost.toLong())} عملة. معاك ${num(coins.toLong())}.", "Costs ${num(cost.toLong())} coins. You have ${num(coins.toLong())}."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 10.dp))
    if (error.isNotEmpty()) Err(error)
    Btn(t("روّج الرد", "Promote it"), { scope.launch { busy = true; error = ""; try { Api.boost(a.id, hours); done = true } catch (e: Fail) { error = paid(e) } finally { busy = false } } }, wide = true, enabled = !busy && w != null && coins >= cost)
}
