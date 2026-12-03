package com.cits.attendance

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel

enum class Tab(val label: String, val adminOnly: Boolean, val icon: ImageVector) {
    TODAY("Aaj", false, Icons.Filled.Home),
    TRAINEES("Trainees", true, Icons.Filled.Person),
    IMPORT("Screenshot", true, Icons.Filled.Add),
    REPORT("Report", false, Icons.Filled.DateRange),
    SETTINGS("Settings", false, Icons.Filled.Settings),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = AppColors.Navy,
                    secondary = AppColors.Green,
                    background = AppColors.Bg,
                    surface = Color.White,
                )
            ) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    AppRoot()
                }
            }
        }
    }
}

@Composable
fun AppRoot() {
    val vm: AppViewModel = viewModel()
    if (!vm.isSignedIn) {
        LoginScreen(vm)
    } else {
        MainShell(vm)
    }
}

@Composable
private fun MainShell(vm: AppViewModel) {
    var tab by remember { mutableIntStateOf(0) }
    var showHolidays by remember { mutableStateOf(false) }

    val tabs = remember(vm.isAdmin) { Tab.values().filter { !it.adminOnly || vm.isAdmin } }

    Scaffold(
        bottomBar = {
            NavigationBar {
                tabs.forEach { t ->
                    NavigationBarItem(
                        selected = tab == tabs.indexOf(t) && !showHolidays,
                        onClick = {
                            tab = tabs.indexOf(t)
                            showHolidays = false
                        },
                        icon = { Icon(t.icon, contentDescription = t.label) },
                        label = { Text(t.label, fontSize = 10.sp) },
                    )
                }
            }
        }
    ) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            if (showHolidays) {
                HolidaysScreen(vm) { showHolidays = false }
            } else {
                when (tabs.getOrNull(tab) ?: Tab.TODAY) {
                    Tab.TODAY -> DashboardScreen(vm, openHolidays = { showHolidays = true })
                    Tab.TRAINEES -> TraineesScreen(vm)
                    Tab.IMPORT -> ImportScreen(vm)
                    Tab.REPORT -> ReportScreen(vm)
                    Tab.SETTINGS -> SettingsScreen(vm, openHolidays = { showHolidays = true })
                }
            }
        }
    }
}
