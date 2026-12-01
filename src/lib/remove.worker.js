import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { MAX_PIXELS, MAX_SIDE } from './files'

const SIDE = 320
const PIXELS = SIDE * SIDE
const MEAN = [0.485, 0.456, 0.406]
const DEVIATION = [0.229, 0.224, 0.225]
const MODEL = `${import.meta.env.BASE_URL}models/u2netp-309c8469.onnx`
const MODEL_BYTES = 4_574_861

// One worker keeps inference off the UI thread and avoids cross-origin isolation requirements.
env.wasm.numThreads = 1
let session

async function fetchAsset(url, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response
}

async function downloadModel(progress, signal) {
  const response = await fetchAsset(MODEL, signal)
  const reader = response.body?.getReader()
  if (!reader) return new Uint8Array(await response.arrayBuffer())

  const bytes = new Uint8Array(MODEL_BYTES)
  let loaded = 0
  let previous = 10
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes.set(value, loaded)
    loaded += value.length
    const percent = Math.floor(10 + 33 * loaded / MODEL_BYTES)
    if (percent > previous) progress(percent, 'Downloading AI model')
    previous = percent
  }
  if (loaded !== MODEL_BYTES) throw new Error('Incomplete model download')
  progress(44, 'Preparing AI engine')
  return bytes
}

async function getSession(progress) {
  if (session) return session
  progress(10, 'Downloading AI model')
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)])
  let model
  try {
    const [bytes, wasm] = await Promise.all([
      downloadModel(progress, signal),
      fetchAsset(wasmUrl, signal).then((response) => response.arrayBuffer()),
    ])
    model = bytes
    env.wasm.wasmBinary = wasm
  } catch {
    controller.abort()
    throw new Error('The AI model or engine could not load. Check your connection and retry.')
  }
  progress(46, 'Starting AI model')
  try {
    session = await InferenceSession.create(model, { executionProviders: ['wasm'] })
  } finally {
    env.wasm.wasmBinary = undefined
  }
  return session
}

async function decode(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const signature = String.fromCharCode(...header)
  const png = signature.startsWith('\x89PNG\r\n\x1a\n')
  const jpeg = signature.startsWith('\xff\xd8\xff')
  const webp = signature.startsWith('RIFF') && signature.slice(8) === 'WEBP'
  if (!(png || jpeg || webp)) throw new Error('This file is not a valid PNG, JPG or WebP image.')
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('This image could not be read. It may be damaged.')
  }
}

async function cutout(file, progress) {
  progress(5, 'Opening image')
  const bitmap = await decode(file)
  const { width, height } = bitmap
  try {
    if (width * height > MAX_PIXELS || Math.max(width, height) > MAX_SIDE) {
      throw new Error('Choose an image up to 24 megapixels and 8192 px on either side.')
    }

    const canvas = new OffscreenCanvas(SIDE, SIDE)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, SIDE, SIDE)
    context.drawImage(bitmap, 0, 0, SIDE, SIDE)
    const pixels = context.getImageData(0, 0, SIDE, SIDE).data
    let maximum = 1
    for (let i = 0; i < pixels.length; i += 4) {
      maximum = Math.max(maximum, pixels[i], pixels[i + 1], pixels[i + 2])
    }
    const input = new Float32Array(3 * PIXELS)
    for (let channel = 0; channel < 3; channel++) {
      for (let i = 0; i < PIXELS; i++) {
        input[channel * PIXELS + i] = (pixels[4 * i + channel] / maximum - MEAN[channel]) / DEVIATION[channel]
      }
    }

    const model = await getSession(progress)
    progress(55, 'Finding the subject')
    const tensor = new Tensor('float32', input, [1, 3, SIDE, SIDE])
    const outputName = model.outputNames[0]
    const [inputName] = model.inputNames
    let mask
    try {
      const outputs = await model.run({ [inputName]: tensor }, [outputName])
      try {
        const values = outputs[outputName].data
        let min = Infinity
        let max = -Infinity
        for (const value of values) {
          min = Math.min(min, value)
          max = Math.max(max, value)
        }
        if (max <= min || !Number.isFinite(max - min)) {
          throw new Error('No clear subject was detected in this image.')
        }
        mask = context.createImageData(SIDE, SIDE)
        for (let i = 0; i < PIXELS; i++) {
          const shade = (values[i] - min) / (max - min)
          // Remove faint background noise while retaining partial edge transparency.
          mask.data[4 * i + 3] = 255 * (shade - 0.08) / 0.84
        }
      } finally {
        outputs[outputName].dispose()
      }
    } finally {
      tensor.dispose()
    }

    progress(82, 'Applying transparency')
    context.putImageData(mask, 0, 0)
    const output = new OffscreenCanvas(width, height)
    const outputContext = output.getContext('2d')
    outputContext.drawImage(bitmap, 0, 0)
    bitmap.close()
    outputContext.globalCompositeOperation = 'destination-in'
    outputContext.imageSmoothingQuality = 'high'
    outputContext.drawImage(canvas, 0, 0, width, height)

    progress(94, 'Encoding PNG')
    const blob = await output.convertToBlob({ type: 'image/png' })
    const scale = Math.min(1, 256 / Math.max(width, height))
    const preview = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    const previewContext = preview.getContext('2d')
    previewContext.imageSmoothingQuality = 'high'
    previewContext.drawImage(output, 0, 0, preview.width, preview.height)
    const thumbnail = await preview.convertToBlob({ type: 'image/png' })
    return { blob, thumbnail, width, height }
  } finally {
    bitmap.close()
  }
}

self.onmessage = async ({ data: file }) => {
  try {
    const progress = (value, label) => self.postMessage({ type: 'progress', value, label })
    const result = await cutout(file, progress)
    self.postMessage({ type: 'done', ...result })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    self.postMessage({
      type: 'error',
      message: /^(This|Choose|No clear|The AI model)/.test(message)
        ? message
        : 'Processing failed. Retry the image, or try a smaller one if the issue continues.',
    })
  }
}
