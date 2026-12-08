import {
    calculateEndDateFromWorkdays,
    getWorkingPeriodSummary,
    MAX_WORKDAY_DURATION
} from '@/lib/workdays'

export function getBoardStartDate(dependencyIds, boards, fallbackDate) {
    if (!dependencyIds.length) return fallbackDate

    const predecessors = dependencyIds.map(id => boards.find(board => board.id === id))
    if (predecessors.some(board => !board || !board.due_date)) return ''
    return predecessors.reduce(
        (latestDate, board) => board.due_date > latestDate ? board.due_date : latestDate,
        predecessors[0].due_date
    )
}

export function calculateBoardSchedule(boards, {
    fallbackStartDate,
    dependencyOverrides = new Map(),
    dueDateOverrides = new Map()
}) {
    const boardsById = new Map(boards.map(board => [board.id, board]))
    const positionById = new Map(boards.map((board, index) => [board.id, index]))
    const scheduledById = new Map()
    const visiting = new Set()

    function scheduleBoard(boardId) {
        if (scheduledById.has(boardId)) return scheduledById.get(boardId)
        if (visiting.has(boardId)) throw new Error('Lövhələr arasında dövrü asılılıq yaratmaq olmaz')

        const board = boardsById.get(boardId)
        if (!board) throw new Error('Asılı lövhə tapılmadı. Siyahını yenilə və yenidən cəhd et.')
        visiting.add(boardId)

        const dependencyIds = dependencyOverrides.has(boardId)
            ? dependencyOverrides.get(boardId)
            : (board.depends_on_board_ids || [])
        const position = positionById.get(boardId)
        const predecessorIds = dependencyIds.length
            ? dependencyIds
            : (position > 0 ? [boards[position - 1].id] : [])
        const predecessors = predecessorIds.map(scheduleBoard)
        const startDate = predecessors.length
            ? predecessors.reduce(
                (latestDate, predecessor) => predecessor.due_date > latestDate ? predecessor.due_date : latestDate,
                predecessors[0].due_date
            )
            : (fallbackStartDate || board.start_date || board.created_date)
        if (!startDate) {
            throw new Error(`"${board.title}" lövhəsinin başlama tarixini hesablamaq mümkün olmadı`)
        }

        const dueDateOverride = dueDateOverrides.get(boardId)
        let durationWorkdays
        let dueDate
        if (dueDateOverride) {
            const period = getWorkingPeriodSummary(startDate, dueDateOverride)
            if (!period || period.workdays < 1) {
                throw new Error(`"${board.title}" lövhəsinin son tarixi başlama tarixindən sonra olmalıdır`)
            }
            durationWorkdays = period.workdays
            dueDate = dueDateOverride
        } else {
            durationWorkdays = Number(board.duration_workdays)
            if (!Number.isInteger(durationWorkdays) || durationWorkdays < 1 || durationWorkdays > MAX_WORKDAY_DURATION) {
                durationWorkdays = getWorkingPeriodSummary(startDate, board.due_date)?.workdays
            }
            if (!Number.isInteger(durationWorkdays) || durationWorkdays < 1 || durationWorkdays > MAX_WORKDAY_DURATION) {
                throw new Error(`"${board.title}" lövhəsinin iş günü müddətini hesablamaq üçün son tarixini təyin et`)
            }

            dueDate = calculateEndDateFromWorkdays(startDate, durationWorkdays)
            if (!dueDate) throw new Error(`"${board.title}" lövhəsinin yeni son tarixini hesablamaq mümkün olmadı`)
        }

        const scheduled = {
            ...board,
            start_date: startDate,
            due_date: dueDate,
            duration_workdays: durationWorkdays,
            depends_on_board_ids: dependencyIds
        }
        visiting.delete(boardId)
        scheduledById.set(boardId, scheduled)
        return scheduled
    }

    return boards.map(board => scheduleBoard(board.id))
}
