package com.cits.attendance

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale
import java.util.UUID

class AppViewModel(app: Application) : AndroidViewModel(app) {

    val trainees = mutableStateListOf<Trainee>()
    val records = mutableStateListOf<AttendanceRecord>()
    val holidays = mutableStateListOf<Holiday>()

    var settings by mutableStateOf(AppSettings())
        private set

    var user by mutableStateOf<AppUser?>(null)
        private set

    var syncMessage by mutableStateOf("")
        private set

    var busy by mutableStateOf(false)
        private set

    val isSignedIn: Boolean get() = user != null
    val isAdmin: Boolean get() = user?.isAdmin == true

    private val file = File(app.filesDir, "cits_attendance.json")

    init {
        load()
    }

    // ---------------------------------------------------------------- storage

    private fun load() {
        try {
            if (!file.exists()) return
            val root = JSONObject(file.readText())
            val tArr = root.optJSONArray("trainees") ?: JSONArray()
            for (i in 0 until tArr.length()) trainees.add(Trainee.fromJson(tArr.getJSONObject(i)))
            val rArr = root.optJSONArray("attendance") ?: JSONArray()
            for (i in 0 until rArr.length()) records.add(AttendanceRecord.fromJson(rArr.getJSONObject(i)))
            val hArr = root.optJSONArray("holidays") ?: JSONArray()
            for (i in 0 until hArr.length()) holidays.add(Holiday.fromJson(hArr.getJSONObject(i)))
            settings = AppSettings.fromJson(root.optJSONObject("settings"))
            val u = root.optJSONObject("user")
            if (u != null) {
                val saved = AppUser.fromJson(u)
                user = saved.copy(isAdmin = isAdminEmail(saved.email))
            }
        } catch (e: Exception) {
            syncMessage = "Data padhne me dikkat: ${e.message}"
        }
    }

    private fun save() {
        val snapshot = JSONObject().apply {
            put("trainees", JSONArray(trainees.map { it.toJson() }))
            put("attendance", JSONArray(records.map { it.toJson() }))
            put("holidays", JSONArray(holidays.map { it.toJson() }))
            put("settings", settings.toJson())
            put("user", user?.toJson() ?: JSONObject.NULL)
        }.toString()
        viewModelScope.launch(Dispatchers.IO) {
            runCatching { file.writeText(snapshot) }
        }
    }

    // ------------------------------------------------------------------ auth

    fun isAdminEmail(email: String): Boolean =
        settings.adminEmails.split(",")
            .map { it.trim().lowercase(Locale.US) }
            .filter { it.isNotEmpty() }
            .contains(email.trim().lowercase(Locale.US))

    fun signIn(signedIn: AppUser) {
        user = signedIn.copy(isAdmin = isAdminEmail(signedIn.email))
        save()
    }

    fun signOut() {
        user = null
        syncMessage = ""
        save()
    }

    /** Logged-in trainee ka apna record (email se match). */
    fun myTrainee(): Trainee? {
        val email = user?.email ?: return null
        trainees.firstOrNull { it.email.isNotBlank() && it.email.equals(email, true) }
            ?.let { return it }
        val name = user?.name ?: return null
        return trainees.firstOrNull { it.name.equals(name, true) }
    }

    // --------------------------------------------------------------- trainees

    fun addTrainee(name: String, roll: String, batch: String, email: String, mobile: String, leaveDays: Double) {
        val clean = name.trim()
        if (clean.isBlank()) return
        trainees.add(
            Trainee(
                id = UUID.randomUUID().toString(),
                name = clean,
                roll = roll.trim(),
                batch = batch.trim(),
                email = email.trim(),
                mobile = mobile.trim(),
                totalLeaveDays = leaveDays,
            )
        )
        save()
    }

    fun updateTrainee(t: Trainee) {
        val idx = trainees.indexOfFirst { it.id == t.id }
        if (idx >= 0) {
            trainees[idx] = t
            save()
        }
    }

    fun deleteTrainee(id: String) {
        trainees.removeAll { it.id == id }
        records.removeAll { it.traineeId == id }
        save()
    }

    // -------------------------------------------------------------- holidays

    fun holidayFor(date: String): Holiday? = holidays.firstOrNull { it.date == date }

    fun holidayDates(): Set<String> = holidays.map { it.date }.toSet()

    fun addHoliday(date: String, name: String): Boolean {
        if (!Dates.isValidIso(date)) return false
        val cleanName = name.trim().ifBlank { "Holiday" }
        holidays.removeAll { it.date == date }
        holidays.add(Holiday(date, cleanName))
        holidays.sortBy { it.date }
        save()
        return true
    }

    fun removeHoliday(date: String) {
        holidays.removeAll { it.date == date }
        save()
    }

    // ------------------------------------------------------------- attendance

    fun recordFor(traineeId: String, date: String): AttendanceRecord? =
        records.firstOrNull { it.traineeId == traineeId && it.date == date }

    fun markDay(
        traineeId: String,
        date: String,
        status: DayStatus,
        inTime: String? = null,
        outTime: String? = null,
        leaveDays: Double = 0.0,
        source: String = "manual",
    ) {
        val existing = recordFor(traineeId, date)
        val rec = AttendanceRecord(
            id = existing?.id ?: UUID.randomUUID().toString(),
            traineeId = traineeId,
            date = date,
            inTime = inTime,
            outTime = outTime,
            status = status,
            leaveDays = leaveDays,
            source = source,
        )
        if (existing != null) {
            records[records.indexOf(existing)] = rec
        } else {
            records.add(rec)
        }
        save()
    }

    fun clearDay(traineeId: String, date: String) {
        records.removeAll { it.traineeId == traineeId && it.date == date }
        save()
    }

    // ---------------------------------------------------------------- reports

    fun todaySummary(): TodaySummary {
        val today = Dates.todayIso()
        val holiday = holidayFor(today)
        val active = trainees.filter { it.active }
        if (holiday != null) {
            return TodaySummary(total = active.size, isOffDay = true, offReason = holiday.name)
        }
        if (!Dates.isWorkingDay(today, holidayDates())) {
            return TodaySummary(total = active.size, isOffDay = true, offReason = "Weekly off")
        }
        var present = 0
        var leave = 0
        var half = 0
        var absent = 0
        for (t in active) {
            when (recordFor(t.id, today)?.status) {
                DayStatus.PRESENT -> present++
                DayStatus.HALF_DAY -> half++
                DayStatus.LEAVE -> leave++
                DayStatus.ABSENT -> absent++
                null -> absent++
            }
        }
        return TodaySummary(present, absent, leave, half, active.size)
    }

    fun summaries(month: String): List<MonthSummary> {
        val today = Dates.todayIso()
        val upto = if (month == Dates.monthOf(today)) today else "$month-31"
        val hol = holidayDates()
        val working = Dates.workingDays(month, upto, hol)
        val holCount = Dates.holidaysInMonth(month, hol)
        val stdIn = Dates.minutes(settings.standardIn) ?: (9 * 60 + 30)

        return trainees.filter { it.active }.map { t ->
            val recs = records.filter { it.traineeId == t.id && it.date.startsWith(month) }
            val present = recs.count { it.status == DayStatus.PRESENT }
            val half = recs.count { it.status == DayStatus.HALF_DAY }
            val leaveUsed = recs.filter { it.status == DayStatus.LEAVE }.sumOf { it.leaveDays } +
                half * 0.5
            val absent = (working - present - half - leaveUsed).toInt().coerceAtLeast(0)
            val late = recs.count { r ->
                val m = Dates.minutes(r.inTime)
                m != null && m > stdIn
            }
            val ins = recs.mapNotNull { Dates.minutes(it.inTime) }
            val outs = recs.mapNotNull { Dates.minutes(it.outTime) }
            var minutes = 0
            for (r in recs) {
                val i = Dates.minutes(r.inTime)
                val o = Dates.minutes(r.outTime)
                if (i != null && o != null && o > i) minutes += (o - i)
            }
            MonthSummary(
                trainee = t,
                present = present,
                absent = absent,
                halfDays = half,
                leaveUsed = leaveUsed,
                leaveRemaining = (t.totalLeaveDays - leaveUsed).coerceAtLeast(0.0),
                lateCount = late,
                avgIn = if (ins.isEmpty()) "-" else Dates.formatMinutes(ins.sum() / ins.size),
                avgOut = if (outs.isEmpty()) "-" else Dates.formatMinutes(outs.sum() / outs.size),
                totalHours = Math.round(minutes / 60.0 * 10) / 10.0,
                workingDays = working,
                holidays = holCount,
            )
        }
    }

    // ------------------------------------------------------------ screenshot

    data class ImportRow(val punch: AttendanceParser.Punch, val trainee: Trainee?)

    fun matchRows(punches: List<AttendanceParser.Punch>): List<ImportRow> =
        punches.map { p -> ImportRow(p, matchTrainee(p.name)) }

    fun matchTrainee(name: String): Trainee? {
        val key = norm(name)
        if (key.isBlank()) return null
        val active = trainees.filter { it.active }
        active.firstOrNull { norm(it.name) == key }?.let { return it }
        active.firstOrNull { norm(it.name).contains(key) || key.contains(norm(it.name)) }?.let { return it }
        val tokens = key.split(" ").filter { it.length > 2 }
        return active.firstOrNull { t ->
            val n = norm(t.name)
            tokens.isNotEmpty() && tokens.all { n.contains(it) }
        }
    }

    private fun norm(s: String): String =
        s.lowercase(Locale.US).replace(Regex("""[^a-z ]"""), " ").replace(Regex("""\s+"""), " ").trim()

    /** Saves parsed screenshot rows. Returns number of rows saved. */
    fun applyImport(rows: List<ImportRow>, date: String, createMissing: Boolean): Int {
        var saved = 0
        for (row in rows) {
            val trainee = row.trainee ?: if (createMissing) {
                val t = Trainee(
                    id = UUID.randomUUID().toString(),
                    name = row.punch.name,
                    totalLeaveDays = settings.defaultLeaveDays,
                )
                trainees.add(t)
                t
            } else null
            if (trainee == null) continue
            val status = if (row.punch.inTime == null) DayStatus.ABSENT else DayStatus.PRESENT
            markDay(
                traineeId = trainee.id,
                date = date,
                status = status,
                inTime = row.punch.inTime,
                outTime = row.punch.outTime,
                source = "screenshot",
            )
            saved++
        }
        if (saved > 0) save()
        return saved
    }

    // ------------------------------------------------------------------ sync

    fun updateSettings(newSettings: AppSettings) {
        settings = newSettings
        user?.let { user = it.copy(isAdmin = isAdminEmail(it.email)) }
        save()
    }

    fun syncNow() {
        val base = settings.serverUrl.trim().trimEnd('/')
        if (base.isEmpty()) {
            syncMessage = "Pehle Settings me server URL daalo"
            return
        }
        busy = true
        viewModelScope.launch {
            val body = JSONObject().apply {
                put("trainees", JSONArray(trainees.map { it.toJson() }))
                put("attendance", JSONArray(records.map { it.toJson() }))
                put("holidays", JSONArray(holidays.map { it.toJson() }))
                user?.let { put("user", it.toJson()) }
            }.toString()
            val res = withContext(Dispatchers.IO) {
                SyncClient.post("$base/api/sync", settings.authToken, body)
            }
            busy = false
            syncMessage = if (res.code in 200..299) {
                "Sync ho gaya (${records.size} records, ${holidays.size} holidays)"
            } else {
                "Sync fail (code ${res.code}): ${res.body.take(160)}"
            }
        }
    }

    /** Portal (CNDGT) se holidays import. */
    fun importHolidaysFromPortal() {
        val url = settings.portalUrl.trim()
        if (url.isEmpty()) {
            syncMessage = "Settings me portal URL daalo"
            return
        }
        busy = true
        viewModelScope.launch {
            val res = withContext(Dispatchers.IO) { SyncClient.get(url, settings.authToken) }
            busy = false
            if (res.code !in 200..299) {
                syncMessage = "Portal se holidays nahi mile (code ${res.code})"
                return@launch
            }
            val added = runCatching { applyPortalHolidays(res.body) }.getOrElse { e ->
                syncMessage = "Holiday data samajh nahi aaya: ${e.message}"
                return@launch
            }
            syncMessage = "Portal se $added holiday import hui"
        }
    }

    private fun applyPortalHolidays(body: String): Int {
        val trimmed = body.trim()
        val arr = if (trimmed.startsWith("[")) JSONArray(trimmed)
        else JSONObject(trimmed).optJSONArray("holidays") ?: JSONArray()
        var count = 0
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val date = o.optString("date").take(10)
            val name = o.optString("name", "Holiday")
            if (Dates.isValidIso(date) && addHoliday(date, name)) count++
        }
        return count
    }

    /** Portal se attendance import (JSON: {records:[{name,date,in,out}]}). */
    fun importFromPortal() {
        val url = settings.portalUrl.trim()
        if (url.isEmpty()) {
            syncMessage = "Settings me portal URL daalo"
            return
        }
        busy = true
        viewModelScope.launch {
            val res = withContext(Dispatchers.IO) { SyncClient.get(url, settings.authToken) }
            busy = false
            if (res.code !in 200..299) {
                syncMessage = "Portal se data nahi mila (code ${res.code}): ${res.body.take(160)}"
                return@launch
            }
            val count = runCatching { applyPortalJson(res.body) }.getOrElse { e ->
                syncMessage = "Portal data samajh nahi aaya: ${e.message}"
                return@launch
            }
            syncMessage = "Portal se $count record import hue"
        }
    }

    private fun applyPortalJson(body: String): Int {
        val trimmed = body.trim()
        val arr = if (trimmed.startsWith("[")) JSONArray(trimmed)
        else JSONObject(trimmed).optJSONArray("records") ?: JSONArray()
        var count = 0
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val name = o.optString("name")
            val date = o.optString("date").take(10)
            if (name.isBlank() || date.length < 10) continue
            val trainee = matchTrainee(name) ?: continue
            val inT = o.optString("in", "").take(5).ifBlank { null }
            val outT = o.optString("out", "").take(5).ifBlank { null }
            markDay(
                traineeId = trainee.id,
                date = date,
                status = if (inT == null) DayStatus.ABSENT else DayStatus.PRESENT,
                inTime = inT,
                outTime = outT,
                source = "portal",
            )
            count++
        }
        return count
    }
}
