package com.cits.attendance

import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

enum class DayStatus { PRESENT, ABSENT, LEAVE, HALF_DAY }

data class Trainee(
    val id: String,
    val name: String,
    val roll: String = "",
    val batch: String = "",
    val email: String = "",
    val mobile: String = "",
    val totalLeaveDays: Double = 12.0,
    val active: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("name", name)
        put("roll", roll)
        put("batch", batch)
        put("email", email)
        put("mobile", mobile)
        put("totalLeaveDays", totalLeaveDays)
        put("active", active)
    }

    companion object {
        fun fromJson(o: JSONObject): Trainee = Trainee(
            id = o.optString("id"),
            name = o.optString("name"),
            roll = o.optString("roll", ""),
            batch = o.optString("batch", ""),
            email = o.optString("email", ""),
            mobile = o.optString("mobile", ""),
            totalLeaveDays = o.optDouble("totalLeaveDays", 12.0),
            active = o.optBoolean("active", true),
        )
    }
}

data class AttendanceRecord(
    val id: String,
    val traineeId: String,
    val date: String,
    val inTime: String? = null,
    val outTime: String? = null,
    val status: DayStatus = DayStatus.PRESENT,
    val leaveDays: Double = 0.0,
    val source: String = "manual",
    val note: String = "",
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("traineeId", traineeId)
        put("date", date)
        put("inTime", inTime ?: JSONObject.NULL)
        put("outTime", outTime ?: JSONObject.NULL)
        put("status", status.name)
        put("leaveDays", leaveDays)
        put("source", source)
        put("note", note)
    }

    companion object {
        fun fromJson(o: JSONObject): AttendanceRecord = AttendanceRecord(
            id = o.optString("id"),
            traineeId = o.optString("traineeId"),
            date = o.optString("date"),
            inTime = if (o.isNull("inTime")) null else o.optString("inTime"),
            outTime = if (o.isNull("outTime")) null else o.optString("outTime"),
            status = runCatching { DayStatus.valueOf(o.optString("status", "PRESENT")) }
                .getOrDefault(DayStatus.PRESENT),
            leaveDays = o.optDouble("leaveDays", 0.0),
            source = o.optString("source", "manual"),
            note = o.optString("note", ""),
        )
    }
}

/** CNDGT portal ki holiday list (date = yyyy-MM-dd). */
data class Holiday(val date: String, val name: String) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("date", date)
        put("name", name)
    }

    companion object {
        fun fromJson(o: JSONObject): Holiday =
            Holiday(date = o.optString("date"), name = o.optString("name", "Holiday"))
    }
}

/** Google se signed-in user. */
data class AppUser(
    val email: String,
    val name: String,
    val photoUrl: String = "",
    val isAdmin: Boolean = false,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("email", email)
        put("name", name)
        put("photoUrl", photoUrl)
        put("isAdmin", isAdmin)
    }

    companion object {
        fun fromJson(o: JSONObject): AppUser = AppUser(
            email = o.optString("email"),
            name = o.optString("name"),
            photoUrl = o.optString("photoUrl", ""),
            isAdmin = o.optBoolean("isAdmin", false),
        )
    }
}

data class AppSettings(
    val serverUrl: String = "",
    val authToken: String = "",
    val portalUrl: String = "",
    val standardIn: String = "09:30",
    val standardOut: String = "17:30",
    val defaultLeaveDays: Double = 12.0,
    val adminEmails: String = "riteshsayam2004@gmail.com",
    val fiveDayWeek: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("serverUrl", serverUrl)
        put("authToken", authToken)
        put("portalUrl", portalUrl)
        put("standardIn", standardIn)
        put("standardOut", standardOut)
        put("defaultLeaveDays", defaultLeaveDays)
        put("adminEmails", adminEmails)
        put("fiveDayWeek", fiveDayWeek)
    }

    companion object {
        fun fromJson(o: JSONObject?): AppSettings {
            if (o == null) return AppSettings()
            return AppSettings(
                serverUrl = o.optString("serverUrl", ""),
                authToken = o.optString("authToken", ""),
                portalUrl = o.optString("portalUrl", ""),
                standardIn = o.optString("standardIn", "09:30"),
                standardOut = o.optString("standardOut", "17:30"),
                defaultLeaveDays = o.optDouble("defaultLeaveDays", 12.0),
                adminEmails = o.optString("adminEmails", "riteshsayam2004@gmail.com"),
                fiveDayWeek = o.optBoolean("fiveDayWeek", true),
            )
        }
    }
}

data class MonthSummary(
    val trainee: Trainee,
    val present: Int = 0,
    val absent: Int = 0,
    val halfDays: Int = 0,
    val leaveUsed: Double = 0.0,
    val leaveRemaining: Double = 0.0,
    val lateCount: Int = 0,
    val avgIn: String = "-",
    val avgOut: String = "-",
    val totalHours: Double = 0.0,
    val workingDays: Int = 0,
    val holidays: Int = 0,
)

data class TodaySummary(
    val present: Int = 0,
    val absent: Int = 0,
    val leave: Int = 0,
    val half: Int = 0,
    val total: Int = 0,
    val isOffDay: Boolean = false,
    val offReason: String = "",
)

object Dates {
    private val ist: TimeZone = TimeZone.getTimeZone("Asia/Kolkata")
    private val iso = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = ist }
    private val display = SimpleDateFormat("dd MMM yyyy", Locale.US).apply { timeZone = ist }

    fun todayIso(): String = iso.format(Date())

    fun monthOf(dateIso: String): String = dateIso.take(7)

    fun monthLabel(month: String): String {
        return try {
            val d = iso.parse("$month-01")
            SimpleDateFormat("MMMM yyyy", Locale.US).apply { timeZone = ist }.format(d ?: Date())
        } catch (e: Exception) {
            month
        }
    }

    fun displayDate(dateIso: String): String {
        return try {
            val d = iso.parse(dateIso)
            if (d == null) dateIso else display.format(d)
        } catch (e: Exception) {
            dateIso
        }
    }

    fun shiftMonth(month: String, delta: Int): String {
        val cal = Calendar.getInstance(ist)
        cal.time = iso.parse("$month-01") ?: Date()
        cal.add(Calendar.MONTH, delta)
        return SimpleDateFormat("yyyy-MM", Locale.US).format(cal.time)
    }

    fun isValidIso(dateIso: String): Boolean {
        if (!Regex("""\d{4}-\d{2}-\d{2}""").matches(dateIso)) return false
        val f = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
        return runCatching { f.parse(dateIso) }.getOrNull() != null
    }

    private fun dayOfWeek(dateIso: String): Int {
        val cal = Calendar.getInstance(ist)
        cal.time = iso.parse(dateIso) ?: return Calendar.SUNDAY
        return cal.get(Calendar.DAY_OF_WEEK)
    }

    /**
     * CITS me hafta 5 din ka hai (Mon-Fri). Saturday aur Sunday off,
     * aur CNDGT holiday list ke din bhi working day nahi.
     */
    fun isWorkingDay(dateIso: String, holidays: Set<String>): Boolean {
        if (holidays.contains(dateIso)) return false
        val dow = dayOfWeek(dateIso)
        return dow != Calendar.SUNDAY && dow != Calendar.SATURDAY
    }

    /** from..to (dono inclusive) ke beech working days. Aaj ki date se koi lena-dena nahi. */
    fun countWorkingDays(fromIso: String, toIso: String, holidays: Set<String>): Int {
        if (fromIso > toIso) return 0
        var count = 0
        var key = fromIso
        var guard = 0
        while (key <= toIso && guard < 400) {
            if (isWorkingDay(key, holidays)) count++
            key = nextDay(key)
            guard++
        }
        return count
    }

    private fun nextDay(dateIso: String): String {
        val cal = Calendar.getInstance(ist)
        cal.time = iso.parse(dateIso) ?: return dateIso
        cal.add(Calendar.DAY_OF_MONTH, 1)
        return iso.format(cal.time)
    }

    /** Mahine ke working days, aaj tak (future din count nahi hote). */
    fun workingDays(month: String, uptoIso: String, holidays: Set<String>): Int {
        val cal = Calendar.getInstance(ist)
        cal.time = iso.parse("$month-01") ?: return 0
        val lastDay = cal.getActualMaximum(Calendar.DAY_OF_MONTH)
        val monthEnd = String.format(Locale.US, "%s-%02d", month, lastDay)
        val today = todayIso()
        val end = minOf(monthEnd, uptoIso, today)
        val start = "$month-01"
        if (end < start) return 0
        return countWorkingDays(start, end, holidays)
    }

    fun holidaysInMonth(month: String, holidays: Set<String>): Int =
        holidays.count { it.startsWith(month) }

    fun minutes(hhmm: String?): Int? {
        if (hhmm.isNullOrBlank()) return null
        val parts = hhmm.trim().split(":")
        if (parts.size < 2) return null
        val h = parts[0].toIntOrNull() ?: return null
        val m = parts[1].take(2).toIntOrNull() ?: return null
        return h * 60 + m
    }

    fun formatMinutes(total: Int?): String {
        if (total == null) return "-"
        val h = (total / 60) % 24
        val m = total % 60
        return String.format(Locale.US, "%02d:%02d", h, m)
    }
}
