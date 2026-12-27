package lab.qnasocial.nativeapp

import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** Original shared 24-unit studio glyphs, as actual Android vector resources.
 * Navigation labels and choice text are the accessible name; glyphs are decorative. */
internal enum class ConversationIcon(@DrawableRes val res:Int) {
    FEED(R.drawable.studio_action_feed), INBOX(R.drawable.studio_action_inbox),
    LIVE(R.drawable.studio_action_live), PROFILE(R.drawable.studio_action_profile),
    SEND(R.drawable.studio_action_send), SAFETY(R.drawable.studio_action_safety),
    REVIEW(R.drawable.studio_action_review), BACK(R.drawable.studio_action_back),
    QUESTION(R.drawable.studio_action_question), PRIVATE(R.drawable.studio_action_private)
}
@Composable internal fun ConversationGlyph(kind:ConversationIcon,modifier:Modifier=Modifier){
    Icon(painterResource(kind.res),contentDescription=null,modifier=modifier.size(24.dp),tint=LocalContentColor.current)
}
@Composable internal fun SectionHeading(title:String,detail:String?=null){
    Column(verticalArrangement=Arrangement.spacedBy(5.dp)){
        Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
        detail?.let{Text(it,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
}
/** Approved local transparent raster illustration, decorative only. No asynchronous image work. */
@Composable internal fun StudioIllustration(@DrawableRes id:Int,modifier:Modifier=Modifier){
    Image(painterResource(id),contentDescription=null,modifier=modifier,contentScale=ContentScale.Fit)
}
@Composable internal fun StudioHero(@DrawableRes id:Int,title:String,detail:String){
    val largeText=LocalDensity.current.fontScale>=1.3f
    Surface(modifier=Modifier.fillMaxWidth(),color=MaterialTheme.colorScheme.secondaryContainer,shape=RoundedCornerShape(16.dp),border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant)){
        BoxWithConstraints(Modifier.fillMaxWidth().padding(14.dp)){
            val art=if(maxWidth<270.dp)64.dp else 88.dp
            if(largeText){
                Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                    StudioIllustration(id,Modifier.size(64.dp))
                    Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSecondaryContainer)
                    Text(detail,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSecondaryContainer)
                }
            }else Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){
                    Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSecondaryContainer)
                    Text(detail,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSecondaryContainer)
                }
                StudioIllustration(id,Modifier.size(art))
            }
        }
    }
}
@Composable internal fun EditorialIntro(title:String,detail:String){
    Surface(color=MaterialTheme.colorScheme.secondaryContainer,shape=RoundedCornerShape(8.dp)){
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)){
            Box(Modifier.width(4.dp).fillMaxHeight().background(MaterialTheme.colorScheme.primary))
            Column(Modifier.weight(1f).padding(horizontal=14.dp,vertical=14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
                Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSecondaryContainer)
                Text(detail,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSecondaryContainer)
            }
        }
    }
}
@Composable internal fun ConversationSurface(content:@Composable ColumnScope.()->Unit){
    Surface(modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(8.dp),border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant),color=MaterialTheme.colorScheme.surface){
        Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp),content=content)
    }
}
@Composable internal fun QuestionInset(label:String,text:String){
    Surface(color=MaterialTheme.colorScheme.surfaceVariant,shape=RoundedCornerShape(4.dp)){
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)){
            Box(Modifier.width(3.dp).fillMaxHeight().background(MaterialTheme.colorScheme.outline))
            Column(Modifier.weight(1f).padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(label,style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(text,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,color=MaterialTheme.colorScheme.onSurface)
            }
        }
    }
}
@Composable internal fun StateLabel(text:String,positive:Boolean=false,held:Boolean=false){
    val theme=MaterialTheme.colorScheme
    Surface(color=when{held->theme.errorContainer;positive->theme.tertiaryContainer;else->theme.secondaryContainer},shape=RoundedCornerShape(4.dp)){
        Text(text,modifier=Modifier.padding(horizontal=9.dp,vertical=5.dp),style=MaterialTheme.typography.labelMedium,fontWeight=FontWeight.SemiBold,
            color=when{held->theme.onErrorContainer;positive->theme.onTertiaryContainer;else->theme.onSecondaryContainer})
    }
}
@Composable internal fun EmptyConversation(icon:ConversationIcon,title:String,detail:String){
    Column(Modifier.fillMaxWidth().padding(vertical=24.dp,horizontal=16.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){
        when(icon){
            ConversationIcon.INBOX->StudioIllustration(R.drawable.studio_inbox_tray,Modifier.size(112.dp))
            ConversationIcon.FEED->StudioIllustration(R.drawable.studio_conversation,Modifier.size(112.dp))
            else->Surface(color=MaterialTheme.colorScheme.surfaceVariant,shape=RoundedCornerShape(12.dp)){Box(Modifier.size(48.dp),contentAlignment=Alignment.Center){ConversationGlyph(icon)}}
        }
        Text(title,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,textAlign=TextAlign.Center)
        Text(detail,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant,textAlign=TextAlign.Center)
    }
}
/** Explicit public/private controls, keeping original radio semantics and callbacks.
 * Under compact width or larger type the two choices stack rather than squeezing labels.
 * Compose duration scale respects the system's reduced-animation setting. */
@Composable internal fun ModeChoices(privateSelected:Boolean,onPublic:()->Unit,onPrivate:()->Unit,
    publicLabel:String,privateLabel:String,enabled:Boolean=true){
    val enlarged=LocalDensity.current.fontScale>=1.3f
    BoxWithConstraints(Modifier.fillMaxWidth().selectableGroup()){
        if(maxWidth<330.dp||enlarged){
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                ChoiceBlock(!privateSelected,onPublic,publicLabel,ConversationIcon.QUESTION,Modifier.fillMaxWidth(),enabled)
                ChoiceBlock(privateSelected,onPrivate,privateLabel,ConversationIcon.PRIVATE,Modifier.fillMaxWidth(),enabled)
            }
        }else{
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                ChoiceBlock(!privateSelected,onPublic,publicLabel,ConversationIcon.QUESTION,Modifier.weight(1f),enabled)
                ChoiceBlock(privateSelected,onPrivate,privateLabel,ConversationIcon.PRIVATE,Modifier.weight(1f),enabled)
            }
        }
    }
}
@Composable private fun ChoiceBlock(selected:Boolean,onClick:()->Unit,label:String,icon:ConversationIcon,
    modifier:Modifier=Modifier,enabled:Boolean=true){
    val colors=MaterialTheme.colorScheme
    val background by animateColorAsState(if(selected)colors.primaryContainer else colors.surface,tween(120),label="choice-fill")
    Surface(modifier=modifier.heightIn(min=56.dp).selectable(selected=selected,onClick=onClick,enabled=enabled,role=Role.RadioButton),
        shape=RoundedCornerShape(12.dp),border=BorderStroke(2.dp,if(selected)colors.primary else colors.outlineVariant),
        color=background,contentColor=if(selected)colors.onPrimaryContainer else colors.onSurface){
        Row(Modifier.padding(horizontal=12.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            ConversationGlyph(icon,Modifier.size(24.dp))
            Text(label,modifier=Modifier.weight(1f),style=MaterialTheme.typography.labelLarge,fontWeight=if(selected)FontWeight.Bold else FontWeight.Normal)
            RadioButton(selected=selected,onClick=null,enabled=enabled,modifier=Modifier.size(20.dp))
        }
    }
}
@Composable internal fun InitialAvatar(initial:String,modifier:Modifier=Modifier){
    Surface(modifier.size(56.dp).clearAndSetSemantics{},shape=CircleShape,color=MaterialTheme.colorScheme.primaryContainer){
        Box(contentAlignment=Alignment.Center){Text(initial.takeIf{it.isNotEmpty()}?.let{String(Character.toChars(it.codePointAt(0)))}?:"?",style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onPrimaryContainer)}
    }
}
@Composable internal fun LocalStatus(text:String,problem:Boolean){
    Surface(modifier=Modifier.fillMaxWidth().semantics{liveRegion=LiveRegionMode.Polite},color=if(problem)MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.secondaryContainer,shape=RoundedCornerShape(8.dp)){
        Text(text,modifier=Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=10.dp),style=MaterialTheme.typography.bodyMedium,
             color=if(problem)MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSecondaryContainer)
    }
}
