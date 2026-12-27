package lab.qnasocial.nativeapp

import android.app.Activity
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.TextStyle
import androidx.core.view.WindowCompat

// The same four brand colors as web/src/brand-tokens.css. Semantic colors are separate.
private val Cobalt = Color(0xFF2748CF)
private val Ink = Color(0xFF12151C)
private val Warm = Color(0xFFF7F7F2)
private val Grey = Color(0xFFE4E8F0)
private val Day = lightColorScheme(
    primary=Cobalt, onPrimary=Warm, primaryContainer=Color(0xFFE4E8F8), onPrimaryContainer=Color(0xFF223BB7),
    secondary=Color(0xFF3A465D), onSecondary=Warm, secondaryContainer=Grey, onSecondaryContainer=Color(0xFF364157),
    tertiary=Color(0xFF22563B), onTertiary=Warm, tertiaryContainer=Color(0xFFDCEDE2), onTertiaryContainer=Color(0xFF22563B),
    background=Warm, onBackground=Ink, surface=Color.White, onSurface=Ink,
    surfaceVariant=Grey, onSurfaceVariant=Color(0xFF4B5263), outline=Color(0xFF7F899D), outlineVariant=Color(0xFFCFD5DF),
    surfaceTint=Cobalt, inverseSurface=Ink, inverseOnSurface=Warm, inversePrimary=Color(0xFFAAB9FF),
    error=Color(0xFF9A2631), onError=Color.White, errorContainer=Color(0xFFFFD9DC), onErrorContainer=Color(0xFF6B1520)
)
private val Night = darkColorScheme(
    primary=Color(0xFFAAB9FF), onPrimary=Ink, primaryContainer=Color(0xFF303B62), onPrimaryContainer=Color(0xFFD8DFFF),
    secondary=Color(0xFFCDD4E2), onSecondary=Ink, secondaryContainer=Color(0xFF343D51), onSecondaryContainer=Color(0xFFD4DCEB),
    tertiary=Color(0xFF83CE9D), onTertiary=Ink, tertiaryContainer=Color(0xFF29453A), onTertiaryContainer=Color(0xFFC8E9D3),
    background=Ink, onBackground=Warm, surface=Color(0xFF1B202B), onSurface=Warm,
    surfaceVariant=Color(0xFF262D3B), onSurfaceVariant=Color(0xFFB9C1D2), outline=Color(0xFF8290AD), outlineVariant=Color(0xFF59637A),
    surfaceTint=Color(0xFFAAB9FF), inverseSurface=Warm, inverseOnSurface=Ink, inversePrimary=Cobalt,
    error=Color(0xFFFFA9AA), onError=Ink, errorContainer=Color(0xFF56252D), onErrorContainer=Color(0xFFFFD9DC)
)
internal enum class BrandThemeMode {
    SYSTEM, LIGHT, DARK;
    fun next()=when(this){SYSTEM->LIGHT;LIGHT->DARK;DARK->SYSTEM}
    fun label(ar:Boolean)=when(this){
        SYSTEM->if(ar)"النظام" else "System"
        LIGHT->if(ar)"فاتح" else "Light"
        DARK->if(ar)"داكن" else "Dark"
    }
}
private val LocalBrandDark = compositionLocalOf { false }
@Composable internal fun BrandTheme(mode:BrandThemeMode, content:@Composable ()->Unit){
    val dark=when(mode){BrandThemeMode.SYSTEM->isSystemInDarkTheme();BrandThemeMode.LIGHT->false;BrandThemeMode.DARK->true}
    val scheme=if(dark) Night else Day
    val window=(LocalContext.current as? Activity)?.window
    SideEffect {
        window?.let {
            // Preserve existing inset handling. API 35+ may enforce transparent system bars.
            it.statusBarColor=scheme.background.toArgb()
            it.navigationBarColor=scheme.background.toArgb()
            WindowCompat.getInsetsController(it,it.decorView).isAppearanceLightStatusBars=!dark
            WindowCompat.getInsetsController(it,it.decorView).isAppearanceLightNavigationBars=!dark
        }
    }
    val ar=LocalLayoutDirection.current==LayoutDirection.Rtl
    val family=if(ar)FontFamily(Font(R.font.noto_arabic_regular),Font(R.font.noto_arabic_bold,FontWeight.Bold))
        else FontFamily(Font(R.font.manrope_regular),Font(R.font.manrope_bold,FontWeight.Bold))
    val type=Typography()
    // Material's Latin tracking/line boxes are not appropriate for joined
    // Arabic glyphs; preserve scalable sp and breathing room for marks.
    fun localized(style:TextStyle):TextStyle = if(ar) style.copy(fontFamily=family,letterSpacing=0.sp,
        lineHeight=maxOf(style.lineHeight.value,style.fontSize.value*1.58f).sp) else style.copy(fontFamily=family)
    CompositionLocalProvider(LocalBrandDark provides dark){
        MaterialTheme(colorScheme=scheme,typography=Typography(
            displayLarge=localized(type.displayLarge),displayMedium=localized(type.displayMedium),displaySmall=localized(type.displaySmall),
            headlineLarge=localized(type.headlineLarge),headlineMedium=localized(type.headlineMedium),headlineSmall=localized(type.headlineSmall),
            titleLarge=localized(type.titleLarge),titleMedium=localized(type.titleMedium),titleSmall=localized(type.titleSmall),
            bodyLarge=localized(type.bodyLarge),bodyMedium=localized(type.bodyMedium),bodySmall=localized(type.bodySmall),
            labelLarge=localized(type.labelLarge),labelMedium=localized(type.labelMedium),labelSmall=localized(type.labelSmall)),content=content)
    }
}
@Composable internal fun brandActionColors()=ButtonDefaults.buttonColors(containerColor=Cobalt,contentColor=Warm)
@Composable internal fun BrandThemeControl(mode:BrandThemeMode,ar:Boolean,onClick:()->Unit){
    TextButton(onClick=onClick,modifier=Modifier.heightIn(min=48.dp).widthIn(min=48.dp).semantics {
        contentDescription=if(ar)"المظهر: ${mode.label(true)}. اضغط لتغييره إلى ${mode.next().label(true)}"
        else "Appearance: ${mode.label(false)}. Change to ${mode.next().label(false)}"
    }){Text(mode.label(ar))}
}
@Composable internal fun BrandLockup(labLabel:String,modifier:Modifier=Modifier,compact:Boolean=false){
    Column(modifier=modifier,verticalArrangement=Arrangement.Center) {
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr){
            Image(painterResource(if(LocalBrandDark.current)R.drawable.brand_lockup_dark_color else R.drawable.brand_lockup_light),
                contentDescription="TellMeToo",modifier=Modifier.widthIn(max=if(compact)142.dp else 164.dp).height(if(compact)36.dp else 41.dp).fillMaxWidth())
        }
        if(labLabel.isNotEmpty())Text(labLabel,style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable internal fun BrandPreferences(mode:BrandThemeMode,ar:Boolean,onTheme:()->Unit,onLanguage:()->Unit) {
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)){
        Text(if(ar)"المظهر واللغة" else "Appearance and language",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Text(if(ar)"المظهر" else "Appearance",modifier=Modifier.weight(1f))
            BrandThemeControl(mode,ar,onTheme)
        }
        HorizontalDivider()
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Text(if(ar)"لغة التطبيق" else "App language",modifier=Modifier.weight(1f))
            TextButton(onClick=onLanguage,modifier=Modifier.heightIn(min=48.dp).widthIn(min=48.dp)){Text(if(ar)"English" else "العربية")}
        }
    }
}
