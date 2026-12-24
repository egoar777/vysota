const root = document.documentElement
const picker = document.querySelector('.theme')
const toggle = picker.querySelector('summary')
const choices = picker.querySelectorAll('button')
const cover = document.querySelector('.plan-cover')

// Native lazy loading can fetch this fourth-screen image on the first screen.
function showPlanCover() {
  cover.src = root.dataset.theme === 'dark' ? '/models/plan-night.webp' : '/models/plan.webp'
}
const coverObserver = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return
  coverObserver.disconnect()
  showPlanCover()
}, { rootMargin: '600px 0px' })
coverObserver.observe(cover)

export function spacePhoto(file) {
  return '/images/' + file + (root.dataset.theme === 'dark' ? '-night' : '') + '.webp'
}

export function applyTheme(theme) {
  root.dataset.theme = theme
  const dark = theme === 'dark'
  document.querySelector('meta[name="theme-color"]').content = dark ? '#111411' : '#f8f8f5'
  document.querySelector('.city img').src = dark ? '/views/river-night.webp' : '/images/city.webp'
  if (cover.hasAttribute('src')) showPlanCover()
  for (const image of document.querySelectorAll('img[data-space]')) {
    // The hero and the next section already request the panorama and hall.
    // Reuse the smaller tour covers for the two remaining thumbnails.
    const id = image.dataset.thumbnail
    const url = id === '2' || id === '3'
      ? '/images/walk-' + (dark ? 'night-' : '') + id + '.webp'
      : spacePhoto(image.dataset.space)
    if (image.getAttribute('src') !== url) image.src = url
  }
  for (const button of choices) {
    const active = button.dataset.mode === root.dataset.mode
    button.setAttribute('aria-pressed', active)
    if (active) {
      toggle.querySelector('use').setAttribute('href', button.querySelector('use').getAttribute('href'))
      toggle.setAttribute('aria-label', 'Тема оформления · ' + button.textContent)
    }
  }
}

function setMode(mode) {
  root.dataset.mode = mode
  document.dispatchEvent(new Event('modechange'))
}

for (const button of choices) {
  button.onclick = () => {
    const mode = button.dataset.mode
    setMode(mode)
    try {
      localStorage.setItem('vysota:theme', mode)
    } catch {
      // The selection still applies to this page when storage is disabled.
    }
    picker.open = false
    toggle.focus({ preventScroll: true })
  }
}
window.addEventListener('storage', ({ key, newValue }) => {
  if (key === 'vysota:theme' || key === null) {
    setMode(newValue === 'light' || newValue === 'auto' ? newValue : 'dark')
  }
})
picker.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && picker.open) {
    picker.open = false
    toggle.focus({ preventScroll: true })
  }
})
for (const type of ['click', 'focusin']) {
  document.addEventListener(type, (event) => {
    if (!picker.contains(event.target)) picker.open = false
  })
}
