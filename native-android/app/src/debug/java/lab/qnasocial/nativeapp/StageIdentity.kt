package lab.qnasocial.nativeapp

import lab.qnasocial.wire.Session
import lab.qnasocial.wire.WireApi

internal data class StageAdmission(val api:WireApi,val session:Session)
internal interface StageIdentity {
    suspend fun signIn():StageAdmission
    suspend fun reauthenticate()
    suspend fun signOut()
    fun observeIdentityLoss(onLost:()->Unit):()->Unit
    fun close()
}
