import { GitFork, Layers, Moon, ScanLine, ShieldCheck, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Comparison } from './components/Comparison'
import { Upload } from './components/Upload'
import { Workspace } from './components/Workspace'
import { useWorkspace } from './lib/useWorkspace'

const SAMPLE = '/demo-headphones.jpg'
const PROFILE = 'https://github.com/Arjunren'
const FEATURES = [
  { Icon: ShieldCheck, title: 'Private by design', description: 'Processing happens in your browser. Your images stay on your device.' },
  { Icon: ScanLine, title: 'Full-resolution cutouts', description: 'Download transparent PNGs with the same pixel dimensions as your original images.' },
  { Icon: Layers, title: 'Built for batches', description: 'Add a set of images, process them together and save the finished cutouts in one ZIP.' },
]

function Brand() {
  return <a className="brand" href="#top" aria-label="Unframe home"><img src="/mark.svg" alt="" width={38} height={38} /> Unframe<span>.</span></a>
}

function initialTheme() {
  try {
    const saved = localStorage.getItem('unframe-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // Browser settings can block storage.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [theme, setTheme] = useState(initialTheme)
  const [autoProcess, setAutoProcess] = useState(true)
  const [sampleLoading, setSampleLoading] = useState(false)
  const [selected, setSelected] = useState(null)
  const samplePending = useRef(false)
  const workspace = useWorkspace()

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#1b1e16' : '#f7f6f0'
    try {
      localStorage.setItem('unframe-theme', theme)
    } catch {
      // Theme selection still works for this page.
    }
  }, [theme])

  function showWorkspace() {
    const section = document.getElementById('workspace')
    section.focus({ preventScroll: true })
    section.scrollIntoView({ block: 'start' })
  }

  function addFiles(files, process = autoProcess) {
    if (!files.length) return
    const next = workspace.addFiles(files, process)
    if (next) setSelected(next)
    showWorkspace()
  }

  async function trySample() {
    if (samplePending.current) return
    samplePending.current = true
    setSampleLoading(true)
    try {
      const response = await fetch(SAMPLE)
      if (!response.ok) throw new Error('Sample unavailable')
      addFiles([new File([await response.blob()], 'studio-headphones.jpg', { type: 'image/jpeg' })], true)
    } catch {
      workspace.setNotice('The sample could not load. Retry or choose an image from your device.')
      showWorkspace()
    } finally {
      samplePending.current = false
      setSampleLoading(false)
    }
  }

  return (
    <div className="site" id="top">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="container header-inner">
          <Brand />
          <nav aria-label="Main navigation"><a href="#workspace">Workspace</a><a href="#features">Features</a></nav>
          <button type="button" className="icon-button theme-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main className="container" id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Remove Image Backgrounds <em>in Seconds.</em></h1>
            <p className="hero-description">Turn any photo into a clean, transparent cutout. Process one image or a whole batch, right in your browser.</p>
            <Upload onFiles={addFiles} onSample={trySample} sampleLoading={sampleLoading} />
          </div>
          <div className="hero-demo">
            <Comparison before={SAMPLE} after="/demo-cutout.webp" name="orange studio headphones" sample />
          </div>
        </section>

        <Workspace workspace={workspace} selected={selected} onSelect={setSelected} autoProcess={autoProcess} onAutoProcess={setAutoProcess} />

        <section id="features" className="features" aria-labelledby="features-title">
          <h2 id="features-title">What Unframe can do</h2>
          <div className="feature-grid">
            {FEATURES.map(({ Icon, title, description }) => (
              <article key={title} className="feature-card">
                <div className="feature-icon"><Icon size={22} strokeWidth={1.85} aria-hidden="true" /></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <Brand />
          <p>Created by <strong>Arjunren Von</strong></p>
          <a className="github-link" href={PROFILE} target="_blank" rel="noreferrer"><GitFork size={18} aria-hidden="true" /> GitHub</a>
        </div>
      </footer>
    </div>
  )
}
