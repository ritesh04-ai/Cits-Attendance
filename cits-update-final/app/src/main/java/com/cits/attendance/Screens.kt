package com.cits.attendance

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale

// ------------------------------------------------------------------ widgets

@Composable
private fun StatCard(title: String, value: String, color: Color, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = color.copy(alpha = 0.10f)),
    ) {
        Column(Modifier.padding(12.dp)) {
            Text(title, fontSize = 12.sp, color = color)
            Text(value, fontSize = 24.sp, fontWeight = FontWeight.Bold, color = color)
        }
    }
}

@Composable
private fun StatusPill(status: DayStatus?) {
    val (label, color) = when (status) {
        DayStatus.PRESENT -> "Present" to AppColors.Green
        DayStatus.ABSENT -> "Absent" to AppColors.Red
        DayStatus.LEAVE -> "Leave" to AppColors.Amber
        DayStatus.HALF_DAY -> "Half day" to AppColors.Amber
        null -> "Not marked" to AppColors.Grey
    }
    Box(
        Modifier
            .background(color.copy(alpha = 0.14f), RoundedCornerShape(20.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp)
    ) {
        Text(label, fontSize = 11.sp, color = color, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun MiniStat(label: String, value: String, color: Color, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(value, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = color)
        Text(label, fontSize = 10.sp, color = AppColors.Grey)
    }
}

private fun fmt(d: Double): String =
    if (d % 1.0 == 0.0) d.toInt().toString() else String.format(Locale.US, "%.1f", d)

// ---------------------------------------------------------------- dashboard

@Composable
fun DashboardScreen(vm: AppViewModel, openHolidays: () -> Unit) {
    val today = Dates.todayIso()
    var editing by remember { mutableStateOf<Trainee?>(null) }
    val summary = vm.todaySummary()
    val holiday = vm.holidayFor(today)

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Aaj ki hazri", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
                Text(Dates.displayDate(today), fontSize = 12.sp, color = AppColors.Grey)
            }
            if (vm.isAdmin) {
                TextButton(onClick = openHolidays) { Text("Holidays", fontSize = 12.sp) }
            }
        }

        Text(
            "${vm.user?.name ?: ""}  ${if (vm.isAdmin) "(Admin)" else "(Trainee)"}",
            fontSize = 12.sp, color = AppColors.Grey
        )

        if (holiday != null) {
            Card(
                Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = AppColors.Amber.copy(alpha = 0.12f))
            ) {
                Column(Modifier.padding(12.dp)) {
                    Text("Aaj holiday hai", fontWeight = FontWeight.SemiBold, color = AppColors.Amber, fontSize = 14.sp)
                    Text(holiday.name, fontSize = 12.sp, color = AppColors.Amber)
                    Text("Aaj kisi ki absent nahi lagi.", fontSize = 11.sp, color = AppColors.Grey)
                }
            }
        } else if (summary.isOffDay) {
            Card(
                Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = AppColors.Navy.copy(alpha = 0.08f))
            ) {
                Text(
                    "Aaj ${summary.offReason} hai (CITS me 5 din ka hafta).",
                    Modifier.padding(12.dp), fontSize = 12.sp, color = AppColors.Navy
                )
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatCard("Present", summary.present.toString(), AppColors.Green, Modifier.weight(1f))
                StatCard("Absent", summary.absent.toString(), AppColors.Red, Modifier.weight(1f))
                StatCard("Leave", summary.leave.toString(), AppColors.Amber, Modifier.weight(1f))
            }
        }

        Spacer(Modifier.height(4.dp))

        val visible = if (vm.isAdmin) vm.trainees.filter { it.active } else listOfNotNull(vm.myTrainee())

        if (visible.isEmpty()) {
            Card(Modifier.fillMaxWidth()) {
                Text(
                    if (vm.isAdmin) "Abhi koi trainee add nahi hai. 'Trainees' tab me naam add karo."
                    else "Aapka record admin ne abhi link nahi kiya. Admin se apna email add karwao.",
                    Modifier.padding(14.dp), fontSize = 13.sp
                )
            }
        }

        for (t in visible) {
            val rec = vm.recordFor(t.id, today)
            Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(t.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        val sub = buildString {
                            if (t.roll.isNotBlank()) append("Roll ${t.roll}  ")
                            if (t.batch.isNotBlank()) append("Batch ${t.batch}")
                        }
                        if (sub.isNotBlank()) Text(sub, fontSize = 11.sp, color = AppColors.Grey)
                        Text(
                            "In: ${rec?.inTime ?: "--:--"}   Out: ${rec?.outTime ?: "--:--"}",
                            fontSize = 12.sp, color = AppColors.Navy
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        StatusPill(rec?.status)
                        if (vm.isAdmin) {
                            Spacer(Modifier.height(6.dp))
                            TextButton(onClick = { editing = t }) { Text("Badlo", fontSize = 12.sp) }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(20.dp))
        Text(BUILD_STAMP, fontSize = 10.sp, color = Color.LightGray)
    }

    editing?.let { trainee ->
        DayDialog(vm = vm, trainee = trainee, date = today) { editing = null }
    }
}

@Composable
private fun DayDialog(vm: AppViewModel, trainee: Trainee, date: String, onClose: () -> Unit) {
    val existing = vm.recordFor(trainee.id, date)
    var inTime by remember { mutableStateOf(existing?.inTime ?: "") }
    var outTime by remember { mutableStateOf(existing?.outTime ?: "") }

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(trainee.name, fontSize = 16.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Date: ${Dates.displayDate(date)}", fontSize = 12.sp, color = AppColors.Grey)
                OutlinedTextField(
                    value = inTime, onValueChange = { inTime = it },
                    label = { Text("In time (HH:mm)") }, singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = outTime, onValueChange = { outTime = it },
                    label = { Text("Out time (HH:mm)") }, singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedButton(onClick = {
                        vm.markDay(trainee.id, date, DayStatus.LEAVE, leaveDays = 1.0)
                        onClose()
                    }) { Text("Full leave", fontSize = 12.sp) }
                    OutlinedButton(onClick = {
                        vm.markDay(trainee.id, date, DayStatus.HALF_DAY, leaveDays = 0.5)
                        onClose()
                    }) { Text("Half day", fontSize = 12.sp) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedButton(onClick = {
                        vm.markDay(trainee.id, date, DayStatus.ABSENT)
                        onClose()
                    }) { Text("Absent", fontSize = 12.sp) }
                    OutlinedButton(onClick = {
                        vm.clearDay(trainee.id, date)
                        onClose()
                    }) { Text("Clear", fontSize = 12.sp) }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                val inT = inTime.trim().ifBlank { null }
                val outT = outTime.trim().ifBlank { null }
                vm.markDay(
                    traineeId = trainee.id,
                    date = date,
                    status = if (inT == null) DayStatus.ABSENT else DayStatus.PRESENT,
                    inTime = inT,
                    outTime = outT,
                )
                onClose()
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Band karo") } }
    )
}

// ----------------------------------------------------------------- trainees

@Composable
fun TraineesScreen(vm: AppViewModel) {
    var showAdd by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Trainee?>(null) }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(onClick = { showAdd = true }, containerColor = AppColors.Navy) {
                Icon(Icons.Filled.Add, contentDescription = "Add", tint = Color.White)
            }
        }
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().padding(14.dp)) {
            Text("Trainees", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
            Text("${vm.trainees.size} total", fontSize = 12.sp, color = AppColors.Grey)
            Spacer(Modifier.height(10.dp))
            if (vm.trainees.isEmpty()) {
                Text("FAB dabakar pehla trainee add karo.", fontSize = 13.sp, color = AppColors.Grey)
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(vm.trainees) { t ->
                    Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(t.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                Text(
                                    listOfNotNull(
                                        t.roll.takeIf { it.isNotBlank() }?.let { "Roll $it" },
                                        t.batch.takeIf { it.isNotBlank() }?.let { "Batch $it" },
                                        "Leave ${fmt(t.totalLeaveDays)} din"
                                    ).joinToString("  "),
                                    fontSize = 11.sp, color = AppColors.Grey
                                )
                                if (t.email.isNotBlank()) {
                                    Text(t.email, fontSize = 11.sp, color = AppColors.Navy)
                                }
                            }
                            TextButton(onClick = { editing = t }) { Text("Edit", fontSize = 12.sp) }
                        }
                    }
                }
            }
        }
    }

    if (showAdd) {
        TraineeDialog(
            title = "Naya trainee",
            initial = null,
            onSave = { name, roll, batch, email, mobile, leave ->
                vm.addTrainee(name, roll, batch, email, mobile, leave)
                showAdd = false
            },
            onDelete = null,
            onClose = { showAdd = false }
        )
    }

    editing?.let { t ->
        TraineeDialog(
            title = "Trainee edit",
            initial = t,
            onSave = { name, roll, batch, email, mobile, leave ->
                vm.updateTrainee(
                    t.copy(name = name, roll = roll, batch = batch, email = email, mobile = mobile, totalLeaveDays = leave)
                )
                editing = null
            },
            onDelete = {
                vm.deleteTrainee(t.id)
                editing = null
            },
            onClose = { editing = null }
        )
    }
}

@Composable
private fun TraineeDialog(
    title: String,
    initial: Trainee?,
    onSave: (String, String, String, String, String, Double) -> Unit,
    onDelete: (() -> Unit)?,
    onClose: () -> Unit,
) {
    var name by remember { mutableStateOf(initial?.name ?: "") }
    var roll by remember { mutableStateOf(initial?.roll ?: "") }
    var batch by remember { mutableStateOf(initial?.batch ?: "") }
    var email by remember { mutableStateOf(initial?.email ?: "") }
    var mobile by remember { mutableStateOf(initial?.mobile ?: "") }
    var leave by remember { mutableStateOf((initial?.totalLeaveDays ?: 12.0).toString()) }

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(title, fontSize = 16.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Naam") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(roll, { roll = it }, label = { Text("Roll no") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(mobile, { mobile = it }, label = { Text("Mobile (10 digit)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(batch, { batch = it }, label = { Text("Batch / Trade") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    email, { email = it },
                    label = { Text("Google email (optional)") },
                    singleLine = true, modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    leave, { leave = it },
                    label = { Text("Saal me total leave (din)") }, singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                if (onDelete != null) {
                    TextButton(onClick = onDelete) { Text("Trainee delete karo", color = AppColors.Red, fontSize = 12.sp) }
                }
            }
        },
        confirmButton = {
            Button(onClick = { onSave(name, roll, batch, email, mobile, leave.toDoubleOrNull() ?: 12.0) }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } }
    )
}

// ------------------------------------------------------------------- import

@Composable
fun ImportScreen(vm: AppViewModel) {
    val context = LocalContext.current
    val ocr = remember { OcrReader() }
    var busy by remember { mutableStateOf(false) }
    var ocrText by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf("") }
    var createMissing by remember { mutableStateOf(true) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true
        error = null
        message = ""
        ocrText = null
        ocr.recognize(context, uri) { text, err ->
            busy = false
            if (text == null) {
                error = err ?: "Screenshot padha nahi gaya"
            } else {
                ocrText = text
            }
        }
    }

    val parsed = remember(ocrText) {
        ocrText?.let { AttendanceParser.parse(it, Dates.todayIso()) }
    }
    val rows = remember(parsed, vm.trainees.size) {
        parsed?.punches?.let { vm.matchRows(it) } ?: emptyList()
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text("Screenshot se attendance", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
        Text(
            "Biometric / attendance app ka screenshot chuno — app khud naam, in-time aur out-time padh lega.",
            fontSize = 12.sp, color = AppColors.Grey
        )

        Button(onClick = { launcher.launch("image/*") }, modifier = Modifier.fillMaxWidth()) {
            Text("Screenshot chuno")
        }

        if (busy) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text("Screenshot padha ja raha hai...", fontSize = 12.sp)
            }
        }

        error?.let { Text(it, color = AppColors.Red, fontSize = 12.sp) }
        if (message.isNotBlank()) Text(message, color = AppColors.Green, fontSize = 12.sp)

        if (parsed != null) {
            val date = parsed.date ?: Dates.todayIso()
            Text("Date: ${Dates.displayDate(date)}", fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            if (vm.holidayFor(date) != null) {
                Text("Ye din holiday hai: ${vm.holidayFor(date)?.name}", fontSize = 11.sp, color = AppColors.Amber)
            }
            Text("${rows.size} row mile", fontSize = 12.sp, color = AppColors.Grey)

            for (row in rows) {
                Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(row.punch.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text(
                            "In: ${row.punch.inTime ?: "--:--"}   Out: ${row.punch.outTime ?: "--:--"}",
                            fontSize = 12.sp, color = AppColors.Navy
                        )
                        Text(
                            row.trainee?.let { "Match: ${it.name}" } ?: "Naya trainee banega",
                            fontSize = 11.sp,
                            color = if (row.trainee != null) AppColors.Green else AppColors.Amber
                        )
                    }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Naye naam ko trainee bana do", fontSize = 12.sp, modifier = Modifier.weight(1f))
                Switch(checked = createMissing, onCheckedChange = { createMissing = it })
            }

            Button(
                onClick = {
                    val saved = vm.applyImport(rows, date, createMissing)
                    message = "$saved row ki attendance save ho gayi"
                },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Attendance save karo") }

            HorizontalDivider()
            Text("OCR text", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = AppColors.Grey)
            Text(ocrText ?: "", fontSize = 10.sp, color = Color.DarkGray)
        }
        Spacer(Modifier.height(20.dp))
    }
}

// ------------------------------------------------------------------- report

@Composable
fun ReportScreen(vm: AppViewModel) {
    var month by remember { mutableStateOf(Dates.monthOf(Dates.todayIso())) }
    val all = remember(month, vm.records.size, vm.trainees.size, vm.holidays.size, vm.settings) {
        vm.summaries(month)
    }
    val list = if (vm.isAdmin) all else all.filter { it.trainee.id == vm.myTrainee()?.id }

    Column(Modifier.fillMaxSize().padding(14.dp)) {
        Text("Monthly report", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
        Row(
            Modifier.fillMaxWidth().padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            OutlinedButton(onClick = { month = Dates.shiftMonth(month, -1) }) { Text("<") }
            Text(Dates.monthLabel(month), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            OutlinedButton(onClick = { month = Dates.shiftMonth(month, 1) }) { Text(">") }
        }

        if (list.isEmpty()) {
            Text(
                if (vm.isAdmin) "Koi trainee nahi hai." else "Aapka record admin ne link nahi kiya.",
                fontSize = 13.sp, color = AppColors.Grey
            )
        }

        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list) { s ->
                Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(s.trainee.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Spacer(Modifier.height(6.dp))
                        Row(Modifier.fillMaxWidth()) {
                            MiniStat("Present", s.present.toString(), AppColors.Green, Modifier.weight(1f))
                            MiniStat("Absent", s.absent.toString(), AppColors.Red, Modifier.weight(1f))
                            MiniStat("Half", s.halfDays.toString(), AppColors.Amber, Modifier.weight(1f))
                            MiniStat("Late", s.lateCount.toString(), AppColors.Navy, Modifier.weight(1f))
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "Leave: ${fmt(s.leaveUsed)} liye, ${fmt(s.leaveRemaining)} bache (total ${fmt(s.trainee.totalLeaveDays)})",
                            fontSize = 12.sp, color = Color.DarkGray
                        )
                        Text(
                            "Avg in ${s.avgIn}   Avg out ${s.avgOut}   Total ${s.totalHours} hrs",
                            fontSize = 12.sp, color = Color.DarkGray
                        )
                        Text(
                            "Working days: ${s.workingDays}   Holidays: ${s.holidays}",
                            fontSize = 11.sp, color = AppColors.Grey
                        )
                    }
                }
            }
        }
    }
}

// ----------------------------------------------------------------- holidays

@Composable
fun HolidaysScreen(vm: AppViewModel, onBack: () -> Unit) {
    var showAdd by remember { mutableStateOf(false) }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(onClick = { showAdd = true }, containerColor = AppColors.Navy) {
                Icon(Icons.Filled.Add, contentDescription = "Add holiday", tint = Color.White)
            }
        }
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onBack) { Text("< Wapas", fontSize = 12.sp) }
                Text("CNDGT holidays", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)
            }
            Text(
                "In dinon me kisi ki absent nahi lagti aur working days me count nahi hote.",
                fontSize = 11.sp, color = AppColors.Grey
            )
            Spacer(Modifier.height(10.dp))

            if (vm.holidays.isEmpty()) {
                Text("Abhi koi holiday add nahi hai.", fontSize = 13.sp, color = AppColors.Grey)
            }

            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(vm.holidays) { h ->
                    Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(h.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                Text(Dates.displayDate(h.date), fontSize = 11.sp, color = AppColors.Grey)
                            }
                            TextButton(onClick = { vm.removeHoliday(h.date) }) {
                                Text("Hatao", fontSize = 12.sp, color = AppColors.Red)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAdd) {
        var date by remember { mutableStateOf(Dates.todayIso()) }
        var name by remember { mutableStateOf("") }
        var err by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text("Holiday add karo", fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        date, { date = it },
                        label = { Text("Date (YYYY-MM-DD)") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        name, { name = it },
                        label = { Text("Holiday ka naam") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (err.isNotBlank()) Text(err, color = AppColors.Red, fontSize = 12.sp)
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (vm.addHoliday(date.trim(), name)) {
                        showAdd = false
                    } else {
                        err = "Date YYYY-MM-DD format me daalo"
                    }
                }) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text("Cancel") } }
        )
    }
}

// ----------------------------------------------------------------- settings

@Composable
fun SettingsScreen(vm: AppViewModel, openHolidays: () -> Unit) {
    var serverUrl by remember { mutableStateOf(vm.settings.serverUrl) }
    var token by remember { mutableStateOf(vm.settings.authToken) }
    var portalUrl by remember { mutableStateOf(vm.settings.portalUrl) }
    var stdIn by remember { mutableStateOf(vm.settings.standardIn) }
    var stdOut by remember { mutableStateOf(vm.settings.standardOut) }
    var leaveDays by remember { mutableStateOf(vm.settings.defaultLeaveDays.toString()) }
    var admins by remember { mutableStateOf(vm.settings.adminEmails) }
    var saved by remember { mutableStateOf("") }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text("Settings", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AppColors.Navy)

        Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
            Column(Modifier.padding(12.dp)) {
                Text(vm.user?.name ?: "", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Text(vm.user?.email ?: "", fontSize = 12.sp, color = AppColors.Grey)
                Text(
                    if (vm.isAdmin) "Role: Admin" else "Role: Trainee",
                    fontSize = 12.sp, color = if (vm.isAdmin) AppColors.Green else AppColors.Navy
                )
                Spacer(Modifier.height(6.dp))
                TextButton(onClick = { vm.signOut() }) {
                    Text("Sign out", fontSize = 12.sp, color = AppColors.Red)
                }
            }
        }

        if (vm.isAdmin) {
            OutlinedButton(onClick = openHolidays, modifier = Modifier.fillMaxWidth()) {
                Text("CNDGT holidays manage karo", fontSize = 13.sp)
            }
        }

        OutlinedTextField(
            serverUrl, { serverUrl = it },
            label = { Text("Server URL (sync)") },
            placeholder = { Text("https://mera-server.onrender.com") },
            singleLine = true, modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            token, { token = it },
            label = { Text("Server token") }, singleLine = true, modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            portalUrl, { portalUrl = it },
            label = { Text("Portal (CNDGT) JSON URL") },
            placeholder = { Text("https://portal/attendance.json") },
            singleLine = true, modifier = Modifier.fillMaxWidth()
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                stdIn, { stdIn = it }, label = { Text("Office in") },
                singleLine = true, modifier = Modifier.weight(1f)
            )
            OutlinedTextField(
                stdOut, { stdOut = it }, label = { Text("Office out") },
                singleLine = true, modifier = Modifier.weight(1f)
            )
        }
        OutlinedTextField(
            leaveDays, { leaveDays = it },
            label = { Text("Default leave (din/saal)") }, singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        if (vm.isAdmin) {
            OutlinedTextField(
                admins, { admins = it },
                label = { Text("Admin emails (comma se alag)") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        Button(
            onClick = {
                vm.updateSettings(
                    AppSettings(
                        serverUrl = serverUrl.trim(),
                        authToken = token.trim(),
                        portalUrl = portalUrl.trim(),
                        standardIn = stdIn.trim(),
                        standardOut = stdOut.trim(),
                        defaultLeaveDays = leaveDays.toDoubleOrNull() ?: 12.0,
                        adminEmails = if (vm.isAdmin) admins.trim() else vm.settings.adminEmails,
                        fiveDayWeek = true,
                    )
                )
                saved = "Settings save ho gayi"
            },
            modifier = Modifier.fillMaxWidth()
        ) { Text("Settings save karo") }

        if (saved.isNotBlank()) Text(saved, fontSize = 12.sp, color = AppColors.Green)

        HorizontalDivider()

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { vm.syncNow() }, modifier = Modifier.weight(1f), enabled = !vm.busy) {
                Text("Cloud sync", fontSize = 13.sp)
            }
            Button(onClick = { vm.importFromPortal() }, modifier = Modifier.weight(1f), enabled = !vm.busy) {
                Text("Portal import", fontSize = 13.sp)
            }
        }
        if (vm.isAdmin) {
            OutlinedButton(
                onClick = { vm.importHolidaysFromPortal() },
                modifier = Modifier.fillMaxWidth(), enabled = !vm.busy
            ) { Text("Portal se holidays laao", fontSize = 13.sp) }
        }

        if (vm.busy) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text("Kaam chal raha hai...", fontSize = 12.sp)
            }
        }
        if (vm.syncMessage.isNotBlank()) {
            Text(vm.syncMessage, fontSize = 12.sp, color = Color.DarkGray)
        }

        HorizontalDivider()
        Text("App $BUILD_STAMP", fontSize = 11.sp, color = AppColors.Grey)
        Text("Working days: Mon-Fri (5 din), Sunday/Saturday off + CNDGT holidays.", fontSize = 11.sp, color = AppColors.Grey)
        Spacer(Modifier.height(20.dp))
    }
}
