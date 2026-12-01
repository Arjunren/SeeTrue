export const FILE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'
export const MAX_FILES = 16
export const MAX_FILE_MB = 25
export const MAX_PIXELS = 24_000_000
export const MAX_SIDE = 8192

export function validateFile(file) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name)) return 'Choose a PNG, JPG or WebP image.'
  if (!file.size) return 'This file is empty.'
  if (file.size > MAX_FILE_MB * 1024 ** 2) return `Images must be ${MAX_FILE_MB} MB or smaller.`
  return null
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  const mib = bytes / 1024 ** 2
  return mib >= 1 ? `${mib.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
}

export function outputName(original) {
  const stem = original.replace(/\.[^.]*$/, '')
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '')
  return `${Array.from(stem).slice(0, 70).join('') || 'image'}-no-background.png`
}

export function uniqueOutputName(original, used) {
  const name = outputName(original)
  let candidate = name
  let number = 2
  while (used.has(candidate.toLowerCase())) {
    candidate = name.replace(/\.png$/, `-${number++}.png`)
  }
  used.add(candidate.toLowerCase())
  return candidate
}

export function downloadBlob(blob, name, url = URL.createObjectURL(blob)) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  if (!blob) return
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
