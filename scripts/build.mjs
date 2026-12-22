import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const DIST = resolve(ROOT, 'dist')
const SRC = resolve(ROOT, 'src')
const SITE = 'https://archive.qurancomplex.ly'
const MAIN_SITE = 'https://qurancomplex.ly'
const OFFICIAL_SITE = 'https://qurancomplex.gov.sa'
const COVERS_DIR = resolve(ROOT, 'catalog', 'covers')

const catalog = JSON.parse(await readFile(resolve(ROOT, 'catalog', 'index.json'), 'utf8'))
const items = Array.isArray(catalog.items) ? catalog.items : []
const groups = Array.isArray(catalog.groups) ? catalog.groups : []
const generatedIso = String(catalog.generatedAt || new Date().toISOString())
const generatedDate = generatedIso.slice(0, 10)
const SITE_NAME = 'أرشيف إصدارات مجمع الملك فهد'
const SITE_AUTHOR = 'أرشيف إصدارات مجمع الملك فهد'

const SECTION_META = {
  journal: {
    title: 'المجلة',
    titleLong: 'مجلة البحوث والدراسات القرآنية',
    description: 'أعداد المجلة العلمية المحكمة، من العدد الأول إلى أحدث عدد متاح، بصيغة PDF وروابط مباشرة.',
    active: 'journal',
  },
  translations: {
    title: 'الترجمات',
    titleLong: 'ترجمات معاني القرآن الكريم',
    description: 'ترجمات معاني القرآن الكريم إلى لغات العالم، مرتبة بحسب اللغة، مع الحجم ورابط التحميل.',
    active: 'translations',
  },
  mushaf: {
    title: 'المصاحف',
    titleLong: 'مصاحف المدينة النبوية',
    description: 'إصدارات مصحف المدينة النبوية برواية حفص، ومصاحف الروايات الأخرى، بصيغة PDF.',
    active: 'mushaf',
  },
  books: {
    title: 'الكتب',
    titleLong: 'كتب التفسير والعلوم والكتيبات',
    description: 'كتب في التفسير وعلوم القرآن والتجويد، وكتب متنوعة وكتيبات تعريفية، بصيغة PDF.',
    active: 'books',
  },
}

const NAV = [
  { href: '/', label: 'الرئيسية', key: 'home' },
  { href: '/journal/', label: 'المجلة', key: 'journal' },
  { href: '/translations/', label: 'الترجمات', key: 'translations' },
  { href: '/mushaf/', label: 'المصاحف', key: 'mushaf' },
  { href: '/books/', label: 'الكتب', key: 'books' },
  { href: '/about/', label: 'عن الأرشيف', key: 'about' },
]

const PALETTES = [
  ['#0f4c3a', '#b8892b'],
  ['#163b4a', '#c9a227'],
  ['#3d2b1f', '#d8b36a'],
  ['#1f3a5f', '#c7a45a'],
  ['#4a2c2a', '#d5a65a'],
  ['#2f4f3e', '#d9c27a'],
]

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]))
}

function formatDate(iso) {
  if (!iso) return 'غير معروف'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'غير معروف'
  return new Intl.DateTimeFormat('ar', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
}

/** بيانات مشتركة: الموقع، المسار، والأسئلة الشائعة */
function websiteSchema() {
  return {
    '@type': 'WebSite',
    '@id': `${SITE}/#website`,
    name: SITE_NAME,
    url: `${SITE}/`,
    inLanguage: 'ar',
  }
}

function breadcrumbSchema(crumbs) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: `${SITE}${crumb.path}`,
    })),
  }
}

function faqSchema(faqs, path) {
  return {
    '@type': 'FAQPage',
    '@id': `${SITE}${path}#faq`,
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  }
}

function faqSection(title, faqs) {
  return `<section class="section-block faq">
      <h2>${escapeHtml(title)}</h2>
      ${faqs.map((item) => `<h3>${escapeHtml(item.q)}</h3>
      <p>${item.html || escapeHtml(item.a)}</p>`).join('')}
    </section>`
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} بايت`
  const units = ['كيلوبايت', 'ميجابايت', 'جيجابايت', 'تيرابايت']
  let size = value / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index++
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`
}

function paletteFor(value) {
  let hash = 0
  for (const char of String(value)) hash = (hash * 31 + char.codePointAt(0)) % 997
  return PALETTES[hash % PALETTES.length]
}

function coverStyle(item) {
  const [a, b] = paletteFor(item.slug)
  return `--cover-a:${a};--cover-b:${b}`
}

function coverPath(item) {
  const file = resolve(COVERS_DIR, `${item.slug}.jpg`)
  return existsSync(file) ? `/covers/${item.slug}.jpg` : ''
}

function mediaHtml(item, large = false) {
  const cover = coverPath(item)
  const className = large ? 'media media--large' : 'media'
  const image = cover
    ? `<img class="media__img" src="${cover}" alt="${escapeHtml(item.titleAr)}" loading="lazy" decoding="async">`
    : ''
  return `<span class="${className}" style="${coverStyle(item)}">
    ${image}
    <span class="media__kicker">${escapeHtml(kickerFor(item))}</span>
    ${!cover ? `<span class="media__title">${escapeHtml(item.titleAr)}</span>` : ''}
  </span>`
}

function previewStrip(item) {
  const first = coverPath(item)
  const secondFile = resolve(COVERS_DIR, `${item.slug}-2.jpg`)
  const second = existsSync(secondFile) ? `/covers/${item.slug}-2.jpg` : ''
  if (!first && !second) return ''
  return `<section class="preview-strip">
    <h2>معاينة سريعة</h2>
    <div class="preview-strip__images">
      ${first ? `<img src="${first}" alt="الصفحة الأولى من ${escapeHtml(item.titleAr)}" loading="lazy" decoding="async">` : ''}
      ${second ? `<img src="${second}" alt="الصفحة الثانية من ${escapeHtml(item.titleAr)}" loading="lazy" decoding="async">` : ''}
    </div>
    <p class="preview-strip__hint">هذه أول صفحتين من الملف، لتشعر بالمحتوى قبل التحميل.</p>
  </section>`
}

function kindLabel(item) {
  if (item.kind === 'journal') return 'عدد مجلة'
  if (item.kind === 'translation') return 'ترجمة'
  if (item.kind === 'mushaf') return 'مصحف'
  return 'كتاب'
}

function kickerFor(item) {
  if (item.kind === 'journal') return `العدد ${item.issue || ''}`.trim()
  if (item.kind === 'translation') return 'ترجمة معاني القرآن'
  if (item.kind === 'mushaf') return item.subgroup === 'riwayat' ? 'رواية أخرى' : 'رواية حفص'
  return item.subgroupAr || 'كتاب'
}

function descriptionFor(item) {
  if (item.kind === 'journal') {
    return `العدد ${item.issue || ''} من مجلة البحوث والدراسات القرآنية، بصيغة PDF بحجم ${item.sizeHuman || 'غير معروف'}. نسخة محفوظة من إصدار مجمع الملك فهد لطباعة المصحف الشريف، مع رابط مباشر للتحميل.`
  }
  if (item.kind === 'translation') {
    return `${item.titleAr} — ترجمة معاني القرآن الكريم، بصيغة PDF بحجم ${item.sizeHuman || 'غير معروف'}. من إصدارات مجمع الملك فهد لطباعة المصحف الشريف.`
  }
  if (item.kind === 'mushaf') {
    return `${item.titleAr}، نسخة PDF بحجم ${item.sizeHuman || 'غير معروف'}، من إصدارات مجمع الملك فهد لطباعة المصحف الشريف.`
  }
  return `${item.titleAr}، كتاب بصيغة PDF بحجم ${item.sizeHuman || 'غير معروف'}، من إصدارات مجمع الملك فهد لطباعة المصحف الشريف.`
}

function layout({ title, description, path, content, schema, active = '', noindex = false, article }) {
  const canonical = `${SITE}${path}`
  const fullTitle = `${title} | أرشيف المجمع`
  const nav = NAV.map((item) => (
    `<a href="${item.href}"${item.key === active ? ' class="is-active" aria-current="page"' : ''}>${item.label}</a>`
  )).join('')

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-snippet:-1, max-image-preview:large'}">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="${article ? 'article' : 'website'}">
  <meta property="og:locale" content="ar">
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}">
  <meta property="og:title" content="${escapeHtml(fullTitle)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${MAIN_SITE}/icon-512.png">
  ${article ? `<meta property="article:published_time" content="${escapeHtml(article.published)}">
  <meta property="article:modified_time" content="${escapeHtml(article.modified)}">
  <meta property="article:author" content="${escapeHtml(article.author)}">
  <meta property="article:section" content="${escapeHtml(article.section)}">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0f4c3a">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=Cairo:wght@300;400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  ${schema ? `<script type="application/ld+json">${JSON.stringify(schema)}</script>` : ''}
</head>
<body>
  <header class="site-header">
    <a class="brand" href="/">
      <span class="brand__mark" aria-hidden="true">أ</span>
      <span class="brand__text"><b>أرشيف المجمع</b><small>إصدارات مصحف المدينة</small></span>
    </a>
    <nav class="site-nav" aria-label="أقسام الأرشيف">${nav}</nav>
    <a class="site-main-link" href="${MAIN_SITE}" title="العودة إلى الموقع الرئيسي qurancomplex.ly">
      الموقع الرئيسي <span aria-hidden="true">↗</span>
    </a>
  </header>
  <main>${content}</main>
  <footer class="site-footer">
    <p class="site-footer__note">نعمل في خدمة المسلمين فقط، ولسنا تابعين لمجمع الملك فهد لطباعة المصحف الشريف. جميع الحقوق للمجمع.</p>
    <p class="site-footer__note">عمل تطوعي في خدمة المسلمين، بفضل الله وامتنانه، نسأل الله أن يتقبل منا — تقنية حديثة ووكلاء أذكياء في خدمة الإرث القرآني.</p>
    <p>
      <a href="${OFFICIAL_SITE}" target="_blank" rel="noopener">الموقع الرسمي</a>
      <span>·</span>
      <a href="${MAIN_SITE}">الموقع الرئيسي · قارئ المصحف</a>
      <span>·</span>
      <a href="/about/">عن الأرشيف والحقوق</a>
    </p>
  </footer>
  <div class="preview" data-preview-modal hidden>
    <div class="preview__panel" role="dialog" aria-modal="true" aria-label="معاينة الملف">
      <header class="preview__head">
        <b data-preview-title>معاينة الملف</b>
        <div class="preview__actions">
          <a class="button button--primary" data-preview-open target="_blank" rel="noopener">فتح في تبويب</a>
          <button class="button" type="button" data-preview-close>إغلاق</button>
        </div>
      </header>
      <div class="preview__frame"><iframe data-preview-frame title="معاينة الملف"></iframe></div>
      <p class="preview__note">إذا لم تظهر المعاينة، افتح الملف في تبويب جديد أو حمّله مباشرة.</p>
    </div>
  </div>
  <script src="/client.js" defer></script>
</body>
</html>`
}

function card(item) {
  return `<a class="card" href="${item.href}" data-search="${escapeHtml([item.titleAr, item.titleEn, item.sizeHuman, item.issue, item.category].join(' '))}">
    ${mediaHtml(item)}
    <span class="card__body">
      <strong>${escapeHtml(item.titleAr)}</strong>
      <span class="card__meta">${escapeHtml(item.sizeHuman || 'PDF')} · ${escapeHtml(kindLabel(item))}</span>
    </span>
  </a>`
}

function listPage({ section, title, description, sections }) {
  const all = sections.flatMap((part) => part.items)
  const total = all.length
  const path = `/${section}/`
  const faqs = [
    {
      q: `كم مادة في ${SECTION_META[section].title}؟`,
      a: `يضم هذا القسم ${total} مادة موثقة، لكل واحدة صفحة مستقلة بالعنوان والحجم والمصدر ورابط التحميل.`,
    },
    {
      q: 'هل يمكن المعاينة قبل التحميل؟',
      a: 'نعم. صفحة كل مادة تعرض أول صفحتين من الملف المصوّرتين، مع زر «معاينة داخل الموقع» لفتح الملف في نافذة قبل تحميله.',
    },
    {
      q: 'أين أجد الملف الأصلي؟',
      a: 'كل صفحة مادة فيها رابط تحميل مباشر من الأرشيف الخارجي، ورابط المصدر الأصلي عند توفره، مع الحجم وبصمة SHA-256 للتحقق.',
    },
  ]
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteSchema(),
      {
        '@type': 'CollectionPage',
        '@id': `${SITE}${path}#page`,
        name: title,
        description,
        url: `${SITE}${path}`,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: all.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: item.titleAr,
            url: `${SITE}${item.href}`,
          })),
        },
      },
      breadcrumbSchema([
        { name: 'الرئيسية', path: '/' },
        { name: SECTION_META[section].title, path },
      ]),
      faqSchema(faqs, path),
    ],
  }
  return layout({
    title,
    description,
    path,
    active: SECTION_META[section].active,
    schema,
    content: `<section class="page-head">
      <p class="eyebrow">${escapeHtml(SECTION_META[section].title)}</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="lead">${escapeHtml(description)}</p>
      <div class="list-tools">
        <label class="search-box">
          <span class="sr-only">ابحث في القائمة</span>
          <input type="search" placeholder="ابحث بالاسم أو الحجم…" data-search-input data-search-target="#items" aria-label="ابحث في القائمة">
        </label>
        <span class="count" data-search-count>${total}</span>
        <span class="count-label">مادة</span>
      </div>
    </section>
    <div id="items" class="items">
      ${sections.map((part) => `<section class="list-section">
        ${part.title ? `<h2 class="section-title">${escapeHtml(part.title)}</h2>` : ''}
        <div class="grid">${part.items.map(card).join('')}</div>
      </section>`).join('')}
      <p class="empty" data-empty hidden>لا توجد نتائج مطابقة.</p>
    </div>
    ${faqSection(`أسئلة شائعة عن ${SECTION_META[section].title}`, faqs)}`,
  })
}

function detailPage(item) {
  const related = items
    .filter((other) => other.group === item.group && other.slug !== item.slug)
    .slice(0, 4)
  const group = groups.find((entry) => entry.id === item.group)
  const description = descriptionFor(item)
  const itemUrl = `${SITE}${item.href}`
  const bookId = `${itemUrl}#item`
  const book = {
    '@type': item.kind === 'journal' ? 'PublicationIssue' : 'Book',
    '@id': bookId,
    name: item.titleAr,
    alternateName: item.titleEn,
    description,
    url: itemUrl,
    inLanguage: 'ar',
    isAccessibleForFree: true,
    dateModified: generatedIso,
    publisher: {
      '@type': 'Organization',
      name: 'مجمع الملك فهد لطباعة المصحف الشريف',
      url: OFFICIAL_SITE,
    },
    isBasedOn: item.sourceUrl || undefined,
    associatedMedia: {
      '@type': 'MediaObject',
      contentUrl: item.downloadUrl,
      encodingFormat: 'application/pdf',
      contentSize: item.sizeBytes || undefined,
      sha256: item.sha256 || undefined,
    },
    ...(item.kind === 'journal' ? {
      isPartOf: {
        '@type': 'Periodical',
        name: 'مجلة البحوث والدراسات القرآنية',
      },
    } : {}),
  }
  const article = {
    '@type': 'Article',
    '@id': `${itemUrl}#article`,
    headline: `${item.titleAr} — صفحة الأرشيف`,
    description,
    url: itemUrl,
    mainEntity: { '@id': bookId },
    inLanguage: 'ar',
    author: { '@type': 'Organization', name: SITE_AUTHOR, url: `${SITE}/` },
    publisher: { '@type': 'Organization', name: 'مجمع الملك فهد لطباعة المصحف الشريف', url: OFFICIAL_SITE },
    datePublished: item.capturedAt || generatedIso,
    dateModified: generatedIso,
  }
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteSchema(),
      book,
      article,
      breadcrumbSchema([
        { name: 'الرئيسية', path: '/' },
        { name: SECTION_META[item.section].title, path: `/${item.section}/` },
        { name: item.titleAr, path: item.href },
      ]),
    ],
  }

  return layout({
    title: item.titleAr,
    description,
    path: item.href,
    active: item.section,
    schema,
    article: {
      published: item.capturedAt || generatedIso,
      modified: generatedIso,
      author: SITE_AUTHOR,
      section: SECTION_META[item.section].title,
    },
    content: `<nav class="breadcrumbs" aria-label="مسار الصفحة">
      <a href="/">الرئيسية</a><span>/</span>
      <a href="/${item.section}/">${escapeHtml(SECTION_META[item.section].title)}</a><span>/</span>
      <span>${escapeHtml(item.titleAr)}</span>
    </nav>
    <article class="detail">
      ${mediaHtml(item, true)}
      <div class="detail__body">
        <p class="eyebrow">${escapeHtml(group?.titleAr || SECTION_META[item.section].title)}</p>
        <h1>${escapeHtml(item.titleAr)}</h1>
        <p class="detail__en">${escapeHtml(item.titleEn)}</p>
        <p class="lead">${escapeHtml(description)}</p>
        <div class="actions">
          <a class="button button--primary" href="${escapeHtml(item.downloadUrl)}" target="_blank" rel="nofollow noopener">تحميل PDF</a>
          <button class="button" type="button" data-preview-url="${escapeHtml(item.downloadUrl)}" data-preview-title="${escapeHtml(item.titleAr)}">معاينة داخل الموقع</button>
          ${item.sourceUrl ? `<a class="button" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="nofollow noopener">المصدر الأصلي</a>` : ''}
        </div>
        <p class="notice">الملف مستضاف في أرشيف خارجي. إذا لم يعمل الرابط، استخدم المصدر الأصلي أو حمّله مباشرة.</p>

        ${previewStrip(item)}

        <dl class="meta-table">
          <div><dt>النوع</dt><dd>${escapeHtml(kindLabel(item))}</dd></div>
          <div><dt>المجموعة</dt><dd>${escapeHtml(group?.titleAr || '')}</dd></div>
          ${item.category ? `<div><dt>التصنيف</dt><dd>${escapeHtml(item.category)}</dd></div>` : ''}
          <div><dt>الحجم</dt><dd>${escapeHtml(item.sizeHuman || 'غير معروف')}</dd></div>
          <div><dt>اسم الملف</dt><dd dir="ltr">${escapeHtml(item.fileName)}</dd></div>
          <div><dt>تاريخ الأرشفة</dt><dd>${escapeHtml(formatDate(item.capturedAt))}</dd></div>
        </dl>

        ${item.sha256 ? `<details class="checksum">
          <summary>بصمة الملف للتحقق (SHA-256)</summary>
          <code dir="ltr">${escapeHtml(item.sha256)}</code>
        </details>` : ''}

        <section class="source-box">
          <h2>المصدر والحقوق</h2>
          <p>المادة من إنتاج مجمع الملك فهد لطباعة المصحف الشريف، وجميع الحقوق محفوظة له. هذه الصفحة وصفية، ولا تعدّل الملف.</p>
          <p><a href="/about/">اقرأ ملاحظة الحقوق والاستخدام</a></p>
        </section>

        ${related.length ? `<section class="related">
          <h2>مواد قريبة</h2>
          <div class="grid">${related.map(card).join('')}</div>
        </section>` : ''}
      </div>
    </article>`,
  })
}

function homePage() {
  const totalBytes = items.reduce((sum, item) => sum + (item.sizeBytes || 0), 0)
  const groupCards = groups.map((group) => {
    const [a, b] = paletteFor(group.id)
    return `<a class="group-card" href="${group.href}" style="--cover-a:${a};--cover-b:${b}">
      <span class="group-card__mark">${group.count}</span>
      <span class="group-card__title">${escapeHtml(group.titleAr)}</span>
      <span class="group-card__meta">${escapeHtml(group.titleEn)}</span>
      <span class="group-card__meta">${group.count} مادة · ${escapeHtml(formatBytes(group.totalBytes))}</span>
    </a>`
  }).join('')

  const faqs = [
    {
      q: 'ما هذا الأرشيف؟',
      a: 'مكتبة مستقلة تجمع صفحات وصفية لإصدارات مجمع الملك فهد لطباعة المصحف الشريف: المجلة، الترجمات، المصاحف، والكتب، مع روابط تحميل مباشرة. لسنا الموقع الرسمي للمجمع ولا تابعين له.',
    },
    {
      q: 'هل ملفات PDF مستضافة هنا؟',
      a: 'لا. الملفات الكبيرة لا تُستضاف في هذا الموقع؛ كل صفحة مادة تربط بالأرشيف الخارجي وبالمصدر الأصلي عند توفره.',
    },
    {
      q: 'هل النص القرآني معدّل؟',
      a: 'لا. لا نعيد كتابة النص القرآني ولا نعدّل ملفات PDF. الصفحات وصفية، وتعرض ما نشره المصدر فقط.',
    },
    {
      q: 'كيف أتحقق من سلامة الملف بعد التحميل؟',
      a: 'صفحة كل مادة تعرض بصمة SHA-256 عندما تكون متاحة. بعد التحميل احسب البصمة السابقة بأداة مثل sha256sum على لينكس أو certutil على ويندوز وقارنها.',
    },
    {
      q: 'هل المحتوى مجاني؟',
      a: 'جميع المواد من إنتاج المجمع وجميع حقوقها محفوظة له، والاستخدام يتبع ما يسمح به. هذا الموقع مستقل ولا يبيع شيئاً.',
    },
  ]
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteSchema(),
      {
        '@type': 'CollectionPage',
        '@id': `${SITE}/#page`,
        name: 'أرشيف إصدارات مجمع الملك فهد',
        url: `${SITE}/`,
        inLanguage: 'ar',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: groups.map((group, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: group.titleAr,
            url: `${SITE}${group.href}`,
          })),
        },
      },
      breadcrumbSchema([{ name: 'الرئيسية', path: '/' }]),
      faqSchema(faqs, '/'),
    ],
  }

  return layout({
    title: 'أرشيف إصدارات مجمع الملك فهد',
    description: 'مكتبة مستقلة تجمع صفحات إصدارات مجمع الملك فهد لطباعة المصحف الشريف: المجلة، الترجمات، المصاحف، الكتب، مع روابط تحميل مباشرة.',
    path: '/',
    active: 'home',
    schema,
    content: `<section class="hero">
      <p class="eyebrow">مكتبة مستقلة · روابط مباشرة</p>
      <h1>أرشيف إصدارات مجمع الملك فهد</h1>
      <p class="lead">صفحات عربية واضحة لكل عدد مجلة، وترجمة، ومصحف، وكتاب. نعرض البيانات والحقوق والمصدر، وننقلك إلى الملف الأصلي للتحميل، دون تعديل.</p>
      <div class="stats">
        <div><b>${items.length}</b><span>مادة موثقة</span></div>
        <div><b>${groups.length}</b><span>مجموعة</span></div>
        <div><b>${escapeHtml(formatBytes(totalBytes))}</b><span>حجم المحتوى</span></div>
      </div>
      <div class="actions">
        <a class="button button--primary" href="/journal/">ابدأ بالمجلة</a>
        <a class="button" href="/translations/">تصفح الترجمات</a>
      </div>
    </section>

    <section class="section-block">
      <div class="section-head">
        <h2>المجموعات</h2>
        <p>كل مجموعة صفحة مستقلة، وكل مادة لها صفحة تفصيلية.</p>
      </div>
      <div class="group-grid">${groupCards}</div>
    </section>

    <section class="section-block steps">
      <h2>كيف تستفيد من الأرشيف؟</h2>
      <ol>
        <li><b>اختر المجموعة:</b> المجلة، الترجمات، المصاحف، أو الكتب.</li>
        <li><b>افتح صفحة المادة:</b> تجد الحجم والبصمة والمصدر ورابط التحميل.</li>
        <li><b>حمّل الملف:</b> من الأرشيف الخارجي أو من الرابط الأصلي إن تعذر الأول.</li>
      </ol>
    </section>

    ${faqSection('أسئلة شائعة', faqs)}`,
  })
}

function aboutPage() {
  const faqs = [
    {
      q: 'هل هذا الموقع الرسمي لمجمع الملك فهد؟',
      a: 'لا. هذا أرشيف مستقل يعرض صفحات وصفية وروابط، وليس الموقع الرسمي ولا تابعاً له. المرجع المعتمد لأحدث الإصدارات هو qurancomplex.gov.sa.',
    },
    {
      q: 'من أين تأتي البيانات والروابط؟',
      a: 'من أرشيف ملفات موقع المجمع (kfgqpc-resources) ومن روابط المصدر الرسمي المنشورة. نحفظ البيانات الوصفية محلياً ولا نعيد استضافة الملفات الكبيرة.',
    },
    {
      q: 'هل تعدلون النص القرآني أو ملفات PDF؟',
      a: 'لا. لا نعيد كتابة النص ولا نعدل الملفات. نصحح الوصف أو الرابط فقط عند الحاجة، ونحتفظ ببصمة الملف للتحقق.',
    },
    {
      q: 'كيف أبلغ عن رابط لا يعمل أو بيانات غير دقيقة؟',
      a: 'افتح بلاغاً في مستودع المشروع على GitHub. لا نعدل الملفات نفسها؛ نصحح الوصف أو الرابط فقط.',
    },
  ]
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteSchema(),
      {
        '@type': 'AboutPage',
        '@id': `${SITE}/about/#page`,
        name: 'عن الأرشيف والحقوق',
        url: `${SITE}/about/`,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE}/#website` },
      },
      breadcrumbSchema([
        { name: 'الرئيسية', path: '/' },
        { name: 'عن الأرشيف', path: '/about/' },
      ]),
      faqSchema(faqs, '/about/'),
    ],
  }
  return layout({
    title: 'عن الأرشيف والحقوق',
    description: 'تعريف بأرشيف إصدارات مجمع الملك فهد، ومصادر البيانات، وملاحظات الحقوق والاستخدام والتواصل.',
    path: '/about/',
    active: 'about',
    schema,
    content: `<section class="page-head">
      <p class="eyebrow">عن الأرشيف</p>
      <h1>أرشيف مستقل، وليس الموقع الرسمي</h1>
      <p class="lead">نجمع صفحات وصفية لإصدارات مجمع الملك فهد لطباعة المصحف الشريف، ونربطها بالملفات المنشورة، لتسهيل الوصول والبحث والتحميل.</p>
    </section>
    <section class="prose">
      <h2>ما الذي نقدمه؟</h2>
      <p>صفحة مستقلة لكل مادة: العنوان، اللغة أو الرواية، الحجم، اسم الملف، بصمة التحقق، تاريخ الأرشفة، ورابط التحميل. لا نعيد كتابة النص القرآني ولا نعدّل الملفات.</p>
      <h2>من أين تأتي البيانات؟</h2>
      <p>نعتمد على أرشيف ملفات موقع المجمع، وعلى روابط المصدر الرسمي. نحدّث الفهرس عندما تتوفر إصدارات جديدة، ونحتفظ بالبصمات للتحقق.</p>
      <h2>الحقوق</h2>
      <p>جميع المواد من إنتاج مجمع الملك فهد لطباعة المصحف الشريف، وجميع الحقوق محفوظة له. الروابط تشير إلى نسخ محفوظة كما نُشرت. إذا كنت تمثل جهة حقوق وتريد تصحيح رابط أو إزالة مادة، تواصل معنا عبر صفحة الإبلاغات في المستودع.</p>
      <h2>التصحيح والإبلاغ</h2>
      <p>إذا وجدت رابطاً لا يعمل أو بيانات غير دقيقة، افتح بلاغاً في مستودع المشروع. لا نعدّل الملفات نفسها؛ نصحح الوصف أو الرابط فقط.</p>
      <h2>الموقع الرسمي</h2>
      <p><a href="${OFFICIAL_SITE}" target="_blank" rel="noopener">qurancomplex.gov.sa</a> هو المرجع المعتمد لأحدث الإصدارات.</p>
    </section>
    ${faqSection('أسئلة شائعة', faqs)}`,
  })
}

function notFoundPage() {
  return layout({
    title: 'الصفحة غير موجودة',
    description: 'الصفحة المطلوبة غير موجودة في أرشيف المجمع.',
    path: '/404.html',
    noindex: true,
    content: `<section class="page-head">
      <p class="eyebrow">404</p>
      <h1>الصفحة غير موجودة</h1>
      <p class="lead">قد يكون الرابط قديماً أو تغيّر. ارجع إلى الصفحة الرئيسية أو ابحث في المجموعات.</p>
      <div class="actions"><a class="button button--primary" href="/">العودة إلى الأرشيف</a></div>
    </section>`,
  })
}

function sitemap() {
  const paths = [
    '/',
    '/journal/',
    '/translations/',
    '/mushaf/',
    '/books/',
    '/about/',
    ...items.map((item) => item.href),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `  <url><loc>${SITE}${path}</loc><lastmod>${generatedDate}</lastmod></url>`).join('\n')}
</urlset>
`
}

function llmsText() {
  const groupLines = groups.map((group) => `- [${group.titleAr}](${SITE}${group.href}): ${group.count} مادة، ${formatBytes(group.totalBytes)}.`).join('\n')
  return `# أرشيف إصدارات مجمع الملك فهد

> مكتبة مستقلة تجمع صفحات وصفية لإصدارات مجمع الملك فهد لطباعة المصحف الشريف: المجلة، الترجمات، المصاحف، الكتب. الروابط تشير إلى ملفات PDF محفوظة كما نُشرت، ولا نعدّل النص القرآني.

## المجموعات
${groupLines}

## الاستخدام
- كل مادة لها صفحة في الموقع، وملف PDF برابط مباشر.
- البيانات المنظمة: ${SITE}/catalog.json
- الموقع الرسمي: ${OFFICIAL_SITE}
- ملاحظة الحقوق: جميع المواد للمجمع، وهذا الموقع مستقل وغير تابع له.

## مصطلحات
- المجلة: مجلة البحوث والدراسات القرآنية.
- الترجمات: ترجمات معاني القرآن الكريم.
- المصاحف: مصحف المدينة النبوية برواية حفص والروايات الأخرى.
`
}

await rm(DIST, { recursive: true, force: true })
await mkdir(DIST, { recursive: true })

await copyFile(resolve(SRC, 'styles.css'), resolve(DIST, 'styles.css'))
await copyFile(resolve(SRC, 'client.js'), resolve(DIST, 'client.js'))
await copyFile(resolve(SRC, 'icon.svg'), resolve(DIST, 'icon.svg'))
if (existsSync(COVERS_DIR)) {
  await cp(COVERS_DIR, resolve(DIST, 'covers'), { recursive: true })
}

const sectionItems = {
  journal: items.filter((item) => item.section === 'journal'),
  translations: items.filter((item) => item.section === 'translations'),
  mushaf: items.filter((item) => item.section === 'mushaf'),
  books: items.filter((item) => item.section === 'books'),
}

await writeFile(resolve(DIST, 'index.html'), homePage(), 'utf8')
await mkdir(resolve(DIST, 'about'), { recursive: true })
await writeFile(resolve(DIST, 'about', 'index.html'), aboutPage(), 'utf8')

await mkdir(resolve(DIST, 'journal'), { recursive: true })
await writeFile(resolve(DIST, 'journal', 'index.html'), listPage({
  section: 'journal',
  title: SECTION_META.journal.titleLong,
  description: SECTION_META.journal.description,
  sections: [{ title: '', items: sectionItems.journal }],
}), 'utf8')

await mkdir(resolve(DIST, 'translations'), { recursive: true })
const translationCategories = [...new Set(sectionItems.translations.map((item) => item.category).filter(Boolean))]
await writeFile(resolve(DIST, 'translations', 'index.html'), listPage({
  section: 'translations',
  title: SECTION_META.translations.titleLong,
  description: SECTION_META.translations.description,
  sections: translationCategories.length
    ? translationCategories.map((category) => ({
      title: category,
      items: sectionItems.translations.filter((item) => item.category === category),
    }))
    : [{ title: '', items: sectionItems.translations }],
}), 'utf8')

await mkdir(resolve(DIST, 'mushaf'), { recursive: true })
await writeFile(resolve(DIST, 'mushaf', 'index.html'), listPage({
  section: 'mushaf',
  title: SECTION_META.mushaf.titleLong,
  description: SECTION_META.mushaf.description,
  sections: [
    { title: 'إصدارات مصحف حفص', items: sectionItems.mushaf.filter((item) => item.subgroup === 'hafs') },
    { title: 'مصاحف الروايات الأخرى', items: sectionItems.mushaf.filter((item) => item.subgroup === 'riwayat') },
  ],
}), 'utf8')

await mkdir(resolve(DIST, 'books'), { recursive: true })
await writeFile(resolve(DIST, 'books', 'index.html'), listPage({
  section: 'books',
  title: SECTION_META.books.titleLong,
  description: SECTION_META.books.description,
  sections: [
    { title: 'كتب التفسير وعلوم القرآن', items: sectionItems.books.filter((item) => item.subgroup === 'tafsir') },
    { title: 'كتب أخرى', items: sectionItems.books.filter((item) => item.subgroup === 'other') },
    { title: 'الكتيبات', items: sectionItems.books.filter((item) => item.subgroup === 'booklets') },
  ],
}), 'utf8')

for (const item of items) {
  const output = resolve(DIST, `.${item.href}index.html`)
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, detailPage(item), 'utf8')
}

await writeFile(resolve(DIST, 'sitemap.xml'), sitemap(), 'utf8')
await writeFile(resolve(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`, 'utf8')
await writeFile(resolve(DIST, 'llms.txt'), llmsText(), 'utf8')
await writeFile(resolve(DIST, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n', 'utf8')
await writeFile(resolve(DIST, '404.html'), notFoundPage(), 'utf8')
await writeFile(resolve(DIST, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/styles.css
  Cache-Control: public, max-age=3600
/client.js
  Cache-Control: public, max-age=3600
/icon.svg
  Cache-Control: public, max-age=86400
/covers/*
  Cache-Control: public, max-age=86400
`, 'utf8')

console.log(`تم بناء ${items.length} صفحة مادة + الصفحات الرئيسية في ${DIST}`)
