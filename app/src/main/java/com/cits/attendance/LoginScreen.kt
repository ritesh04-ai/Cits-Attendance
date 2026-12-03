package com.cits.attendance

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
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

const val BUILD_STAMP = "v1.1 build 2026-12-03"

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
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("CITS Attendance", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Trainees ki hazri, in/out time aur leave balance",
                    fontSize = 13.sp, color = AppColors.Grey, textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(24.dp))

                if (loading) {
                    CircularProgressIndicator(Modifier.padding(8.dp))
                } else {
                    Button(
                        onClick = {
                            error = ""
                            loading = true
                            scope.launch {
                                try {
                                    val signed = auth.signIn()
                                    vm.signIn(signed)
                                } catch (e: AuthManager.SignInCancelled) {
                                    error = "Sign-in cancel ho gaya"
                                } catch (e: Exception) {
                                    error = e.message ?: "Sign-in fail ho gaya"
                                } finally {
                                    loading = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Google se sign in karo")
                    }
                }

                if (error.isNotBlank()) {
                    Spacer(Modifier.height(12.dp))
                    Text(error, color = AppColors.Red, fontSize = 12.sp, textAlign = TextAlign.Center)
                }

                Spacer(Modifier.height(18.dp))
                Text(
                    "Admin: ${vm.settings.adminEmails}",
                    fontSize = 11.sp, color = AppColors.Grey, textAlign = TextAlign.Center
                )
            }
        }
        Spacer(Modifier.height(16.dp))
        Text(BUILD_STAMP, fontSize = 10.sp, color = Color.LightGray)
    }
}
