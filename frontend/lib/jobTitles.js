export function formatJobTitles(jobTitles, legacyJobTitle = '') {
    const titles = Array.isArray(jobTitles) ? jobTitles : (legacyJobTitle ? [legacyJobTitle] : [])
    return titles.filter(Boolean).join(', ')
}
