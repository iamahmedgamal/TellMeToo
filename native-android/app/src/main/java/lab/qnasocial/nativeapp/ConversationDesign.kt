package lab.qnasocial.nativeapp

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** Original 24-unit geometric line glyphs. No icon font, raster artwork or new dependency.
 * Navigation labels already provide the accessible name; glyphs are decorative. */
internal enum class ConversationIcon { FEED, INBOX, LIVE, PROFILE, SEND, SAFETY, REVIEW, BACK }
@Composable internal fun ConversationGlyph(kind:ConversationIcon,modifier:Modifier=Modifier){
    val ink=LocalContentColor.current
    val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
    Canvas(modifier.size(24.dp)){
        val u=size.minDimension/24f
        val pen=1.7f*u
        fun p(x:Float,y:Float)=Offset(x*u,y*u)
        fun line(x1:Float,y1:Float,x2:Float,y2:Float)=drawLine(ink,p(x1,y1),p(x2,y2),pen,StrokeCap.Round)
        fun path(vararg coords:Float){
            val shape=Path()
            shape.moveTo(coords[0]*u,coords[1]*u)
            var i=2
            while(i<coords.size){shape.lineTo(coords[i]*u,coords[i+1]*u);i+=2}
            drawPath(shape,ink,style=Stroke(pen,cap=StrokeCap.Round))
        }
        when(kind){
            ConversationIcon.FEED->{line(5f,6f,19f,6f);line(5f,12f,16f,12f);line(5f,18f,12f,18f);drawCircle(ink,1.2f*u,p(19f,12f))}
            ConversationIcon.INBOX->{path(4f,5f,20f,5f,20f,16f,11f,16f,7f,20f,7f,16f,4f,16f,4f,5f);line(7.5f,10.5f,16.5f,10.5f)}
            ConversationIcon.LIVE->{drawRoundRect(ink,p(3f,5f),Size(18f*u,14f*u),CornerRadius(2f*u),style=Stroke(pen));path(10f,9f,15f,12f,10f,15f,10f,9f)}
            ConversationIcon.PROFILE->{drawCircle(ink,3.3f*u,p(12f,7f),style=Stroke(pen));drawArc(ink,180f,180f,false,p(5f,13f),Size(14f*u,12f*u),style=Stroke(pen,cap=StrokeCap.Round))}
            ConversationIcon.SEND->{path(3f,5f,21f,12f,3f,19f,7f,12f,3f,5f);line(7f,12f,21f,12f)}
            ConversationIcon.SAFETY->{path(12f,3f,20f,6f,19f,15f,12f,21f,5f,15f,4f,6f,12f,3f);path(8f,12f,11f,15f,16f,9f)}
            ConversationIcon.REVIEW->{path(6f,4f,18f,4f,18f,20f,6f,20f,6f,4f);line(9f,9f,15f,9f);path(9f,14f,11f,16f,15f,12f)}
            ConversationIcon.BACK->{line(5f,12f,19f,12f);if(rtl)path(13f,6f,19f,12f,13f,18f) else path(11f,6f,5f,12f,11f,18f)}
        }
    }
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
@Composable internal fun ChoiceBlock(selected:Boolean,onClick:()->Unit,label:String,modifier:Modifier=Modifier,enabled:Boolean=true){
    Surface(modifier=modifier.heightIn(min=48.dp).selectable(selected=selected,onClick=onClick,enabled=enabled,role=Role.RadioButton),
        shape=RoundedCornerShape(8.dp),border=BorderStroke(if(selected)2.dp else 1.dp,if(selected)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
        color=if(selected)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface){
        Row(Modifier.padding(horizontal=10.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
            RadioButton(selected=selected,onClick=null,enabled=enabled,modifier=Modifier.size(20.dp))
            Text(label,modifier=Modifier.weight(1f),style=MaterialTheme.typography.labelLarge,color=if(selected)MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface)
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
