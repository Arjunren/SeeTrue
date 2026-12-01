import { Image, LockKeyhole, Upload as UploadIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { FILE_ACCEPT, MAX_FILE_MB } from '../lib/files'

export function Upload({ onFiles, onSample, sampleLoading }) {
  const picker = useRef(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)

  return (
    <div className="upload-group">
      <div
        className={`dropzone${dragging ? ' dragging' : ''}`}
        onDragEnter={(event) => {
          event.preventDefault()
          if (event.dataTransfer.types.includes('Files')) {
            dragDepth.current++
            setDragging(true)
          }
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (!dragDepth.current) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          dragDepth.current = 0
          setDragging(false)
          onFiles(event.dataTransfer.files)
        }}
      >
        <div className="upload-symbol"><UploadIcon size={22} strokeWidth={1.8} aria-hidden="true" /></div>
        <div className="upload-copy">
          <strong>{dragging ? 'Release to add images' : 'Drop images here'}</strong>
          <span>PNG, JPG or WebP · Up to {MAX_FILE_MB} MB each</span>
        </div>
        <input
          hidden
          ref={picker}
          type="file"
          aria-label="Choose images to process"
          accept={FILE_ACCEPT}
          multiple
          onChange={(event) => {
            onFiles(event.currentTarget.files)
            event.currentTarget.value = ''
          }}
        />
        <button className="button primary choose-button" type="button" onClick={() => picker.current.click()}>
          Choose images
        </button>
      </div>
      <div className="upload-extra">
        <span><LockKeyhole size={14} aria-hidden="true" /> Images stay on your device</span>
        <button type="button" className="text-button" disabled={sampleLoading} onClick={onSample}>
          <Image size={15} aria-hidden="true" /> {sampleLoading ? 'Loading sample…' : 'Try a sample'}
        </button>
      </div>
    </div>
  )
}
