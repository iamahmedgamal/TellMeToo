// Host-only Kotlin PSI syntax gate. This does not resolve Android/Compose dependencies.
import java.io.File
import org.jetbrains.kotlin.cli.jvm.compiler.KotlinCoreEnvironment
import org.jetbrains.kotlin.cli.jvm.compiler.EnvironmentConfigFiles
import org.jetbrains.kotlin.config.CompilerConfiguration
import org.jetbrains.kotlin.com.intellij.openapi.util.Disposer
import org.jetbrains.kotlin.com.intellij.psi.PsiErrorElement
import org.jetbrains.kotlin.com.intellij.psi.util.PsiTreeUtil
import org.jetbrains.kotlin.psi.KtPsiFactory

@OptIn(org.jetbrains.kotlin.K1Deprecation::class)
fun main(args:Array<String>){
    require(args.isNotEmpty())
    val disposable=Disposer.newDisposable()
    try {
        val env=KotlinCoreEnvironment.createForProduction(disposable,CompilerConfiguration(),EnvironmentConfigFiles.JVM_CONFIG_FILES)
        val factory=KtPsiFactory(env.project,false)
        var errors=0
        for(path in args){
            val src=File(path); val psi=factory.createFile(src.name,src.readText().replace("\r\n","\n").replace("\r","\n"))
            val found=PsiTreeUtil.collectElementsOfType(psi,PsiErrorElement::class.java)
            errors+=found.size
            if(found.isEmpty())println("PASS Kotlin compiler PSI: "+src.name)
            for(error in found)println("FAIL "+src.name+":"+error.textOffset+" "+error.errorDescription)
        }
        check(errors==0){"$errors syntax errors"}
        println("RESULT ${args.size} Kotlin syntax parses; no Android type resolution")
    } finally { Disposer.dispose(disposable) }
}
