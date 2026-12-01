const GUIDE_SIDE = 1440
const STRIP_HEIGHT = 96

function nearestSamples(mask, guide, width, height, foreground) {
  const samples = new Int32Array(width * height).fill(-1)
  const distance = new Uint16Array(samples.length).fill(65535)
  const inset = Math.max(1, Math.round(Math.max(width, height) / 80))

  function spread(index, neighbor, step) {
    if (distance[neighbor] + step >= distance[index]) return
    distance[index] = distance[neighbor] + step
    samples[index] = samples[neighbor]
  }

  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      const index = row + x
      const alpha = mask[index * 4 + 3]
      const seed = foreground
        ? alpha >= 248
          && mask[(row + Math.max(0, x - inset)) * 4 + 3] >= 248
          && mask[(row + Math.min(width - 1, x + inset)) * 4 + 3] >= 248
          && mask[(Math.max(0, y - inset) * width + x) * 4 + 3] >= 248
          && mask[(Math.min(height - 1, y + inset) * width + x) * 4 + 3] >= 248
        : alpha <= 3
      if (seed && guide[index * 4 + 3] === 255) {
        samples[index] = index
        distance[index] = 0
      } else {
        if (x > 0) spread(index, index - 1, 3)
        if (y > 0) {
          spread(index, index - width, 3)
          if (x > 0) spread(index, index - width - 1, 4)
          if (x + 1 < width) spread(index, index - width + 1, 4)
        }
      }
    }
  }

  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const index = y * width + x
      if (distance[index] === 0) continue
      if (x + 1 < width) spread(index, index + 1, 3)
      if (y + 1 < height) {
        spread(index, index + width, 3)
        if (x > 0) spread(index, index + width - 1, 4)
        if (x + 1 < width) spread(index, index + width + 1, 4)
      }
    }
  }

  return { samples, distance }
}

function sampleColors(samples, guide, width, height, edgeWeights) {
  // Average neighboring seeds so a change in the nearest seed does not leave a visible seam.
  const colors = new Uint8ClampedArray(samples.length * 3)
  const step = Math.max(1, Math.round(Math.max(width, height) / 480))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (!edgeWeights[index]) continue
      let red = 0
      let green = 0
      let blue = 0
      for (let dy = -2; dy <= 2; dy++) {
        const row = Math.max(0, Math.min(y + dy * step, height - 1)) * width
        for (let dx = -2; dx <= 2; dx++) {
          const seed = 4 * samples[row + Math.max(0, Math.min(x + dx * step, width - 1))]
          red += guide[seed]
          green += guide[seed + 1]
          blue += guide[seed + 2]
        }
      }
      colors[index * 3] = red / 25
      colors[index * 3 + 1] = green / 25
      colors[index * 3 + 2] = blue / 25
    }
  }
  return colors
}

const clamp = (value) => Math.min(1, Math.max(0, value))

export function cleanEdge(pixels, offset, foreground, background, sample, opacity, strength) {
  const red = foreground[sample] - background[sample]
  const green = foreground[sample + 1] - background[sample + 1]
  const blue = foreground[sample + 2] - background[sample + 2]
  const contrast = red * red + green * green + blue * blue
  if (contrast < 625) return opacity

  const dr = pixels[offset] - background[sample]
  const dg = pixels[offset + 1] - background[sample + 1]
  const db = pixels[offset + 2] - background[sample + 2]
  // Project onto the local background-to-foreground color line to estimate opacity.
  const coverage = clamp((dr * red + dg * green + db * blue) / contrast)
  const residual = (dr - coverage * red) ** 2 + (dg - coverage * green) ** 2 + (db - coverage * blue) ** 2
  const confidence = strength * clamp((contrast - 625) / 1800) * clamp(1 - residual / (500 + contrast * 0.16))
  const refined = opacity - confidence * Math.max(0, opacity - coverage)
  if (refined < 0.015) return 0

  if (confidence > 0 && coverage < 0.99) {
    // Invert compositing, with the nearby foreground color stabilizing low-opacity pixels.
    const regularization = 0.025
    for (let channel = 0; channel < 3; channel++) {
      const observed = pixels[offset + channel]
      const estimated = (coverage * (observed - (1 - coverage) * background[sample + channel])
        + regularization * foreground[sample + channel]) / (coverage * coverage + regularization)
      pixels[offset + channel] = observed + confidence * (estimated - observed)
    }
  }

  // Reflections and dark strands can retain the background's hue even when their brightness differs.
  const chromaRed = red - green
  const chromaBlue = blue - green
  const chromaContrast = chromaRed * chromaRed + chromaBlue * chromaBlue
  if (chromaContrast > 900) {
    const relativeRed = pixels[offset] - pixels[offset + 1] - (background[sample] - background[sample + 1])
    const relativeBlue = pixels[offset + 2] - pixels[offset + 1] - (background[sample + 2] - background[sample + 1])
    const chromaCoverage = clamp((relativeRed * chromaRed + relativeBlue * chromaBlue) / chromaContrast)
    const chromaResidual = (relativeRed - chromaCoverage * chromaRed) ** 2 + (relativeBlue - chromaCoverage * chromaBlue) ** 2
    const amount = strength * clamp((chromaContrast - 900) / 1500)
      * clamp(1 - chromaResidual / (200 + chromaContrast * 0.08)) * (1 - chromaCoverage)
    const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722
    pixels[offset] += amount * (red - luminance)
    pixels[offset + 1] += amount * (green - luminance)
    pixels[offset + 2] += amount * (blue - luminance)
  }

  return refined
}

export function applyRefinedMatte(output, maskCanvas) {
  const { width, height } = output.canvas
  const scale = Math.min(1, GUIDE_SIDE / Math.max(width, height))
  const guideWidth = Math.max(1, Math.round(width * scale))
  const guideHeight = Math.max(1, Math.round(height * scale))
  const canvas = new OffscreenCanvas(guideWidth, guideHeight)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.imageSmoothingQuality = 'high'
  context.drawImage(output.canvas, 0, 0, guideWidth, guideHeight)
  const guide = context.getImageData(0, 0, guideWidth, guideHeight).data
  context.clearRect(0, 0, guideWidth, guideHeight)
  context.drawImage(maskCanvas, 0, 0, guideWidth, guideHeight)
  const mask = context.getImageData(0, 0, guideWidth, guideHeight).data
  const foreground = nearestSamples(mask, guide, guideWidth, guideHeight, true)
  const background = nearestSamples(mask, guide, guideWidth, guideHeight, false)
  const edgeRadius = 3 * Math.max(4, Math.round(Math.max(guideWidth, guideHeight) / 30))
  const edgeWeights = new Uint8Array(guideWidth * guideHeight)
  for (let index = 0; index < edgeWeights.length; index++) {
    const distance = Math.max(background.distance[index], foreground.distance[index] / 2)
    edgeWeights[index] = Math.round(255 * clamp(4 * (1 - distance / edgeRadius)))
  }
  const foregroundColors = sampleColors(foreground.samples, guide, guideWidth, guideHeight, edgeWeights)
  const backgroundColors = sampleColors(background.samples, guide, guideWidth, guideHeight, edgeWeights)

  const columns = new Uint16Array(width)
  const weights = new Float32Array(width)
  for (let x = 0; x < width; x++) {
    const column = Math.max(0, Math.min(guideWidth - 1, (x + 0.5) * guideWidth / width - 0.5))
    columns[x] = Math.floor(column)
    weights[x] = column - columns[x]
  }

  // Read original pixels in strips to keep full-resolution color without a second full-size buffer.
  for (let start = 0; start < height; start += STRIP_HEIGHT) {
    const strip = output.getImageData(0, start, width, Math.min(STRIP_HEIGHT, height - start))
    for (let y = 0; y < strip.height; y++) {
      const row = Math.max(0, Math.min(guideHeight - 1, (start + y + 0.5) * guideHeight / height - 0.5))
      const top = Math.floor(row) * guideWidth
      const bottom = Math.min(Math.floor(row) + 1, guideHeight - 1) * guideWidth
      const vertical = row - Math.floor(row)
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4
        const sourceAlpha = strip.data[offset + 3]
        if (!sourceAlpha) continue
        const left = columns[x]
        const right = Math.min(left + 1, guideWidth - 1)
        const horizontal = weights[x]
        const upperAlpha = mask[(top + left) * 4 + 3] * (1 - horizontal) + mask[(top + right) * 4 + 3] * horizontal
        const lowerAlpha = mask[(bottom + left) * 4 + 3] * (1 - horizontal) + mask[(bottom + right) * 4 + 3] * horizontal
        let opacity = (upperAlpha * (1 - vertical) + lowerAlpha * vertical) / 255
        const index = (vertical < 0.5 ? top : bottom) + (horizontal < 0.5 ? left : right)
        if (sourceAlpha === 255 && opacity > 0 && edgeWeights[index]) {
          opacity = cleanEdge(strip.data, offset, foregroundColors, backgroundColors, index * 3, opacity, edgeWeights[index] / 255)
        }
        strip.data[offset + 3] = sourceAlpha * opacity
      }
    }
    output.putImageData(strip, 0, start)
  }
}
