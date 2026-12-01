import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { devices, expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { PNG } from 'pngjs'
import { cleanEdge } from '../src/lib/edgeMatte.js'

const photo = fileURLToPath(new URL('../public/demo-headphones.jpg', import.meta.url))
const cutout = new URL('../public/demo-cutout.webp', import.meta.url)
const aiWait = { timeout: 100_000 }

function checkPng(buffer) {
  const png = PNG.sync.read(buffer)
  expect([png.width, png.height]).toEqual([1000, 750])
  const alpha = png.data.filter((_, index) => index % 4 === 3)
  expect(alpha.includes(0)).toBeTruthy()
  expect(alpha.includes(255)).toBeTruthy()
}

test('cleans blue spill from a partially covered edge while preserving a blue foreground', () => {
  const hair = [112, 63, 47]
  const sky = [132, 192, 222]
  const edge = new Uint8ClampedArray(hair.map((channel, index) => 0.4 * channel + 0.6 * sky[index]))
  expect(cleanEdge(edge, 0, hair, sky, 0, 0.85, 1)).toBeCloseTo(0.4, 1)
  expect(Math.max(...edge.map((channel, index) => Math.abs(channel - hair[index])))).toBeLessThanOrEqual(1)
  expect(cleanEdge(new Uint8ClampedArray(sky), 0, hair, sky, 0, 0.8, 1)).toBe(0)

  const shirt = [26, 46, 96]
  const solidShirt = new Uint8ClampedArray(shirt)
  expect(cleanEdge(solidShirt, 0, shirt, sky, 0, 1, 1)).toBe(1)
  expect([...solidShirt]).toEqual(shirt)
})

test('processes a multi-file batch and exports full-size transparent PNGs', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('/')
  await expect(page).toHaveTitle('SEE-TRUE — Free Background Remover')
  await expect(page.getByRole('heading', { name: 'Remove Image Backgrounds in Seconds.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/Arjunren')
  const zipButton = page.getByRole('button', { name: 'Download all as ZIP' })
  await expect(zipButton).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Auto-process uploads' }).uncheck()

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose images' }).click()
  const files = await chooser
  expect(files.isMultiple()).toBe(true)
  await files.setFiles([
    { name: 'Studio.jpg', mimeType: 'image/jpeg', buffer: await readFile(photo) },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') },
    { name: 'studio.webp', mimeType: 'image/webp', buffer: await readFile(cutout) },
    { name: 'remove-me.jpg', mimeType: 'image/jpeg', buffer: await readFile(photo) },
  ])
  await expect(page.getByText('Ready', { exact: true })).toHaveCount(4)
  await page.getByRole('button', { name: 'Remove remove-me.jpg' }).click()
  const process = page.getByRole('button', { name: 'Process all' })
  await expect(process.locator('svg')).toHaveCount(0)
  await process.click()
  await expect(page.getByRole('progressbar', { name: 'Processing Studio.jpg' })).toBeVisible()
  await expect(page.getByText('This file is not a valid PNG, JPG or WebP image.')).toBeVisible(aiWait)
  await expect(page.getByText('Complete', { exact: true })).toHaveCount(2, aiWait)
  await expect(page.getByText('3 images')).toBeVisible()

  const preview = page.getByRole('complementary')
  const cutoutImage = preview.getByRole('img', { name: 'Background removed from Studio.jpg' })
  const slider = preview.getByRole('slider')
  await expect(preview.getByRole('img', { name: 'Original Studio.jpg' })).toBeVisible()
  await expect(slider).toHaveValue('50')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('51')
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  await preview.getByRole('button', { name: 'Show cutout' }).click()
  await expect(slider).toHaveCount(0)
  await expect(cutoutImage).toHaveCSS('clip-path', 'none')
  await preview.getByRole('button', { name: 'Compare with original' }).click()
  await expect(slider).toHaveValue('100')
  const single = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download PNG for Studio.jpg', exact: true }).click()
  const pngDownload = await single
  expect(pngDownload.suggestedFilename()).toBe('Studio-no-background.png')
  checkPng(await readFile(await pngDownload.path()))

  const bulk = page.waitForEvent('download')
  await zipButton.click()
  const zipDownload = await bulk
  expect(zipDownload.suggestedFilename()).toBe('see-true-cutouts.zip')
  const archive = await JSZip.loadAsync(await readFile(await zipDownload.path()), { checkCRC32: true })
  expect(Object.keys(archive.files)).toEqual(['Studio-no-background.png', 'studio-no-background-2.png'])
  for (const file of Object.values(archive.files)) checkPng(await file.async('nodebuffer'))
  expect(errors).toEqual([])
})

test('validates file type and size, accepts a dropped PNG, and processes it individually', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('checkbox', { name: 'Auto-process uploads' }).uncheck()
  const dropTarget = page.getByText('Drop images here', { exact: true })
  const invalidType = await page.evaluateHandle(() => {
    const payload = new DataTransfer()
    payload.items.add(new File(['text'], 'notes.txt', { type: 'text/plain' }))
    return payload
  })
  await dropTarget.dispatchEvent('drop', { dataTransfer: invalidType })
  await expect(page.getByRole('alert')).toContainText('Choose a PNG, JPG or WebP image.')

  const oversized = await page.evaluateHandle(() => {
    const payload = new DataTransfer()
    payload.items.add(new File([new Uint8Array(25 * 1024 ** 2 + 1)], 'huge.png', { type: 'image/png' }))
    return payload
  })
  await dropTarget.dispatchEvent('drop', { dataTransfer: oversized })
  await expect(page.getByRole('alert')).toContainText('Images must be 25 MB or smaller.')

  const image = await page.evaluateHandle(async () => {
    const blob = await (await fetch('/demo-headphones.jpg')).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(900, 600)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const payload = new DataTransfer()
    payload.items.add(new File([await canvas.convertToBlob()], 'dropped.png', { type: 'image/png' }))
    return payload
  })
  await dropTarget.dispatchEvent('drop', { dataTransfer: image })
  await expect(page.getByText('Ready', { exact: true })).toBeVisible()
  const process = page.getByRole('button', { name: 'Process image' })
  await expect(process.locator('svg')).toHaveCount(0)
  await process.click()
  await expect(page.getByRole('link', { name: 'Download PNG for dropped.png' })).toBeVisible(aiWait)
  await expect(page.getByText('900 × 600 px')).toBeVisible()
  const stage = await page.locator('.result-stage').boundingBox()
  expect(stage.width / stage.height).toBeCloseTo(1.5, 2)
})

test.describe('mobile viewport', () => {
  const { defaultBrowserType, ...mobile } = devices['Pixel 7']
  test.use({ ...mobile, colorScheme: 'light' })

  test('fits the screen, persists theme, and auto-processes the sample', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Choose images' })).toBeVisible()
    await expect(page.locator('.sample-frame img')).toHaveCount(2)
    await expect.poll(() => page.locator('.sample-frame img').evaluateAll(
      (images) => images.every((image) => image.complete && image.naturalWidth > 0),
    )).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width)
    await page.getByRole('button', { name: 'Switch to dark mode' }).click()
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByRole('button', { name: 'Try a sample' }).click()
    await expect(page.getByRole('link', { name: 'Download PNG for studio-headphones.jpg' })).toBeVisible(aiWait)
    await expect(page.getByRole('button', { name: 'Download all as ZIP' })).toBeEnabled()
  })
})
