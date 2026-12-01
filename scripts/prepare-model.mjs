import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const directory = new URL('../public/models/', import.meta.url)
const model = new URL('u2netp-309c8469.onnx', directory)
const expected = '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'
const sources = [
  'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
  'https://huggingface.co/edgetools/u2netp/resolve/25dee37ab19c5b6ad64ba6578eba63f1ae07720c/u2netp.onnx',
]

const matches = (bytes) => createHash('sha256').update(bytes).digest('hex') === expected

async function prepareModel() {
  const existing = await readFile(model).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (existing && matches(existing)) return

  for (const source of sources) {
    try {
      const response = await fetch(source, { signal: AbortSignal.timeout(45_000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (!matches(bytes)) throw new Error('Model checksum mismatch')
      await mkdir(directory, { recursive: true })
      await writeFile(model, bytes)
      console.log(`Prepared model at ${fileURLToPath(model)}`)
      return
    } catch (error) {
      console.warn(`Model preparation at ${new URL(source).hostname}: ${error.message}`)
    }
  }

  throw new Error('Could not download the verified U²-Net model. Check your network and retry.')
}

await prepareModel()
