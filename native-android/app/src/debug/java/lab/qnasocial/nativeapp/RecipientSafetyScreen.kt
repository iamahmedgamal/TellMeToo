package lab.qnasocial.nativeapp

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import lab.qnasocial.wire.*

/** Debug-only owner safety UI; no identity lookup, analytics, local persistence or network auto-refresh. */
@Composable internal fun RecipientSafetyScreen(
    client:WireApi, ar:Boolean, busy:Boolean,
    request:(suspend ()->Unit)->Unit, notice:(String)->Unit
){
    fun tr(a:String,b:String)=if(ar)a else b
    var safety by remember{mutableStateOf<RecipientSafety?>(null)}
    var draft by remember{mutableStateOf<List<String>>(emptyList())}
    var word by remember{mutableStateOf("")}
    var blocks by remember{mutableStateOf<Page<BlockEntry>?>(null)}
    var selectedForUnblock by remember{mutableStateOf<BlockEntry?>(null)}
    Text(tr("أمان رسائلك","Message safety"),style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold)
    Text(tr("إعدادات حساب الاختبار الحالي فقط. إخفاء الكلمات للمستقبل، مش حذف أو استرجاع الرسائل القديمة.",
        "This test account only. Hidden words affect future incoming messages, not past removal or restoration."))
    if(busy)Text(tr("جاري التواصل مع الخادم…","Contacting the server…"),style=MaterialTheme.typography.labelMedium)
    HorizontalDivider()
    Text(tr("كلمات وعبارات مخفية","Hidden words and phrases"),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.SemiBold)
    Text(tr("مطابقة الكلمات والعبارات بالعربي والإنجليزي. مش فلتر ذكاء اصطناعي؛ مش ضمان منع كل إساءة.",
        "Matches normalized Arabic and English words and phrases. Not an AI filter or a guarantee against abuse."))
    OutlinedButton(onClick={request{
        safety=null
        val loaded=withContext(Dispatchers.IO){client.recipientSafety()}
        safety=loaded;draft=loaded.hiddenWords;word=""
    }},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
        Text(if(safety==null)tr("حمّل الكلمات من الخادم","Load words from server") else tr("حدّث الكلمات من الخادم","Refresh words from server"))
    }
    if(safety==null){
        Text(tr("القائمة مش متحققة. حمّلها قبل التعديل.","List not verified. Load it before editing."))
    }else{
        val current=safety!!
        Text(tr("${draft.size}/20 كلمة أو عبارة","${draft.size}/20 words or phrases"),style=MaterialTheme.typography.labelLarge)
        if(draft.isEmpty())Text(tr("مفيش كلمات مخفية.","No hidden words."))
        draft.forEachIndexed{index,value->
            Row(Modifier.fillMaxWidth().heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                Text(value,Modifier.weight(1f))
                TextButton(onClick={draft=draft.filterIndexed{i,_->i!=index}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){
                    Text(tr("احذف","Remove"))
                }
            }
        }
        OutlinedTextField(value=word,onValueChange={candidate->if(candidate.codePointCount(0,candidate.length)<=40 && candidate.toByteArray(Charsets.UTF_8).size<=160)word=candidate},
            label={Text(tr("كلمة أو عبارة","Word or phrase"))},enabled=!busy&&draft.size<MAX_HIDDEN_WORDS,modifier=Modifier.fillMaxWidth(),singleLine=true,
            supportingText={Text(tr("40 حرف كحد أقصى؛ بدون تكرار","Up to 40 characters; no duplicates"))})
        val normalizedInput=word.trim()
        OutlinedButton(onClick={draft=draft+normalizedInput;word=""},enabled=!busy&&draft.size<MAX_HIDDEN_WORDS&&validHiddenWord(normalizedInput)&&normalizedInput !in draft,
            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("أضف للقائمة","Add to list"))}
        Button(colors=brandActionColors(),onClick={
            val changes=draft.toList()
            request{
                // Disable edits until authoritative response; on uncertain mutation require fresh GET.
                safety=null
                val saved=withContext(Dispatchers.IO){client.updateHiddenWords(changes,WireApi.key())}
                safety=saved;draft=saved.hiddenWords;word=""
                notice(tr("الخادم أكد حفظ الكلمات.","Server confirmed hidden words saved."))
            }
        },enabled=!busy&&draft!=current.hiddenWords,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
            Text(tr("احفظ القائمة على الخادم","Save words to server"))
        }
        if(draft!=current.hiddenWords)Text(tr("التعديل لسه محلي. اضغط احفظ لتطبيقه.","Changes are local until you save."))
    }
    HorizontalDivider()
    Text(tr("المرسلون المحظورون","Blocked senders"),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.SemiBold)
    Text(tr("مفيش أسماء أو هويات هنا. إلغاء الحظر يسمح بمحاولات مستقبلية مؤهلة، مش بيرجع الرسائل القديمة.",
        "No identities are shown. Unblocking permits eligible future attempts; it does not restore past messages."))
    OutlinedButton(onClick={request{
        blocks=null;blocks=withContext(Dispatchers.IO){client.blockedSenders()}
    }},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
        Text(if(blocks==null)tr("حمّل قائمة الحظر","Load blocked senders") else tr("حدّث قائمة الحظر","Refresh blocked senders"))
    }
    if(blocks==null)Text(tr("قائمة الحظر مش متحققة لسه.","Blocked list not verified yet."))
    else{
        val loaded=blocks!!
        if(loaded.items.isEmpty()&&loaded.nextCursor==null)Text(tr("مفيش مرسلين محظورين.","No blocked senders."))
        else Text(tr("العدد المحمّل: ${loaded.items.size}","Loaded: ${loaded.items.size}"),style=MaterialTheme.typography.labelMedium)
        loaded.items.forEach{entry->key(entry.token){
            Row(Modifier.fillMaxWidth().heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                Text(tr("مرسل محظور","Blocked sender"),Modifier.weight(1f))
                TextButton(onClick={selectedForUnblock=entry},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){
                    Text(tr("إلغاء الحظر","Unblock"))
                }
            }
        }}
        loaded.nextCursor?.let{cursor->
            OutlinedButton(onClick={request{
                blocks=null
                val more=withContext(Dispatchers.IO){client.blockedSenders(cursor)}
                if(more.nextCursor==cursor)throw ProtocolError()
                blocks=Page((loaded.items+more.items).distinctBy{it.token},more.nextCursor)
            }},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل المزيد","Load more"))}
        }
    }
    selectedForUnblock?.let{entry->
        AlertDialog(onDismissRequest={selectedForUnblock=null},title={Text(tr("تلغي الحظر؟","Unblock sender?"))},
            text={Text(tr("الرسائل القديمة مش هترجع. المرسل ممكن يحاول يبعت رسالة جديدة وفق إعداداتك.",
                "Past messages will not return. This sender may attempt new messages, subject to your settings."))},
            confirmButton={TextButton(modifier=Modifier.heightIn(min=48.dp),onClick={
                selectedForUnblock=null
                val before=blocks
                request{
                    blocks=null
                    withContext(Dispatchers.IO){client.unblockSender(entry.token,WireApi.key())}
                    blocks=before?.let{Page(it.items.filterNot{row->row.token==entry.token},it.nextCursor)}
                    notice(tr("الخادم أكد إلغاء الحظر.","Server confirmed unblock."))
                }
            },enabled=!busy){Text(tr("إلغاء الحظر","Unblock"))}},
            dismissButton={TextButton(onClick={selectedForUnblock=null},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("رجوع","Cancel"))}})
    }
}
