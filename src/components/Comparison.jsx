import { ArrowLeftRight, MoveHorizontal } from 'lucide-react'
import { useState } from 'react'

export function Comparison({ before, after, name, sample = false, width, height }) {
  const [comparing, setComparing] = useState(sample)
  const [position, setPosition] = useState(50)

  return (
    <figure className={`comparison-frame${sample ? ' sample-frame' : ''}`}>
      <div
        className={`comparison checkerboard${sample ? '' : ' result-stage'}`}
        style={{ '--split': `${position}%`, '--image-ratio': sample ? undefined : width / height }}
      >
        <img className={`comparison-image${comparing ? ' after-image' : ''}`} src={after} alt={`Background removed from ${name}`} draggable="false" />
        {comparing && (
          <>
            <img className="comparison-image before-image" src={before} alt={`Original ${name}`} draggable="false" />
            <span className="comparison-tag before-tag">Original</span>
            <span className="comparison-tag after-tag">After</span>
            <span className="comparison-divider" aria-hidden="true"><MoveHorizontal size={19} strokeWidth={2} /></span>
            <input
              type="range"
              className="comparison-range"
              min="0"
              max="100"
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
              aria-label="Before and after comparison"
              aria-valuetext={`${position}% original image`}
            />
          </>
        )}
      </div>
      <figcaption>
        {sample ? (
          <span><ArrowLeftRight size={15} aria-hidden="true" /> Drag to compare</span>
        ) : (
          <button type="button" className="text-button" onClick={() => setComparing(!comparing)}>
            <ArrowLeftRight size={15} aria-hidden="true" /> {comparing ? 'Show cutout' : 'Compare with original'}
          </button>
        )}
        <span>{sample ? 'Sample cutout' : `${width} × ${height} px`}</span>
      </figcaption>
    </figure>
  )
}
