plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Google Sign-In ke liye Web client ID.
// Local: gradle.properties me WEB_CLIENT_ID=xxxx (ya -PWEB_CLIENT_ID=xxxx)
// CI: GitHub secret WEB_CLIENT_ID se aata hai (workflow dekho)
val webClientId: String = (project.findProperty("WEB_CLIENT_ID") as String?)
    ?: System.getenv("WEB_CLIENT_ID")
    ?: "PUT_YOUR_WEB_CLIENT_ID_HERE"

android {
    namespace = "com.cits.attendance"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.cits.attendance"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "1.4"
        buildConfigField("String", "WEB_CLIENT_ID", "\"$webClientId\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.09.03"))
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")

    // Screenshot OCR (on-device)
    implementation("com.google.mlkit:text-recognition:16.0.1")

    // Google Sign-In (Credential Manager)
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")

    testImplementation("junit:junit:4.13.2")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
