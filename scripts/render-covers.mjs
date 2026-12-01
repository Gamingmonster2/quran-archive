import { mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const CATALOG = JSON.parse(await readFile(resolve(ROOT, 'catalog', 'index.json'), 'utf8'))
const OUT_DIR = resolve(ROOT, 'catalog', 'covers')
const TARGET_WIDTH = 520
const JPEG_QUALITY = 72

const DOWNLOAD_TIMEOUT = 1200_000
const RENDER_TIMEOUT = 120_000
const RETRIES = 2
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY || 1))
const DELAY_MS = Number(process.env.DELAY || 1500)
const ONLY = process.env.ONLY || ''
const ONLY_MISSING = process.env.ONLY_MISSING === '1'
const LIMIT = Number(process.env.LIMIT || 0)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function downloadBuffer(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': UA, accept: 'application/pdf,*/*' },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const arrayBuffer = await response.arrayBuffer()
  return new Uint8Array(arrayBuffer)
}

async function renderPage(doc, pageNumber, outPath) {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const scale = TARGET_WIDTH / base.width
  const viewport = page.getViewport({ scale })
  const canvas = createCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)))
  const context = canvas.getContext('2d')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)

  await withTimeout(page.render({ canvasContext: context, viewport }).promise, RENDER_TIMEOUT)

  const jpeg = canvas.toBuffer('image/jpeg', JPEG_QUALITY)
  await writeFile(outPath, jpeg)
  await page.cleanup()
  return 'ok'
}

async function renderItem(item) {
  const slug = item.slug
  const out1 = resolve(OUT_DIR, `${slug}.jpg`)
  const out2 = resolve(OUT_DIR, `${slug}-2.jpg`)

  if (await exists(out1)) return { slug, first: 'skip', second: 'skip' }

  let attempt = 0
  while (attempt <= RETRIES) {
    attempt++
    let doc
    try {
      const buffer = await withTimeout(downloadBuffer(item.downloadUrl), DOWNLOAD_TIMEOUT)
      doc = await getDocument({
        data: buffer,
        isEvalSupported: false,
        disableFontFace: false,
        useSystemFonts: true,
        verbosity: 0,
      }).promise

      const first = await renderPage(doc, 1, out1)
      let second = ''
      try {
        second = await renderPage(doc, 2, out2)
      } catch {
        second = ''
      }
      return { slug, first, second }
    } catch (error) {
      if (attempt <= RETRIES) {
        await sleep(DELAY_MS * attempt)
        continue
      }
      return { slug, error: error.message }
    } finally {
      try {
        if (doc && typeof doc.destroy === 'function') await doc.destroy()
      } catch {
        /* تجاهل */
      }
    }
  }
}

async function runPool(tasks, limit, worker) {
  const results = []
  const queue = [...tasks]
  const workers = Array.from({ length: limit }, async () => {
    while (queue.length) {
      const task = queue.shift()
      results.push(await worker(task))
      await sleep(DELAY_MS)
    }
  })
  await Promise.all(workers)
  return results
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })

  let list = CATALOG.items
  if (ONLY) list = list.filter((item) => item.slug === ONLY || item.id === ONLY)
  if (ONLY_MISSING) list = list.filter((item) => !existsSync(resolve(OUT_DIR, `${item.slug}.jpg`)))
  if (LIMIT) list = list.slice(0, LIMIT)

  console.log(`توليد صور المعاينة لـ ${list.length} مادة (التزامن ${CONCURRENCY})…`)

  const results = await runPool(list, CONCURRENCY, renderItem)

  const ok = results.filter((result) => result.first === 'ok').length
  const failed = results.filter((result) => result.error).length
  const skipped = results.filter((result) => result.first === 'skip').length

  console.log(`\nاكتمل: ${ok} ناجح، ${failed} فشل، ${skipped} سبق توليده`)
  for (const result of results) {
    if (result.error) console.log(`فشل ${result.slug}: ${result.error}`)
  }
}

main().catch((error) => {
  console.error('فشل التشغيل:', error)
  process.exitCode = 1
})
