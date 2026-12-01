import { useEffect, useRef, useState } from 'react'
import { createProcessor } from './processor'
import { downloadBlob, MAX_FILES, uniqueOutputName, validateFile } from './files'

export function useWorkspace() {
  const [items, setItems] = useState([])
  const [notice, setNotice] = useState('')
  const [archiveProgress, setArchiveProgress] = useState(null)
  const itemsRef = useRef([])
  const active = useRef(null)
  const mounted = useRef(false)
  const processor = useRef(null)
  const archiving = useRef(false)
  const urls = useRef(new Set())

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      active.current?.controller.abort()
      processor.current?.reset()
      urls.current.forEach((url) => URL.revokeObjectURL(url))
      urls.current.clear()
    }
  }, [])

  function trackUrl(blob) {
    const url = URL.createObjectURL(blob)
    urls.current.add(url)
    return url
  }

  function releaseUrl(url) {
    if (!url || !urls.current.delete(url)) return
    URL.revokeObjectURL(url)
  }

  function change(next) {
    itemsRef.current = next
    setItems(next)
  }

  function updateItem(id, update) {
    const current = itemsRef.current
    if (current.some((item) => item.id === id)) {
      change(current.map((item) => item.id === id ? { ...item, ...update } : item))
    }
  }

  async function drain() {
    if (active.current || !mounted.current) return
    processor.current ??= createProcessor()
    try {
      let next = itemsRef.current.find(({ status }) => status === 'waiting')
      while (next && mounted.current) {
        const { id, file } = next
        const controller = new AbortController()
        active.current = { id, controller }
        updateItem(id, { status: 'processing', error: '', progress: 0, stage: 'Opening image' })
        try {
          const result = await processor.current.run(file, (progress, stage) => {
            updateItem(id, { progress, stage })
          }, controller.signal)
          if (!controller.signal.aborted) {
            updateItem(id, {
              status: 'done',
              blob: result.blob,
              outputUrl: trackUrl(result.blob),
              thumbnailUrl: trackUrl(result.thumbnail),
              width: result.width,
              height: result.height,
            })
          }
        } catch (error) {
          if (!controller.signal.aborted) updateItem(id, { status: 'error', error: error.message })
        }
        next = itemsRef.current.find(({ status }) => status === 'waiting')
      }
    } finally {
      active.current = null
    }
  }

  function queue(id) {
    const next = itemsRef.current.map((item) => (
      (!id || item.id === id) && (item.status === 'ready' || item.status === 'error')
        ? { ...item, status: 'waiting', error: '' }
        : item
    ))
    change(next)
    void drain()
  }

  function addFiles(files, autoProcess) {
    const next = [...itemsRef.current]
    const errors = []
    const accepted = []
    for (const file of files) {
      const validation = validateFile(file)
      if (validation) {
        errors.push(`${file.name || 'Unnamed file'}: ${validation}`)
        continue
      }
      if (next.length >= MAX_FILES) {
        errors.push(`The queue holds up to ${MAX_FILES} images. Remove an image to add more.`)
        break
      }
      const item = {
        id: crypto.randomUUID(),
        file,
        sourceUrl: trackUrl(file),
        status: autoProcess ? 'waiting' : 'ready',
      }
      next.push(item)
      accepted.push(item.id)
    }
    change(next)
    setNotice(errors.length > 1 ? `${errors[0]} (${errors.length - 1} more files skipped.)` : (errors[0] || ''))
    if (autoProcess && accepted.length) void drain()
    return accepted[0]
  }

  function remove(id) {
    const current = itemsRef.current.find((item) => item.id === id)
    if (!current) return
    change(itemsRef.current.filter((item) => item.id !== id))
    if (active.current?.id === id) active.current.controller.abort()
    releaseUrl(current.sourceUrl)
    releaseUrl(current.outputUrl)
    releaseUrl(current.thumbnailUrl)
  }

  async function downloadZip() {
    const completed = itemsRef.current.filter(({ status }) => status === 'done')
    if (archiving.current || !completed.length) return
    archiving.current = true
    setArchiveProgress(0)
    setNotice('')
    try {
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      const used = new Set()
      for (const { file, blob } of completed) zip.file(uniqueOutputName(file.name, used), blob)
      const archive = await zip.generateAsync(
        { type: 'blob', compression: 'STORE', streamFiles: true },
        ({ percent }) => setArchiveProgress(Math.floor(percent)),
      )
      downloadBlob(archive, 'see-true-cutouts.zip')
    } catch {
      setNotice('The ZIP could not be created. Try a smaller batch or download the PNGs individually.')
    } finally {
      archiving.current = false
      setArchiveProgress(null)
    }
  }

  return { items, notice, setNotice, addFiles, queue, remove, downloadZip, archiveProgress }
}
