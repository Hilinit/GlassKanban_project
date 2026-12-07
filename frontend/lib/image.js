export function resizeImage(file, size = 256) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Şəkil oxunmadı'))
        reader.onload = () => {
            if (typeof reader.result !== 'string') {
                reject(new Error('Şəkil oxunmadı'))
                return
            }

            const image = new Image()
            image.onerror = () => reject(new Error('Bu fayl şəkil deyil'))
            image.onload = () => {
                try {
                    if (!image.naturalWidth || !image.naturalHeight) {
                        throw new Error('Bu fayl şəkil deyil')
                    }

                    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight)
                    const width = image.naturalWidth * scale
                    const height = image.naturalHeight * scale
                    const canvas = document.createElement('canvas')
                    canvas.width = size
                    canvas.height = size
                    const context = canvas.getContext('2d')
                    if (!context) throw new Error('Şəkil emal edilə bilmədi')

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
