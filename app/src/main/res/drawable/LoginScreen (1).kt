package com.cits.attendance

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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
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

const val BUILD_STAMP = "v1.3 build 2026-12-04"

/** Logo tile - har logo ek halke box me, taaki row saaf lage. */
@Composable
private fun LogoBadge(resId: Int, label: String, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(width = 58.dp, height = 46.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(Color(0xFFF4F7FA)),
        contentAlignment = Alignment.Center
    ) {
        Image(
            painter = painterResource(id = resId),
            contentDescription = label,
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(width = 48.dp, height = 38.dp)
        )
    }
}

/** CITS ka monogram badge (official logo file milne par res/drawable se replace kar sakte hain). */
@Composable
private fun CitsBadge() {
    Box(
        Modifier
            .size(width = 58.dp, height = 46.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(AppColors.Navy),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "CITS",
                color = Color.White,
                fontSize = 13.sp,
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
    val scope = rememberCoroutineScope()
    val auth = remember { AuthManager(context) }
    var error by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }

    Column(
        Modifier
            .fillMaxSize()
            .background(Color.White)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // DGT | ITI | CITS | Kaushal Bharat
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            LogoBadge(R.drawable.dgt_logo, "DGT")
            LogoBadge(R.drawable.iti_logo, "ITI")
            CitsBadge()
            LogoBadge(R.drawable.kaushal_bharat_logo, "Kaushal Bharat")
        }

        Spacer(Modifier.height(28.dp))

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

        Spacer(Modifier.height(40.dp))

        if (loading) {
            CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 2.dp)
        } else {
            Button(
                onClick = {
                    error = ""
                    loading = true
                    scope.launch {
                        try {
                            vm.signIn(auth.signIn())
                        } catch (e: AuthManager.SignInCancelled) {
                            error = "Sign-in cancel ho gaya"
                        } catch (e: Exception) {
                            error = e.message ?: "Sign-in fail ho gaya"
                        } finally {
                            loading = false
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AppColors.Navy)
            ) {
                Text("Google se sign in karo", fontSize = 14.sp)
            }
        }

        if (error.isNotBlank()) {
            Spacer(Modifier.height(14.dp))
            Text(error, color = AppColors.Red, fontSize = 12.sp, textAlign = TextAlign.Center)
        }

        Spacer(Modifier.height(48.dp))
        Text(BUILD_STAMP, fontSize = 10.sp, color = Color(0xFFBFC7D1))
    }
}
