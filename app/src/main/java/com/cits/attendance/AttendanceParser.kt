package com.cits.attendance

import java.util.Locale

/**
 * Turns raw OCR text from a biometric / attendance-app screenshot into
 * name + in-time + out-time rows.
 *
 * Handles the common layouts:
 *   "Ritesh Sayam   IN 09:02   OUT 17:35"
 *   "Ritesh Sayam   09:02   17:35"
 *   "Ritesh Sayam" / "09:02" / "17:35"   (name and times on separate lines)
 *   "Amit Kumar Punch In 09:15 AM Punch Out 06:05 PM"
 */
object AttendanceParser {

    data class Punch(val name: String, val inTime: String?, val outTime: String?, val raw: String)

    data class Result(val date: String?, val punches: List<Punch>)

    private val monthNames = listOf(
        "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"
    )

    private val dateYmd = Regex("""\b(\d{4})-(\d{2})-(\d{2})\b""")
    private val dateDmy = Regex("""\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b""")
    private val dateDMonY = Regex(
        """\b(\d{1,2})[\s\-/]*(""" + monthNames.joinToString("|") + """)\w*[\s\-/]*(\d{2,4})\b""",
        RegexOption.IGNORE_CASE
    )

    private val timeRe = Regex("""\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?\b""")
    private val inToken = Regex("""\b(in|check\s*in|checkin|punch\s*in|punchin|entry|arrival)\b""", RegexOption.IGNORE_CASE)
    private val outToken = Regex("""\b(out|check\s*out|checkout|punch\s*out|punchout|exit|departure)\b""", RegexOption.IGNORE_CASE)

    private val skipWords = Regex(
        """\b(attendance|report|total|present|absent|leave|late|half|hours|worked|date|name|sr|no|emp|employee|id|in\s*time|out\s*time|shift|department|designation|company|page|month|year|summary)\b""",
        RegexOption.IGNORE_CASE
    )

    private class Acc(val display: String) {
        var inT: String? = null
        var outT: String? = null
        var raw: String = ""
    }

    fun parse(text: String, fallbackDate: String?): Result {
        val clean = text.replace('\u00A0', ' ').replace('\t', ' ')
        val date = findDate(clean) ?: fallbackDate
        val lines = clean.split('\n').map { it.trim() }.filter { it.isNotEmpty() }

        val accs = LinkedHashMap<String, Acc>()
        var pendingName: String? = null

        for (line in lines) {
            val firstTime = timeRe.find(line)
            if (firstTime == null) {
                cleanName(line)?.let { pendingName = it }
                continue
            }

            var namePart = line.substring(0, firstTime.range.first)
            namePart = inToken.replace(namePart, " ")
            namePart = outToken.replace(namePart, " ")
            val name = cleanName(namePart) ?: pendingName ?: continue

            val key = name.lowercase(Locale.US)
            val acc = accs.getOrPut(key) { Acc(name) }
            acc.raw = line
            pendingName = name

            val times = timeRe.findAll(line).mapNotNull { normalizeTime(it.value) }.toList()
            if (times.isEmpty()) continue

            val inMatch = inToken.find(line)
            val outMatch = outToken.find(line)
            when {
                inMatch != null && outMatch != null -> {
                    acc.inT = firstTimeAfter(line, inMatch.range.first) ?: times.first()
                    acc.outT = firstTimeAfter(line, outMatch.range.first) ?: times.last()
                }
                inMatch != null -> acc.inT = firstTimeAfter(line, inMatch.range.first) ?: times.first()
                outMatch != null -> acc.outT = firstTimeAfter(line, outMatch.range.first) ?: times.last()
                acc.inT == null && times.size >= 2 -> {
                    // IN/OUT token nahi hai par do time hain: pehla in, doosra out
                    acc.inT = times.first()
                    acc.outT = times.last()
                }
                acc.inT == null -> acc.inT = times.first()
                acc.outT == null -> acc.outT = times.last()
            }
        }

        val punches = accs.values.map { acc ->
            var outT = acc.outT
            val inM = Dates.minutes(acc.inT)
            var outM = Dates.minutes(outT)
            if (inM != null && outM != null && outM <= inM && outM < 12 * 60) {
                outM += 12 * 60
                outT = Dates.formatMinutes(outM)
            }
            Punch(name = acc.display, inTime = acc.inT, outTime = outT, raw = acc.raw)
        }
        return Result(date = date, punches = punches)
    }

    private fun firstTimeAfter(line: String, index: Int): String? {
        if (index >= line.length) return null
        val m = timeRe.find(line.substring(index)) ?: return null
        return normalizeTime(m.value)
    }

    fun normalizeTime(raw: String): String? {
        val m = timeRe.find(raw) ?: return null
        var h = m.groupValues[1].toIntOrNull() ?: return null
        val min = m.groupValues[2].toIntOrNull() ?: return null
        val mer = m.groupValues[3].uppercase(Locale.US)
        if (min > 59) return null
        if (mer == "PM" && h < 12) h += 12
        if (mer == "AM" && h == 12) h = 0
        if (h > 23) return null
        return String.format(Locale.US, "%02d:%02d", h, min)
    }

    fun findDate(text: String): String? {
        dateYmd.find(text)?.let { m ->
            return String.format(
                Locale.US, "%04d-%02d-%02d",
                m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt()
            )
        }
        dateDmy.find(text)?.let { m ->
            val d = m.groupValues[1].toInt()
            val mo = m.groupValues[2].toInt()
            var y = m.groupValues[3].toInt()
            if (y < 100) y += 2000
            if (d in 1..31 && mo in 1..12) {
                return String.format(Locale.US, "%04d-%02d-%02d", y, mo, d)
            }
        }
        dateDMonY.find(text)?.let { m ->
            val d = m.groupValues[1].toInt()
            val mon = monthNames.indexOf(m.groupValues[2].lowercase(Locale.US).take(3)) + 1
            var y = m.groupValues[3].toInt()
            if (y < 100) y += 2000
            if (d in 1..31 && mon in 1..12) {
                return String.format(Locale.US, "%04d-%02d-%02d", y, mon, d)
            }
        }
        return null
    }

    private fun cleanName(raw: String): String? {
        var s = raw.replace(Regex("""[|•·:;*_=]"""), " ")
        s = s.replace(Regex("""\d"""), " ")
        s = s.replace(Regex("""\s+"""), " ").trim()
        if (s.length < 2) return null
        if (!s.any { it.isLetter() }) return null
        if (skipWords.containsMatchIn(s)) return null
        if (s.length > 40) s = s.take(40).trim()
        return s
    }
}
