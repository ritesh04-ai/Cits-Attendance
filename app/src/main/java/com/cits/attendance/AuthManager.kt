package com.cits.attendance

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/**
 * Google Sign-In via Android Credential Manager.
 *
 * WEB_CLIENT_ID build me daalna hota hai (Google Cloud Console -> OAuth client ID -> Web application).
 * CI me GitHub secret `WEB_CLIENT_ID` se aata hai, local build me gradle.properties se.
 */
class AuthManager(private val context: Context) {

    class SignInCancelled : Exception("Sign-in cancel ho gaya")

    suspend fun signIn(): AppUser {
        if (BuildConfig.WEB_CLIENT_ID.isBlank() || BuildConfig.WEB_CLIENT_ID.startsWith("PUT_YOUR")) {
            throw IllegalStateException(
                "Google client ID set nahi hai. README ka 'Google login setup' step dekho."
            )
        }

        val credentialManager = CredentialManager.create(context)
        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(BuildConfig.WEB_CLIENT_ID)
            .setAutoSelectEnabled(false)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

        val response = try {
            credentialManager.getCredential(context, request)
        } catch (e: GetCredentialCancellationException) {
            throw SignInCancelled()
        } catch (e: GetCredentialException) {
            throw IllegalStateException(e.message ?: "Google sign-in fail ho gaya")
        }

        val credential = response.credential
        val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
        val email = googleCredential.id
        val name = googleCredential.displayName ?: email.substringBefore("@")
        return AppUser(
            email = email,
            name = name,
            photoUrl = googleCredential.profilePictureUri?.toString() ?: "",
        )
    }
}
