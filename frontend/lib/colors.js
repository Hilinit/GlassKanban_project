// Board arxa fonları (seçim brauzerdə saxlanılır) və ana səhifədəki board rəngləri

const DEFAULT_IMAGE = "linear-gradient(rgba(11, 12, 16, 0.45), rgba(11, 12, 16, 0.80)), url('https://i.pinimg.com/736x/8c/38/8a/8c388a72a9bfee0124e8603407aeed5a.jpg')"

export const BOARD_BACKGROUNDS = [
    { id: 'default', label: 'Standart', css: DEFAULT_IMAGE, preview: '#1b1d27' },
    { id: 'night', label: 'Gecə', css: 'linear-gradient(135deg, #0f172a, #1e1b4b 55%, #312e81)', preview: 'linear-gradient(135deg, #0f172a, #312e81)' },
    { id: 'ocean', label: 'Okean', css: 'linear-gradient(135deg, #082f49, #0c4a6e 50%, #115e59)', preview: 'linear-gradient(135deg, #082f49, #115e59)' },
    { id: 'forest', label: 'Meşə', css: 'linear-gradient(135deg, #052e16, #14532d 55%, #365314)', preview: 'linear-gradient(135deg, #052e16, #365314)' },
    { id: 'sunset', label: 'Qürub', css: 'linear-gradient(135deg, #431407, #7c2d12 50%, #581c87)', preview: 'linear-gradient(135deg, #431407, #581c87)' },
    { id: 'violet', label: 'Bənövşəyi', css: 'linear-gradient(135deg, #2e1065, #4c1d95 50%, #831843)', preview: 'linear-gradient(135deg, #2e1065, #831843)' },
    { id: 'aurora', label: 'Şimal işıqları', css: 'linear-gradient(135deg, #042f2e, #115e59 45%, #312e81)', preview: 'linear-gradient(135deg, #042f2e, #312e81)' },
    { id: 'rose', label: 'Qızılgül', css: 'linear-gradient(135deg, #4c0519, #9d174d 55%, #4a044e)', preview: 'linear-gradient(135deg, #4c0519, #9d174d)' },
    { id: 'lavender', label: 'Lavanda', css: 'linear-gradient(135deg, #312e81, #6d28d9 55%, #9d174d)', preview: 'linear-gradient(135deg, #312e81, #6d28d9)' },
    { id: 'ember', label: 'Köz', css: 'linear-gradient(135deg, #292524, #9a3412 55%, #b45309)', preview: 'linear-gradient(135deg, #292524, #9a3412)' },
    { id: 'ice', label: 'Buz', css: 'linear-gradient(135deg, #0c4a6e, #155e75 50%, #475569)', preview: 'linear-gradient(135deg, #0c4a6e, #475569)' },
    { id: 'ruby', label: 'Yaqut', css: 'linear-gradient(135deg, #450a0a, #991b1b 55%, #7f1d1d)', preview: 'linear-gradient(135deg, #450a0a, #991b1b)' }
]

const BOARD_ACCENTS = [
    { color: '#8b5cf6', soft: 'rgba(139, 92, 246, 0.18)', glow: 'rgba(139, 92, 246, 0.22)' },
    { color: '#f97316', soft: 'rgba(249, 115, 22, 0.18)', glow: 'rgba(249, 115, 22, 0.2)' },
    { color: '#22c55e', soft: 'rgba(34, 197, 94, 0.17)', glow: 'rgba(34, 197, 94, 0.19)' },
    { color: '#06b6d4', soft: 'rgba(6, 182, 212, 0.17)', glow: 'rgba(6, 182, 212, 0.2)' },
    { color: '#ec4899', soft: 'rgba(236, 72, 153, 0.17)', glow: 'rgba(236, 72, 153, 0.2)' },
    { color: '#eab308', soft: 'rgba(234, 179, 8, 0.17)', glow: 'rgba(234, 179, 8, 0.19)' },
    { color: '#14b8a6', soft: 'rgba(20, 184, 166, 0.17)', glow: 'rgba(20, 184, 166, 0.19)' },
    { color: '#f43f5e', soft: 'rgba(244, 63, 94, 0.17)', glow: 'rgba(244, 63, 94, 0.2)' },
    { color: '#3b82f6', soft: 'rgba(59, 130, 246, 0.17)', glow: 'rgba(59, 130, 246, 0.2)' },
    { color: '#a3e635', soft: 'rgba(163, 230, 53, 0.16)', glow: 'rgba(163, 230, 53, 0.18)' },
    { color: '#d946ef', soft: 'rgba(217, 70, 239, 0.17)', glow: 'rgba(217, 70, 239, 0.2)' },
    { color: '#fb7185', soft: 'rgba(251, 113, 133, 0.17)', glow: 'rgba(251, 113, 133, 0.2)' }
]

// Board ID-si palitranı sabit seçir; eyni board hər yerdə eyni rəngdə qalır.
export function boardAccent(id) {
    const boardNumber = Number(id)
    const index = Number.isFinite(boardNumber) ? (Math.max(1, Math.trunc(boardNumber)) - 1) % BOARD_ACCENTS.length : 0
    return BOARD_ACCENTS[index]
}
