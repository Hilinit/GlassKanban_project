// Backend ilə danışmaq üçün tək yer.
// İstifadə: const data = await api('/api/workspaces')
//           await api('/api/workspaces', { method: 'POST', body: { name: 'Komanda' } })

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

export function getToken() {
    if (typeof window === 'undefined') return null
    return localStorage.getItem('gk-token')
}

export function saveSession(token) {
    localStorage.setItem('gk-token', token)
}

export function clearSession() {
    localStorage.removeItem('gk-token')
}

function errorGuidance(status, path, serverMessage) {
    if (status === 400) {
        if (path.startsWith('/api/auth/register')) {
            return 'Formadakı məlumatları, e-poçt formatını və şifrə tələblərini yoxlayıb yenidən göndər.'
        }
        return 'Daxil etdiyin məlumatları yoxla, göstərilən sahəni düzəlt və yenidən cəhd et.'
    }
    if (status === 401) {
        if (path.startsWith('/api/auth/login')) {
            return 'E-poçt ünvanını və şifrəni yoxla; şifrəni unutmusansa hesab sahibindən kömək al.'
        }
        return 'Sessiyan bitmiş ola bilər. Yenidən daxil ol və əməliyyatı təkrar et.'
    }
    if (status === 403) {
        if (path.startsWith('/api/comments/')) {
            return 'Şərhi yalnız onu yazan istifadəçi silə bilər.'
        }
        if (path.includes('/progress-messages/')) {
            return 'İcra qeydini yalnız onu yazan şəxs və ya iş sahəsinin sahibi silə bilər.'
        }
        return 'İş sahəsinin sahibindən rolunu və bu əməliyyat üçün icazəni yoxlamasını istə.'
    }
    if (status === 404) {
        if (path.startsWith('/api/tasks/')) {
            return 'Tapşırıq və ya onun məlumatı silinmiş ola bilər. Lövhəni yenilə və tapşırığı siyahıdan yenidən aç.'
        }
        if (path.startsWith('/api/boards/')) {
            return 'Lövhə silinmiş və ya girişin dəyişmiş ola bilər. İş sahəsi səhifəsini yenilə.'
        }
        if (path.startsWith('/api/columns/')) {
            return 'Sütun silinmiş və ya dəyişmiş ola bilər. Lövhəni yenilə və yenidən cəhd et.'
        }
        if (path.startsWith('/api/workspaces/')) {
            return 'İş sahəsi və ya onun məlumatı əlçatan deyil. İş sahələri siyahısını yenilə.'
        }
        return 'Məlumat silinmiş və ya girişin dəyişmiş ola bilər. Səhifəni yenilə və siyahıdan yenidən aç.'
    }
    if (status === 409) {
        if (path.startsWith('/api/auth/register')) {
            return 'Bu e-poçtla hesab mövcuddursa, daxil ol; əks halda başqa e-poçt ünvanı istifadə et.'
        }
        if (serverMessage && serverMessage.includes('dəvət artıq göndərilib')) {
            return 'Üzvlər siyahısını yenilə; dəvət artıq göndərilibsə, göndərilən dəvəti qəbul etməsini gözlə.'
        }
        return 'Məlumat artıq mövcud və ya yenilənmiş ola bilər. Siyahını yenilə, sonra əməliyyatı təkrar et.'
    }
    if (status === 413) {
        return 'Şəkli kiçilt və ya göndərilən məlumatı azalt, sonra yenidən cəhd et.'
    }
    if (status === 429) {
        return 'Bir az gözlə və sorğunu yenidən göndər.'
    }
    if (status >= 500) {
        return 'Serverdə müvəqqəti problem yarandı. Bir az sonra yenidən cəhd et; davam edərsə dəstəyə müraciət et.'
    }
    return ''
}

export async function api(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' }
    const token = getToken()
    if (token) headers.Authorization = 'Bearer ' + token

    let response
    try {
        response = await fetch(API_URL + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined
        })
    } catch {
        throw new Error('API serverə qoşulmaq mümkün olmadı. İnternet bağlantısını və serverin əlçatanlığını yoxla, sonra yenidən cəhd et.')
    }

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
        // Token köhnəlibsə, login səhifəsinə qaytar (login/register sorğuları istisnadır)
        if (response.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/register')) {
            clearSession()
            window.location.href = '/login'
        }
        const message = data && typeof data.error === 'string' ? data.error : 'Sorğunu yerinə yetirmək mümkün olmadı'
        const guidance = (data && typeof data.guidance === 'string' && data.guidance) ||
            errorGuidance(response.status, path, message)
        const error = new Error(guidance && !message.includes(guidance)
            ? `${message}${/[.!?]$/.test(message) ? ' ' : '. '}${guidance}`
            : message)
        error.status = response.status
        error.data = data
        error.guidance = guidance
        throw error
    }
    return data
}
