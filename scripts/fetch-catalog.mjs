import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const METADATA_BASE = 'https://raw.githubusercontent.com/quran-ws/kfgqpc-resources/main/metadata'
const ROOT = resolve(import.meta.dirname, '..')
const CATALOG_DIR = resolve(ROOT, 'catalog')

const GROUPS = [
  {
    id: 'jqrs',
    kind: 'journal',
    section: 'journal',
    sectionAr: 'المجلة',
    titleAr: 'مجلة البحوث والدراسات القرآنية',
    titleEn: "Journal of Qur'anic Research and Studies",
    descriptionAr: 'أعداد المجلة العلمية المحكمة التي يصدرها مجمع الملك فهد لطباعة المصحف الشريف، بصيغة PDF.',
  },
  {
    id: 'quran-translations',
    kind: 'translation',
    section: 'translations',
    sectionAr: 'الترجمات',
    titleAr: 'ترجمات معاني القرآن الكريم',
    titleEn: 'Translations of the Meanings of the Qur’an',
    descriptionAr: 'ترجمات معاني القرآن الكريم إلى لغات العالم، بصيغة PDF، من إصدارات المجمع.',
  },
  {
    id: 'quran-hafs',
    kind: 'mushaf',
    section: 'mushaf',
    subgroup: 'hafs',
    subgroupAr: 'مصحف حفص',
    titleAr: 'إصدارات مصحف حفص',
    titleEn: 'Hafs Mushaf Editions',
    descriptionAr: 'طبعات وإصدارات مصحف المدينة النبوية برواية حفص عن عاصم، بصيغة PDF.',
  },
  {
    id: 'quran-qiraat',
    kind: 'mushaf',
    section: 'mushaf',
    subgroup: 'riwayat',
    subgroupAr: 'الروايات الأخرى',
    titleAr: 'مصاحف الروايات الأخرى',
    titleEn: 'Mushaf Editions of the Other Narrations',
    descriptionAr: 'مصاحف المدينة النبوية بروايات ورش وقالون وشعبة والسوسي والدوري، بصيغة PDF.',
  },
  {
    id: 'quran-interpretation-books',
    kind: 'book',
    section: 'books',
    subgroup: 'tafsir',
    subgroupAr: 'التفسير وعلوم القرآن',
    titleAr: 'كتب التفسير وعلوم القرآن',
    titleEn: 'Tafsir and Qur’anic Sciences',
    descriptionAr: 'كتب في التفسير وعلوم القرآن والتجويد، بصيغة PDF، من إصدارات المجمع.',
  },
  {
    id: 'otherbooks',
    kind: 'book',
    section: 'books',
    subgroup: 'other',
    subgroupAr: 'كتب أخرى',
    titleAr: 'كتب أخرى',
    titleEn: 'Other Books',
    descriptionAr: 'كتب متنوعة في العقيدة والذكر والدعاء وغيرها، بصيغة PDF.',
  },
  {
    id: 'booklets',
    kind: 'book',
    section: 'books',
    subgroup: 'booklets',
    subgroupAr: 'الكتيبات',
    titleAr: 'الكتيبات',
    titleEn: 'Booklets',
    descriptionAr: 'كتيبات وأدلة تعريفية مختصرة، بصيغة PDF.',
  },
]

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function slugFromName(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

function itemPath(group, item) {
  if (group.kind === 'journal') return `/journal/${item.slug}/`
  if (group.kind === 'translation') return `/translations/${item.slug}/`
  if (group.kind === 'mushaf') return `/mushaf/${group.subgroup}/${item.slug}/`
  return `/books/${group.subgroup}/${item.slug}/`
}

function issueLabel(slug) {
  if (!slug.startsWith('jqrs-')) return ''
  return slug.slice('jqrs-'.length).replace('-', '–')
}

function normalize(group, resource) {
  const download = resource.download || {}
  const titleAr = cleanText(resource.title?.ar) || cleanText(download.filename) || resource.slug
  const titleEn = cleanText(resource.title?.en) || titleAr
  const sizeBytes = Number(download.size_bytes || resource.total_bytes || 0)
  const sizeHuman = cleanText(download.size_human) || (sizeBytes ? `${(sizeBytes / 1024 / 1024).toFixed(1)} MB` : '')
  const sha256 = cleanText(resource.checksums?.computed?.sha256)
  const slug = cleanText(resource.slug) || slugFromName(titleEn)

  const item = {
    id: `${group.id}:${slug}`,
    group: group.id,
    kind: group.kind,
    section: group.section,
    subgroup: group.subgroup || '',
    subgroupAr: group.subgroupAr || '',
    groupTitleAr: group.titleAr,
    slug,
    issue: issueLabel(slug),
    titleAr,
    titleEn,
    category: cleanText(resource.publication?.category),
    coverUrl: cleanText(resource.publication?.cover_url),
    fileName: cleanText(download.filename) || `${slug}.pdf`,
    sizeBytes,
    sizeHuman,
    sha256,
    sourceUrl: cleanText(download.url),
    downloadUrl: cleanText(download.url_cdn) || cleanText(download.url),
    fallbackUrl: cleanText(download.url),
    capturedAt: cleanText(resource.captured_at),
    available: resource.available !== false,
    fileCount: Number(resource.file_count || 1),
  }
  item.href = itemPath(group, item)
  return item
}

async function fetchGroup(group) {
  const url = `${METADATA_BASE}/${group.id}.json`
  const response = await fetch(url, {
    headers: { 'user-agent': 'quran-archive-catalog/0.1 (+https://qurancomplex.ly)' },
  })
  if (!response.ok) throw new Error(`${group.id}: HTTP ${response.status}`)
  const data = await response.json()
  const resources = Array.isArray(data.resources) ? data.resources : []
  return resources.map((resource) => normalize(group, resource))
}

async function main() {
  await mkdir(CATALOG_DIR, { recursive: true })
  const groups = []
  const allItems = []

  for (const group of GROUPS) {
    process.stdout.write(`تحميل ${group.id} … `)
    const items = await fetchGroup(group)
    const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0)
    groups.push({
      id: group.id,
      kind: group.kind,
      section: group.section,
      subgroup: group.subgroup || '',
      subgroupAr: group.subgroupAr || '',
      titleAr: group.titleAr,
      titleEn: group.titleEn,
      descriptionAr: group.descriptionAr,
      count: items.length,
      totalBytes,
      href: `/${group.section}/`,
    })
    allItems.push(...items)
    console.log(`${items.length} مادة`)
  }

  const catalog = {
    generatedAt: new Date().toISOString(),
    source: 'https://quran-ws.github.io/kfgqpc-resources/',
    groups,
    items: allItems,
  }

  const output = resolve(CATALOG_DIR, 'index.json')
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, JSON.stringify(catalog, null, 2) + '\n', 'utf8')
  console.log(`\nتم حفظ ${allItems.length} مادة في ${output}`)
}

main().catch((error) => {
  console.error('\nفشل سحب البيانات:', error.message)
  process.exitCode = 1
})
