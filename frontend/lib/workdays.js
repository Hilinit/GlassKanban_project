const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_WORKDAY_DURATION = 10000

const AZ_HIJRI_DATE_FORMATTER = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura', {
    timeZone: 'UTC',
    month: 'numeric',
    day: 'numeric'
})
const AZ_HOLIDAY_CACHE = new Map()
const AZ_NON_WORKING_CACHE = new Map()

function getAzerbaijanHolidayDates(year) {
    if (AZ_HOLIDAY_CACHE.has(year)) return AZ_HOLIDAY_CACHE.get(year)

    const dates = new Set([
        `${year}-01-01`,
        `${year}-01-02`,
        `${year}-03-08`,
        ...[20, 21, 22, 23, 24].map(day => `${year}-03-${day}`),
        `${year}-05-09`,
        `${year}-05-28`,
        `${year}-06-15`,
        `${year}-06-26`,
        `${year}-11-08`,
        `${year}-11-09`,
        `${year}-12-31`
    ])

    const yearEnd = Date.UTC(year + 1, 0, 1)
    for (let timestamp = Date.UTC(year, 0, 1); timestamp < yearEnd; timestamp += DAY_MS) {
        const date = new Date(timestamp)
        const parts = AZ_HIJRI_DATE_FORMATTER.formatToParts(date)
        const month = Number(parts.find(part => part.type === 'month').value)
        const day = Number(parts.find(part => part.type === 'day').value)
        if ((month === 10 && day <= 2) || (month === 12 && day >= 10 && day <= 11)) {
            dates.add(date.toISOString().slice(0, 10))
        }
    }

    AZ_HOLIDAY_CACHE.set(year, dates)
    return dates
}

function addCalendarDays(dateText, days) {
    const date = new Date(`${dateText}T00:00:00.000Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

function getAzerbaijanNonWorkingDates(year) {
    if (AZ_NON_WORKING_CACHE.has(year)) return AZ_NON_WORKING_CACHE.get(year)

    const previousYearHolidays = getAzerbaijanHolidayDates(year - 1)
    const currentYearHolidays = getAzerbaijanHolidayDates(year)
    const allHolidays = new Set([
        ...previousYearHolidays,
        ...currentYearHolidays,
        ...getAzerbaijanHolidayDates(year + 1)
    ])
    const dates = new Set(currentYearHolidays)
    const observedDates = new Set()

    for (const holiday of [...previousYearHolidays, ...currentYearHolidays].sort()) {
        const weekday = new Date(`${holiday}T00:00:00.000Z`).getUTCDay()
        if (weekday !== 0 && weekday !== 6) continue

        let observedDate = addCalendarDays(holiday, 1)
        while (observedDate) {
            const observedWeekday = new Date(`${observedDate}T00:00:00.000Z`).getUTCDay()
            if (
                observedWeekday !== 0 &&
                observedWeekday !== 6 &&
                !allHolidays.has(observedDate) &&
                !observedDates.has(observedDate)
            ) {
                observedDates.add(observedDate)
                if (observedDate.startsWith(`${year}-`)) dates.add(observedDate)
                break
            }
            observedDate = addCalendarDays(observedDate, 1)
        }
    }

    AZ_NON_WORKING_CACHE.set(year, dates)
    return dates
}

function isAzerbaijanWorkingDay(date) {
    const weekday = date.getUTCDay()
    if (weekday === 0 || weekday === 6) return false

    const dateText = date.toISOString().slice(0, 10)
    return !getAzerbaijanNonWorkingDates(date.getUTCFullYear()).has(dateText)
}

function formatCalendarDuration(startDate, endDate) {
    const start = new Date(`${startDate}T00:00:00.000Z`)
    const end = new Date(`${endDate}T00:00:00.000Z`)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return ''

    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12
        + end.getUTCMonth() - start.getUTCMonth()
    const monthStart = new Date(start)
    monthStart.setUTCDate(1)
    monthStart.setUTCMonth(monthStart.getUTCMonth() + months)
    const lastDayOfMonth = new Date(Date.UTC(
        monthStart.getUTCFullYear(),
        monthStart.getUTCMonth() + 1,
        0
    )).getUTCDate()
    monthStart.setUTCDate(Math.min(start.getUTCDate(), lastDayOfMonth))

    if (monthStart > end) {
        months--
        monthStart.setUTCDate(1)
        monthStart.setUTCMonth(monthStart.getUTCMonth() - 1)
        const previousMonthLastDay = new Date(Date.UTC(
            monthStart.getUTCFullYear(),
            monthStart.getUTCMonth() + 1,
            0
        )).getUTCDate()
        monthStart.setUTCDate(Math.min(start.getUTCDate(), previousMonthLastDay))
    }

    const days = (end.getTime() - monthStart.getTime()) / DAY_MS
    if (months === 0) return `${days} gün`
    return days ? `${months} ay ${days} gün` : `${months} ay`
}

export function calculateEndDateFromWorkdays(startDate, workdays) {
    const duration = Number(workdays)
    if (!startDate || !Number.isInteger(duration) || duration < 1 || duration > MAX_WORKDAY_DURATION) return ''

    const date = new Date(`${startDate}T00:00:00.000Z`)
    if (Number.isNaN(date.getTime())) return ''

    let remainingWorkdays = duration
    while (remainingWorkdays > 0) {
        date.setUTCDate(date.getUTCDate() + 1)
        if (Number.isNaN(date.getTime())) return ''
        if (isAzerbaijanWorkingDay(date)) remainingWorkdays--
    }

    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

export function getWorkingPeriodSummary(startDate, endDate) {
    if (!startDate || !endDate) return null

    const start = new Date(`${String(startDate).slice(0, 10)}T00:00:00.000Z`)
    const end = new Date(`${String(endDate).slice(0, 10)}T00:00:00.000Z`)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return null

    const calendarDays = (end.getTime() - start.getTime()) / DAY_MS
    let workdays = 0
    for (let day = 1; day <= calendarDays; day++) {
        const date = new Date(start)
        date.setUTCDate(date.getUTCDate() + day)
        if (isAzerbaijanWorkingDay(date)) workdays++
    }

    return {
        workdays,
        nonWorkingDays: calendarDays - workdays,
        calendarDays,
        calendarDuration: formatCalendarDuration(startDate, endDate)
    }
}

export function formatWorkdayEstimate(startDate, value) {
    const workdays = Number(value)
    if (!Number.isInteger(workdays) || workdays < 1 || workdays > MAX_WORKDAY_DURATION) return ''

    const workWeeks = Math.floor(workdays / 5)
    const remainingWorkdays = workdays % 5
    const durationInWeeks = workWeeks
        ? `${workWeeks} iş həftəsi${remainingWorkdays ? ` ${remainingWorkdays} iş günü` : ''}`
        : `${workdays} iş günü`
    if (!startDate) {
        return `${workdays} iş günü (${durationInWeeks}). Bitmə tarixi və ay hesabı üçün başlama tarixini seç.`
    }

    const endDate = calculateEndDateFromWorkdays(startDate, workdays)
    if (!endDate) return ''

    const summary = getWorkingPeriodSummary(startDate, endDate)
    if (!summary) return ''

    return `${workdays} iş günü + ${summary.nonWorkingDays} qeyri-iş günü = ${summary.calendarDays} təqvim günü (${summary.calendarDuration}; ${durationInWeeks}).`
}

export function formatWorkingPeriod(startDate, endDate) {
    const summary = getWorkingPeriodSummary(startDate, endDate)
    if (!summary) return ''

    return `${summary.workdays} iş günü + ${summary.nonWorkingDays} qeyri-iş günü = ${summary.calendarDays} təqvim günü (${summary.calendarDuration}).`
}
