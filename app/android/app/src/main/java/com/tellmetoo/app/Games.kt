package com.tellmetoo.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** A ready question with its own colour, like the cards people post on their stories. The same list as the website's games.mjs. */
data class Game(val id: String, val theme: String, val name: Pair<String, String>, val ask: Pair<String, String>)

val GAMES = listOf(
    Game("ama", "yellow", "اسألني أي حاجة" to "Ask me anything", "اسألني أي حاجة وهرد بصراحة" to "Ask me anything, I’ll answer honestly"),
    Game("confess", "red", "اعتراف" to "Confession", "اعترفلي بحاجة عمرك ما قلتهالي" to "Confess something you’ve never told me"),
    Game("words", "blue", "٣ كلمات" to "3 words", "وصفني في ٣ كلمات بس" to "Describe me in just 3 words"),
    Game("rate", "pink", "قيّمني" to "Rate me", "قيّمني من ١٠ وقول ليه" to "Rate me out of 10, and say why"),
    Game("never", "green", "عمري ما" to "Never have I ever", "قول حاجة تفتكر إني عمري ما عملتها" to "Name something you think I’ve never done"),
    Game("first", "yellow", "أول انطباع" to "First impression", "إيه أول انطباع خدته عني؟" to "What was your first impression of me?"),
    Game("secret", "red", "سر" to "A secret", "قولّي سر ومحدش هيعرف إنه منك" to "Tell me a secret, nobody will know it’s you"),
    Game("swap", "blue", "لو مكاني" to "If you were me", "لو كنت مكاني يوم واحد، هتعمل إيه؟" to "If you were me for a day, what would you do?"),
    Game("recommend", "green", "رشّحلي" to "Recommend", "رشّحلي فيلم أو أغنية أو كتاب" to "Recommend me a film, a song or a book"),
    Game("advice", "pink", "نصيحة" to "Advice", "إيه النصيحة اللي نفسك تقولهالي؟" to "What advice do you wish you could give me?"),
)

@Composable
fun GameCard(g: Game, chosen: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    val down by press.collectIsPressedAsState()
    val k by animateFloatAsState(if (down) .96f else 1f, label = "press")
    Box(modifier.graphicsLayer { scaleX = k; scaleY = k; rotationZ = if (down) -1f else 0f }
        .then(if (chosen) Modifier.border(3.dp, look.ink).padding(5.dp) else Modifier)) {
        Column(Modifier.fillMaxWidth().heightIn(min = 112.dp).clip(PaperShape(22.dp)).background(COLORS[g.theme] ?: Yellow).border(2.dp, Color.Black, PaperShape(22.dp))
            .semantics { selected = chosen }.clickable(press, androidx.compose.foundation.LocalIndication.current, role = Role.Button, onClick = onClick)
            .padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 22.dp)) {
            Text(t(g.name.first, g.name.second), style = big.copy(fontSize = 22.sp, lineHeight = 26.sp), color = Color.Black)
            Text(t(g.ask.first, g.ask.second), style = fine.copy(fontSize = 13.sp, lineHeight = 18.sp), color = Color.Black, modifier = Modifier.padding(top = 4.dp))
        }
    }
}
