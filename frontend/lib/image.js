export function resizeImage(file, size = 256) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Şəkil faylı oxunmadı. Faylın cihazında əlçatan olduğunu yoxla və yenidən seç.'))
        reader.onload = () => {
            if (typeof reader.result !== 'string') {
                reject(new Error('Şəkil faylı oxunmadı. Faylın cihazında əlçatan olduğunu yoxla və yenidən seç.'))
                return
            }

            const image = new Image()
            image.onerror = () => reject(new Error('Fayl şəkil kimi açıla bilmədi. JPEG, PNG və ya WEBP şəkli seç.'))
            image.onload = () => {
                try {
                    if (!image.naturalWidth || !image.naturalHeight) {
                        throw new Error('Fayl şəkil kimi açıla bilmədi. JPEG, PNG və ya WEBP şəkli seç.')
                    }

                    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight)
                    const width = image.naturalWidth * scale
                    const height = image.naturalHeight * scale
                    const canvas = document.createElement('canvas')
                    canvas.width = size
                    canvas.height = size
                    const context = canvas.getContext('2d')
                    if (!context) {
                        throw new Error('Brauzer şəkli emal edə bilmədi. Başqa şəkil seç və yenidən sına.')
                    }

                    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
                    resolve(canvas.toDataURL('image/jpeg', 0.85))
                } catch (err) {
                    reject(err)
                }
            }
            image.src = reader.result
        }
        reader.readAsDataURL(file)
    })
}
