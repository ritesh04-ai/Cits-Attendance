package com.cits.attendance

import android.app.Application
import android.content.Context
import com.google.firebase.FirebaseApp

object FirebaseConfig {
    var isConfigured: Boolean = false
        private set
    var webClientId: String = ""
        private set

    fun init(context: Context) {
        if (FirebaseApp.getApps(context).isEmpty()) {
            runCatching { FirebaseApp.initializeApp(context) }
        }
        isConfigured = FirebaseApp.getApps(context).isNotEmpty()
        webClientId = runCatching { context.getString(R.string.default_web_client_id) }
            .getOrDefault("")
    }
}

class CitsApp : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseConfig.init(this)
    }
}
