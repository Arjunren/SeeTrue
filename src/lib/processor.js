import RemovalWorker from './remove.worker.js?worker'

export function createProcessor() {
  let worker

  function reset() {
    worker?.terminate()
    worker = undefined
  }

  function run(file, onProgress, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()
      worker ??= new RemovalWorker()
      const currentWorker = worker
      const timeout = setTimeout(() => stop(new Error('Processing timed out. Try again or choose a smaller image.')), 240_000)
      const abort = () => stop(signal.reason)

      function cleanup() {
        clearTimeout(timeout)
        signal.removeEventListener('abort', abort)
        currentWorker.onmessage = null
        currentWorker.onerror = null
        currentWorker.onmessageerror = null
      }

      function stop(error) {
        cleanup()
        reset()
        reject(error)
      }

      currentWorker.onmessage = ({ data }) => {
        if (data.type === 'progress') {
          onProgress(data.value, data.label)
          return
        }
        cleanup()
        if (data.type === 'done') resolve(data)
        else reject(new Error(data.message))
      }
      currentWorker.onerror = currentWorker.onmessageerror = () => {
        stop(new Error('The AI engine stopped. Retry the image or use a smaller file.'))
      }
      signal.addEventListener('abort', abort, { once: true })
      try {
        currentWorker.postMessage(file)
      } catch (error) {
        stop(error)
      }
    })
  }

  return { run, reset }
}
