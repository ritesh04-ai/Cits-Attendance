package com.cits.attendance

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AttendanceParserTest {

    @Test
    fun parsesInOutTokensOnOneLine() {
        val text = """
            Attendance Report
            01-Dec-2026
            Ritesh Sayam   IN 09:02   OUT 17:35
            Amit Kumar     IN 09:15   OUT 18:05
        """.trimIndent()

        val result = AttendanceParser.parse(text, null)

        assertEquals("2026-12-01", result.date)
        assertEquals(2, result.punches.size)
        assertEquals("Ritesh Sayam", result.punches[0].name)
        assertEquals("09:02", result.punches[0].inTime)
        assertEquals("17:35", result.punches[0].outTime)
        assertEquals("Amit Kumar", result.punches[1].name)
        assertEquals("09:15", result.punches[1].inTime)
        assertEquals("18:05", result.punches[1].outTime)
    }

    @Test
    fun parsesTwoTimesWithoutTokens() {
        val text = "01/12/2026\nRitesh Sayam   09:02   17:35"

        val result = AttendanceParser.parse(text, null)

        assertEquals("2026-12-01", result.date)
        assertEquals(1, result.punches.size)
        assertEquals("Ritesh Sayam", result.punches[0].name)
        assertEquals("09:02", result.punches[0].inTime)
        assertEquals("17:35", result.punches[0].outTime)
    }

    @Test
    fun parsesNameAndTimesOnSeparateLines() {
        val text = "01-12-2026\nRitesh Sayam\n09:02\n17:35\nAmit Kumar\n09:20\n17:50"

        val result = AttendanceParser.parse(text, null)

        assertEquals(2, result.punches.size)
        val ritesh = result.punches.first { it.name == "Ritesh Sayam" }
        assertEquals("09:02", ritesh.inTime)
        assertEquals("17:35", ritesh.outTime)
        val amit = result.punches.first { it.name == "Amit Kumar" }
        assertEquals("09:20", amit.inTime)
        assertEquals("17:50", amit.outTime)
    }

    @Test
    fun parsesAmPmAndFixesOutBeforeIn() {
        val text = "02 Dec 2026\nAmit Kumar Punch In 09:15 AM Punch Out 06:05 PM"

        val result = AttendanceParser.parse(text, null)

        assertEquals("2026-12-02", result.date)
        assertEquals(1, result.punches.size)
        assertEquals("09:15", result.punches[0].inTime)
        assertEquals("18:05", result.punches[0].outTime)
    }

    @Test
    fun onlyInPunchLeavesOutNull() {
        val text = "03-12-2026\nSunil Verma  IN 09:40"

        val result = AttendanceParser.parse(text, null)

        assertEquals(1, result.punches.size)
        assertEquals("09:40", result.punches[0].inTime)
        assertEquals(null, result.punches[0].outTime)
    }

    @Test
    fun skipsHeaderWordsAndKeepsFallbackDate() {
        val text = "Attendance Report\nSr No  Name  In Time  Out Time\nRitesh Sayam 09:05 17:40"

        val result = AttendanceParser.parse(text, "2026-12-03")

        assertEquals("2026-12-03", result.date)
        assertTrue(result.punches.isNotEmpty())
        assertEquals("Ritesh Sayam", result.punches[0].name)
        assertEquals("09:05", result.punches[0].inTime)
        assertEquals("17:40", result.punches[0].outTime)
    }

    @Test
    fun normalizesTimes() {
        assertEquals("09:02", AttendanceParser.normalizeTime("9:02"))
        assertEquals("00:15", AttendanceParser.normalizeTime("12:15 AM"))
        assertEquals("13:05", AttendanceParser.normalizeTime("1:05 PM"))
        assertEquals("23:59", AttendanceParser.normalizeTime("23:59:10"))
        assertEquals(null, AttendanceParser.normalizeTime("99:99"))
    }

    @Test
    fun readsCommonDateFormats() {
        assertEquals("2026-12-01", AttendanceParser.findDate("Date 01/12/2026"))
        assertEquals("2026-12-01", AttendanceParser.findDate("2026-12-01"))
        assertEquals("2026-12-01", AttendanceParser.findDate("01 Dec 2026"))
        assertNotNull(AttendanceParser.findDate("1-12-26"))
    }
}
