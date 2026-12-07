const COMPLETED_COLUMN_NAMES = ['tamamlandi', 'completed', 'complete', 'done', 'finished']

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

function isCompletedColumnTitle(title) {
    return COMPLETED_COLUMN_NAMES.includes(normalizeTitle(title))
}

module.exports = { isCompletedColumnTitle }
