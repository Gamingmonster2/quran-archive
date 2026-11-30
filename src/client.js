// بحث وتصفية بسيطة لقوائم الأرشيف
document.querySelectorAll('[data-search-input]').forEach(function (input) {
  const targetSelector = input.getAttribute('data-search-target')
  const target = targetSelector ? document.querySelector(targetSelector) : null
  if (!target) return

  const cards = Array.from(target.querySelectorAll('[data-search]'))
  const count = document.querySelector('[data-search-count]')
  const empty = target.querySelector('[data-empty]')

  input.addEventListener('input', function () {
    const query = input.value.trim().toLowerCase()
    let visible = 0

    cards.forEach(function (card) {
      const haystack = (card.getAttribute('data-search') || '').toLowerCase()
      const show = !query || haystack.includes(query)
      card.hidden = !show
      if (show) visible++
    })

    if (count) count.textContent = String(visible)
    if (empty) empty.hidden = visible !== 0
  })
})

// معاينة الملف داخل الموقع
const previewModal = document.querySelector('[data-preview-modal]')
const previewFrame = previewModal && previewModal.querySelector('[data-preview-frame]')
const previewTitle = previewModal && previewModal.querySelector('[data-preview-title]')
const previewOpen = previewModal && previewModal.querySelector('[data-preview-open]')
const previewClose = previewModal && previewModal.querySelector('[data-preview-close]')

function closePreview() {
  if (!previewModal) return
  previewModal.hidden = true
  if (previewFrame) previewFrame.src = 'about:blank'
}

document.querySelectorAll('[data-preview-url]').forEach(function (button) {
  button.addEventListener('click', function () {
    if (!previewModal) return
    if (previewFrame) previewFrame.src = button.getAttribute('data-preview-url')
    if (previewTitle) previewTitle.textContent = button.getAttribute('data-preview-title') || 'معاينة الملف'
    if (previewOpen) previewOpen.href = button.getAttribute('data-preview-url')
    previewModal.hidden = false
  })
})

if (previewClose) previewClose.addEventListener('click', closePreview)
if (previewModal) {
  previewModal.addEventListener('click', function (event) {
    if (event.target === previewModal) closePreview()
  })
}
document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') closePreview()
})
