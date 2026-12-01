import { Archive, Check, CircleAlert, Clock3, Download, Images, LoaderCircle, Sparkles, X } from 'lucide-react'
import { downloadBlob, formatSize, outputName } from '../lib/files'
import { Comparison } from './Comparison'

const statuses = {
  ready: { title: 'Ready', Icon: Clock3 },
  waiting: { title: 'Queued', Icon: Clock3 },
  processing: { title: 'Processing', Icon: LoaderCircle },
  error: { title: 'Failed', Icon: CircleAlert },
  done: { title: 'Complete', Icon: Check },
}

function GalleryCard({ item, selected, onSelect, onQueue, onRemove }) {
  const { file, status, thumbnailUrl, sourceUrl, width, height, progress, stage, error } = item
  const { title, Icon } = statuses[status]
  return (
    <article className={`image-card${selected ? ' selected' : ''}`}>
      <button type="button" className="card-thumbnail checkerboard" onClick={onSelect} aria-label={`Preview ${file.name}`} aria-pressed={selected}>
        {status !== 'error' ? <img src={thumbnailUrl || sourceUrl} alt="" loading="lazy" /> : <CircleAlert size={25} aria-hidden="true" />}
      </button>
      <div className="card-body">
        <p className="filename" title={file.name}>{file.name}</p>
        <div className="card-details">
          <span className={`status status-${status}`}><Icon size={13} aria-hidden="true" /> {title}</span>
          <span>{width ? `${width} × ${height}` : formatSize(file.size)}</span>
        </div>
        {status === 'processing' && (
          <div className="item-progress">
            <span>{stage}<span>{progress}%</span></span>
            <progress value={progress} max={100} aria-label={`Processing ${file.name}`} />
          </div>
        )}
        {error && <p className="card-error" role="alert">{error}</p>}
        <div className="card-actions">
          {status === 'done' && (
            <button className="button secondary small" type="button" onClick={() => downloadBlob(null, outputName(file.name), outputUrl)} aria-label={`Download PNG for ${file.name}`}>
              <Download size={15} aria-hidden="true" /> Download PNG
            </button>
          )}
          {(status === 'ready' || status === 'error') && (
            <button className="button secondary small" type="button" onClick={onQueue}>
              <Sparkles size={15} aria-hidden="true" /> {status === 'error' ? 'Retry' : 'Process image'}
            </button>
          )}
          <button type="button" className="icon-button remove-button" onClick={onRemove} aria-label={`Remove ${file.name}`}>
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  )
}

export function Workspace({ workspace, selected, onSelect, autoProcess, onAutoProcess }) {
  const { items, notice, queue, remove, archiveProgress, downloadZip } = workspace
  const complete = items.filter((item) => item.status === 'done').length
  const processable = items.some((item) => item.status === 'ready' || item.status === 'error')
  const inProgress = items.filter((item) => item.status === 'processing' || item.status === 'waiting').length
  const preview = items.find(({ id }) => id === selected) || items.find(({ status }) => status === 'done') || items[0]

  return (
    <section className="workspace-section" id="workspace" tabIndex={-1} aria-labelledby="workspace-title">
      <div className="section-heading">
        <div>
          <h2 id="workspace-title">Your workspace</h2>
          <p>Process and download your cutouts in one place.</p>
        </div>
        <div className="workspace-actions">
          <button className="button secondary" type="button" disabled={!processable} onClick={() => queue()}>
            <Sparkles size={17} aria-hidden="true" /> Process all
          </button>
          <button className="button primary" type="button" disabled={!complete || archiveProgress !== null} onClick={downloadZip}>
            {archiveProgress === null ? <Archive size={17} aria-hidden="true" /> : <LoaderCircle className="spin" size={17} aria-hidden="true" />}
            {archiveProgress === null ? 'Download all as ZIP' : `Creating ZIP · ${archiveProgress}%`}
          </button>
        </div>
      </div>

      <div className="workspace-shell">
        <div className="workspace-toolbar">
          <div className="queue-count" role="status">
            <Images size={17} aria-hidden="true" />
            {items.length} {items.length === 1 ? 'image' : 'images'}
            {complete ? <span>· {complete} complete</span> : null}
            {inProgress ? <span>· {inProgress} in progress</span> : null}
          </div>
          <label className="switch-label">
            <input type="checkbox" checked={autoProcess} onChange={(event) => onAutoProcess(event.target.checked)} />
            <span className="switch" aria-hidden="true" /> Auto-process uploads
          </label>
        </div>
        {notice && <p className="workspace-notice" role="alert"><CircleAlert size={18} aria-hidden="true" /> {notice}</p>}
        {items.length ? (
          <div className="workspace-content">
            <div className="gallery">
              {items.map((item) => (
                <GalleryCard
                  key={item.id}
                  item={item}
                  selected={item.id === preview?.id}
                  onSelect={() => onSelect(item.id)}
                  onQueue={() => queue(item.id)}
                  onRemove={() => remove(item.id)}
                />
              ))}
            </div>
            {preview && (
              <aside className="image-preview" aria-label="Selected image preview">
                <h3 title={preview.file.name}>{preview.file.name}</h3>
                {preview.outputUrl ? (
                  <Comparison key={preview.id} before={preview.sourceUrl} after={preview.outputUrl} name={preview.file.name} width={preview.width} height={preview.height} />
                ) : (
                  <div className="preview-placeholder checkerboard">
                    {preview.status === 'error' ? <CircleAlert size={30} aria-hidden="true" /> : <img src={preview.sourceUrl} alt={`Original ${preview.file.name}`} />}
                  </div>
                )}
              </aside>
            )}
          </div>
        ) : (
          <div className="empty-queue">
            <div className="empty-icon"><Images size={24} strokeWidth={1.65} aria-hidden="true" /></div>
            <div><strong>No images yet</strong><p>Choose images above to start removing backgrounds.</p></div>
          </div>
        )}
      </div>
    </section>
  )
}
