export const COLUMN_STATUS_OPTIONS = [
    { value: 'Gözləmədə', label: 'Gözləmədə' },
    { value: 'İcra olunur', label: 'İcra olunur' },
    { value: 'Yoxlanılır', label: 'Yoxlanılır' },
    { value: 'Tamamlandı', label: 'Tamamlandı' },
    { value: 'Ləğv olundu', label: 'Ləğv olundu' },
    { value: 'Bloklanıb', label: 'Bloklanıb' }
]

const STATUS_ALIASES = {
    pending: ['gozlemede', 'gozleyir', 'to do', 'todo', 'backlog', 'planned', 'waiting', 'pending'],
    inProgress: ['icra olunur', 'icra edilir', 'in progress', 'doing', 'active', 'underway'],
    review: ['yoxlanilir', 'yoxlama', 'review', 'testing', 'qa'],
    done: ['tamamlandi', 'completed', 'complete', 'done', 'finished'],
    cancelled: ['legv olundu', 'legv edilib', 'cancelled', 'canceled', 'dropped'],
    blocked: ['bloklanib', 'blocked', 'on hold']
}

function normalizeTitle(title) {
    return title
        .toLocaleLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ə/g, 'e')
        .replace(/ı/g, 'i')
        .replace(/\s+/g, ' ')
        .trim()
}

export function getColumnStatus(title) {
    const normalized = normalizeTitle(title)
    return Object.entries(STATUS_ALIASES).find(([, aliases]) => aliases.includes(normalized))?.[0] || 'custom'
}
