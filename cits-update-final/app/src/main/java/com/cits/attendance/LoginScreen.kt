package com.cits.attendance

import android.app.Activity
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

object AppColors {
    val Navy = Color(0xFF0F4C81)
    val Green = Color(0xFF2E7D32)
    val Red = Color(0xFFC62828)
    val Amber = Color(0xFFEF6C00)
    val Grey = Color(0xFF6B7785)
    val Bg = Color(0xFFF7F9FC)
}

const val BUILD_STAMP = "v1.5 build 2026-12-07"

@Composable
private fun LogoBadge(resId: Int, label: String) {
    Box(
        Modifier
            .size(width = 46.dp, height = 38.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(Color(0xFFF4F7FA)),
        contentAlignment = Alignment.Center
    ) {
        Image(
            painter = painterResource(id = resId),
            contentDescription = label,
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(width = 38.dp, height = 30.dp)
        )
    }
}

@Composable
private fun CitsBadge() {
    Box(
        Modifier
            .size(width = 46.dp, height = 38.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(AppColors.Navy),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "CITS",
                color = Color.White,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.4.sp
            )
            Text("क्राफ्ट इंस्ट्रक्टर", color = Color(0xFFCFE0F0), fontSize = 6.sp)
        }
    }
}

@Composable
fun LoginScreen(vm: AppViewModel) {
    val context = LocalContext.current
    val activity = context as? Activity
    val scope = rememberCoroutineScope()
    val auth = remember { AuthManager(context) }
    val phoneAuth = remember { if (activity != null) PhoneAuth(activity) else null }

    var phoneMode by remember { mutableStateOf(false) }
    var phone by remember { mutableStateOf("") }
    var otp by remember { mutableStateOf("") }
    var otpSent by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var info by remember { mutableStateOf("") }

    fun finishSignIn(user: AppUser) {
        loading = false
        vm.signIn(user)
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(Color.White)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            LogoBadge(R.drawable.dgt_logo, "DGT")
            LogoBadge(R.drawable.iti_logo, "ITI")
            CitsBadge()
            LogoBadge(R.drawable.kaushal_bharat_logo, "Kaushal Bharat")
        }

        Spacer(Modifier.height(20.dp))

        Text(
            "CITS Attendance",
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
            color = AppColors.Navy,
            textAlign = TextAlign.Center
        )
        Spacer(Modifier.height(6.dp))
        Text(
            "Trainee hazri, in/out time aur leave balance",
            fontSize = 12.sp,
            color = AppColors.Grey,
            textAlign = TextAlign.Center
        )

        Spacer(Modifier.height(24.dp))

        if (loading) {
            CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 2.dp)
        } else if (!phoneMode) {
            Button(
                onClick = {
                    error = ""
                    loading = true
                    scope.launch {
                        try {
                            finishSignIn(auth.signIn())
                        } catch (e: AuthManager.SignInCancelled) {
                            loading = false
                            error = "Sign-in cancel ho gaya"
                        } catch (e: Exception) {
                            loading = false
                            error = e.message ?: "Sign-in fail ho gaya"
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AppColors.Navy)
            ) {
                Text("Google se sign in karo", fontSize = 14.sp)
            }

            Spacer(Modifier.height(6.dp))
            TextButton(onClick = {
                error = ""
                info = ""
                phoneMode = true
            }) {
                Text("Mobile number se login karo", fontSize = 13.sp, color = AppColors.Navy)
            }
        } else {
            OutlinedTextField(
                value = phone,
                onValueChange = { input ->
                    phone = input.filter { it.isDigit() }.take(10)
                },
                label = { Text("Mobile number (10 digit)") },
                prefix = { Text("+91 ") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(Modifier.height(10.dp))

            Button(
                onClick = {
                    error = ""
                    info = ""
                    if (phone.length != 10) {
                        error = "10 digit ka mobile number daalo"
                        return@Button
                    }
                    val pa = phoneAuth
                    if (pa == null) {
                        error = "Phone login available nahi hai"
                        return@Button
                    }
                    loading = true
                    pa.sendOtp(
                        phoneE164 = "+91$phone",
                        onCodeSent = {
                            loading = false
                            otpSent = true
                            info = "OTP bhej diya +91$phone par"
                        },
                        onAutoVerified = { user -> finishSignIn(user) },
                        onError = { msg ->
                            loading = false
                            error = msg
                        }
                    )
                },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AppColors.Navy)
            ) {
                Text(if (otpSent) "OTP dobara bhejo" else "OTP bhejo", fontSize = 14.sp)
            }

            if (otpSent) {
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = otp,
                    onValueChange = { input -> otp = input.filter { it.isDigit() }.take(6) },
                    label = { Text("6 digit OTP") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = {
                        error = ""
                        val pa = phoneAuth
                        if (pa == null) {
                            error = "Phone login available nahi hai"
                            return@Button
                        }
                        if (otp.length < 6) {
                            error = "6 digit ka OTP daalo"
                            return@Button
                        }
                        loading = true
                        scope.launch {
                            try {
                                finishSignIn(pa.verifyCode(otp))
                            } catch (e: Exception) {
                                loading = false
                                error = e.message ?: "OTP galat hai"
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AppColors.Green)
                ) {
                    Text("Verify karo aur login", fontSize = 14.sp)
                }
            }

            Spacer(Modifier.height(6.dp))
            TextButton(onClick = {
                error = ""
                info = ""
                otpSent = false
                otp = ""
                phoneAuth?.reset()
                phoneMode = false
            }) {
                Text("Google se login karo", fontSize = 13.sp, color = AppColors.Navy)
            }
        }

        if (info.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            Text(info, color = AppColors.Green, fontSize = 12.sp, textAlign = TextAlign.Center)
        }
        if (error.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            Text(error, color = AppColors.Red, fontSize = 12.sp, textAlign = TextAlign.Center)
        }

        Spacer(Modifier.height(36.dp))
        Text(BUILD_STAMP, fontSize = 10.sp, color = Color(0xFFBFC7D1))
    }
}
