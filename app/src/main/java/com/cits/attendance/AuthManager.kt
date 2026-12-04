package com.cits.attendance

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.tasks.await

class AuthManager(private val context: Context) {

    class SignInCancelled : Exception("Sign-in cancel ho gaya")

    suspend fun signIn(): AppUser {
        if (!FirebaseConfig.isConfigured) throw IllegalStateException("Firebase configure nahi hai")
        if (FirebaseConfig.webClientId.isBlank()) throw IllegalStateException("Web client ID nahi mila")

        val option = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(FirebaseConfig.webClientId)
            .setAutoSelectEnabled(false)
            .build()

        val google = try {
            val res = CredentialManager.create(context)
                .getCredential(
                    context,
                    GetCredentialRequest.Builder().addCredentialOption(option).build()
                )
            GoogleIdTokenCredential.createFrom(res.credential.data)
        } catch (e: GetCredentialCancellationException) {
            throw SignInCancelled()
        } catch (e: Exception) {
            throw IllegalStateException(e.message ?: "Google sign-in fail")
        }

        val result = FirebaseAuth.getInstance()
            .signInWithCredential(GoogleAuthProvider.getCredential(google.idToken, null))
            .await()

        val u = result.user
        val email = u?.email ?: google.id
        return AppUser(
            email = email,
            name = u?.displayName ?: google.displayName ?: email.substringBefore("@"),
            photoUrl = u?.photoUrl?.toString() ?: ""
        )
    }

    suspend fun currentIdToken(): String? =
        runCatching {
            FirebaseAuth.getInstance().currentUser?.getIdToken(false)?.await()?.token
        }.getOrNull()

    fun signOut() {
        runCatching { FirebaseAuth.getInstance().signOut() }
    }
}
