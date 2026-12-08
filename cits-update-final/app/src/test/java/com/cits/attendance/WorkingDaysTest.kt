package com.cits.attendance

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WorkingDaysTest {

    private val noHolidays = emptySet<String>()

    // 1 Dec 2026 = Tuesday, 5 Dec = Saturday, 6 Dec = Sunday, 25 Dec = Friday.
    @Test
    fun fiveDayWeekSkipsSaturdayAndSunday() {
        // Tue..Sat => 4 working days (Saturday off)
        assertEquals(4, Dates.countWorkingDays("2026-12-01", "2026-12-05", noHolidays))
        // Tue..Sun => 4 working days (Saturday aur Sunday dono off)
        assertEquals(4, Dates.countWorkingDays("2026-12-01", "2026-12-06", noHolidays))
    }

    @Test
    fun saturdayIsNotWorkingDay() {
        assertFalse(Dates.isWorkingDay("2026-12-05", noHolidays))
    }

    @Test
    fun sundayIsNotWorkingDay() {
        assertFalse(Dates.isWorkingDay("2026-12-06", noHolidays))
    }

    @Test
    fun weekdayIsWorkingDay() {
        assertTrue(Dates.isWorkingDay("2026-12-04", noHolidays))
    }

    @Test
    fun holidayIsNotWorkingDay() {
        val holidays = setOf("2026-12-04")
        assertFalse(Dates.isWorkingDay("2026-12-04", holidays))
        // Tue..Sat me se Friday holiday => 3
        assertEquals(3, Dates.countWorkingDays("2026-12-01", "2026-12-05", holidays))
    }

    @Test
    fun holidayOnWeekendChangesNothing() {
        val holidays = setOf("2026-12-05") // Saturday
        assertEquals(4, Dates.countWorkingDays("2026-12-01", "2026-12-05", holidays))
    }

    @Test
    fun countsHolidaysInMonth() {
        val holidays = setOf("2026-12-04", "2026-12-25", "2027-01-01")
        assertEquals(2, Dates.holidaysInMonth("2026-12", holidays))
    }

    @Test
    fun validatesIsoDate() {
        assertTrue(Dates.isValidIso("2026-12-04"))
        assertFalse(Dates.isValidIso("04-12-2026"))
        assertFalse(Dates.isValidIso("2026-13-01"))
    }
}
