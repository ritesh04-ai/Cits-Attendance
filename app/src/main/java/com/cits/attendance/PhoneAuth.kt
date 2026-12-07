package com.cits.attendance

import android.app.Activity
import com.google.firebase.FirebaseException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.PhoneAuthCredential
import com.google.firebase.auth.PhoneAuthOptions
import com.google.firebase.auth.PhoneAuthProvider
import kotlinx.coroutines.tasks.await
import java.util.concurrent.TimeUnit

/**
 * Firebase Phone Authentication (mobile number + OTP).
 * Firebase console me Authentication -> Sign-in method -> Phone enable hona chahiye.
 */
class PhoneAuth(private val activity: Activity) {

    private var verificationId: String? = null

    fun sendOtp(
        phoneE164: String,
        onCodeSent: () -> Unit,
        onAutoVerified: (AppUser) -> Unit,
        onError: (String) -> Unit
    ) {
        if (!FirebaseConfig.isConfigured) {
            onError("Firebase configure nahi hai")
            return
        }

        val callbacks = object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {

            override fun onVerificationCompleted(credential: PhoneAuthCredential) {
                FirebaseAuth.getInstance().signInWithCredential(credential)
                    .addOnSuccessListener { result ->
                        val u = result.user
                        val phone = u?.phoneNumber ?: ""
                        onAutoVerified(
                            AppUser(
                                email = u?.email ?: phone,
                                name = u?.displayName ?: phone,
                                photoUrl = ""
                            )
                        )
                    }
                    .addOnFailureListener { e ->
                        onError(e.message ?: "Auto verification fail ho gaya")
                    }
            }

            override fun onVerificationFailed(e: FirebaseException) {
                onError(e.message ?: "OTP nahi bheja ja saka")
            }

            override fun onCodeSent(id: String, token: PhoneAuthProvider.ForceResendingToken) {
                verificationId = id
                onCodeSent()
            }
        }

        val options = PhoneAuthOptions.newBuilder(FirebaseAuth.getInstance())
            .setPhoneNumber(phoneE164)
            .setTimeout(60L, TimeUnit.SECONDS)
            .setActivity(activity)
            .setCallbacks(callbacks)
            .build()

        PhoneAuthProvider.verifyPhoneNumber(options)
    }

    suspend fun verifyCode(code: String): AppUser {
        val id = verificationId ?: throw IllegalStateException("Pehle OTP bhejo")
        val credential = PhoneAuthProvider.getCredential(id, code)
        val result = FirebaseAuth.getInstance().signInWithCredential(credential).await()
        val u = result.user
        val phone = u?.phoneNumber ?: ""
        return AppUser(
            email = u?.email ?: phone,
            name = u?.displayName ?: phone,
            photoUrl = ""
        )
    }

    fun reset() {
        verificationId = null
    }
}
