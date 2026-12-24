import { initBooking, showDialog } from './booking.js'
import { watchTowerTime } from './tower-time.js'
import { applyTheme, spacePhoto } from './theme.js'
import { initMotion, reduced, showWalkCover, animate, waitForScroll } from './motion.js'

const $ = (selector) => document.querySelector(selector)
const all = (selector) => Array.from(document.querySelectorAll(selector))
const spaces = [
  {
    id: 1,
    file: 'hall',
    title: 'Открытый зал',
    info: '36 мест',
    text: 'Шесть общих столов у окон. Для звонков есть три кабины рядом с переговорной.',
  },
  {
    id: 2,
    file: 'study',
    title: 'Тихий кабинет',
    info: '4 места',
    text: 'Кабинет за стеклянной перегородкой. Здесь работают без звонков.',
  },
  {
    id: 3,
    file: 'meeting',
    title: 'Переговорная',
    info: 'до 8 человек',
    text: 'Отдельная комната с большим столом и экраном для презентаций. Бронируется целиком.',
  },
  {
    id: 4,
    file: 'view',
    title: 'Панорама',
    info: '1 место',
    text: 'Кабинет с раздвижной дверью. Стол стоит у окна с видом на Свислочь.',
  },
]
const { book, setFloor } = initBooking(spaces)
const header = $('header')
const menu = $('#menu')
const nav = $('#nav')
function toggleMenu(open) {
  if (header.classList.contains('open') === open) return
  header.classList.toggle('open', open)
  menu.setAttribute('aria-expanded', open)
  menu.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню')
  if (open) nav.firstElementChild.focus({ preventScroll: true })
}
menu.onclick = () => toggleMenu(!header.classList.contains('open'))
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && header.classList.contains('open')) {
    toggleMenu(false)
    menu.focus({ preventScroll: true })
  }
})
matchMedia('(max-width: 930px)').addEventListener('change', () => toggleMenu(false))
document.addEventListener('focusin', (event) => {
  if (!header.contains(event.target)) toggleMenu(false)
})
document.addEventListener('click', (event) => {
  if (!menu.contains(event.target)) toggleMenu(false)
})
const sections = all('.screen')
const links = all('nav a')

// Only a refresh should resume the last scroll. New visits and history
// navigation keep the browser's normal handling of links and anchors.
const positionKey = 'vysota:scroll:' + location.pathname + location.search
window.addEventListener('pagehide', () => {
  try {
    sessionStorage.setItem(positionKey, String(window.scrollY))
  } catch {
    // The browser can still restore the page when storage is disabled.
  }
})

function resumeScroll() {
  if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') return
  let saved
  try {
    saved = sessionStorage.getItem(positionKey)
  } catch {
    return
  }
  if (saved === null || !Number.isFinite(Number(saved))) return

  // A fragment can point to an earlier menu selection after manual scrolling.
  // Apply the saved offset after fragment navigation, without smooth scrolling.
  window.addEventListener('pageshow', () => {
    requestAnimationFrame(() => window.scrollTo({ top: Number(saved), behavior: 'instant' }))
  }, { once: true })
}
resumeScroll()

// Section heights change when a description opens, fonts load or seats wrap.
// Measure only on layout changes, never during a normal scroll.
let starts = [], currentSection, compact
const sectionSizes = new ResizeObserver(() => {
  starts = sections.map((section) => section.offsetTop)
  onScroll()
})
for (const section of sections) sectionSizes.observe(section, { box: 'border-box' })

function onScroll() {
  const y = window.scrollY
  if (compact !== (y > 50)) {
    compact = y > 50
    header.classList.toggle('compact', compact)
  }
  const section = sections[starts.findLastIndex((top) => top <= y + 74)] || sections[0]
  if (currentSection === section) return
  currentSection = section
  header.classList.toggle('light', document.documentElement.dataset.theme === 'light' && section.classList.contains('pale'))
  for (const link of links) {
    if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
}
window.addEventListener('scroll', onScroll, { passive: true })

// Always keep the visible image under the incoming frame until it has decoded.
// An older request finishing late cannot replace a more recent selection.
function gallery(host) {
  let request = 0
  return async (space, direction, ready) => {
    const id = ++request
    const next = new Image()
    next.alt = space.title
    next.dataset.space = space.file
    try {
      // A theme change may finish before a pending slide has decoded.
      do {
        next.src = spacePhoto(space.file)
        await next.decode()
      } while (id === request && next.getAttribute('src') !== spacePhoto(space.file))
    } catch {
      return
    }
    if (id !== request) return
    const old = [...host.querySelectorAll('img')]
    old.forEach((image) => image.setAttribute('aria-hidden', 'true'))
    host.insertBefore(next, host.querySelector(':scope > .circle'))
    ready?.()
    if (!reduced.matches) {
      const fade = animate(next, [{ opacity: 0 }, { opacity: 1 }], {
        duration: 480,
        easing: 'cubic-bezier(.33,0,.2,1)',
      })
      animate(next, [{ transform: `translateX(${direction * 1.4}%) scale(1.06)` }, { transform: 'none' }], {
        duration: 1050,
      })
      await fade.finished.catch(() => {})
    }
    old.forEach((image) => image.remove())
  }
}
function controls(host, change) {
  host.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      change(e.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  let touch
  host.addEventListener(
    'touchstart',
    (event) => {
      touch = event.touches.length === 1 ? event.touches[0] : null
    },
    { passive: true },
  )
  host.addEventListener(
    'touchend',
    (event) => {
      if (!touch || event.touches.length) return
      const dx = event.changedTouches[0].clientX - touch.clientX
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(event.changedTouches[0].clientY - touch.clientY) * 2)
        change(dx > 0 ? -1 : 1)
      touch = null
    },
    { passive: true },
  )
}
const slides = [spaces[3], ...spaces.slice(0, 3)]
const heroPhoto = gallery($('.photos'))
const thumbnails = slides.map((space, index) => {
  const button = document.createElement('button')
  button.setAttribute('aria-label', 'Показать интерьер · ' + space.title)
  button.setAttribute('aria-pressed', index === 0)
  const image = new Image()
  image.alt = ''
  image.loading = 'lazy'
  image.fetchPriority = 'low'
  image.dataset.space = space.file
  image.dataset.thumbnail = space.id
  button.append(image)
  button.onclick = () => {
    if (slide !== index) changeSlide(index - slide)
  }
  $('.thumbnails').append(button)
  return button
})
let slide = 0,
  shown = slides[0]
function changeSlide(by) {
  slide = (slide + by + slides.length) % slides.length
  const space = slides[slide]
  heroPhoto(space, Math.sign(by), () => {
    shown = space
    $('.hero').classList.toggle('bright', slide !== 0)
    thumbnails.forEach((button, index) => button.setAttribute('aria-pressed', index === slide))
    $('#space-info').textContent = space.info
    $('#space-name').textContent = space.title
    animate($('.hero-place'), [{ opacity: 0, translate: '0 9px' }, { opacity: 1, translate: 'none' }], {
      duration: 420,
    })
  })
}
$('#prev').onclick = () => changeSlide(-1)
$('#next').onclick = () => changeSlide(1)
$('#start').onclick = () => book(shown.id)
controls($('.hero'), changeSlide)

const bookingAction = (space) => space.id >= 3 ? 'Выбрать время' : 'Выбрать место'
let preview = spaces[0]
const showPreview = gallery($('.preview'))
const options = $('#options')
for (const space of spaces) {
  const row = document.createElement('div')
  row.className = 'option'
  row.innerHTML = `
    <button aria-expanded="${space === preview}" aria-controls="description-${space.id}">
      ${space.title} <small>${space.info}</small><svg><use href="#chevron"/></svg>
    </button>
    <div class="details" id="description-${space.id}"><div>
      <p>${space.text}</p>
      <button class="pill ink">${bookingAction(space)} <svg><use href="#arrow"/></svg></button>
    </div></div>`
  const toggle = row.firstElementChild
  const details = row.querySelector('.details')
  details.inert = space !== preview
  toggle.onclick = () => {
    if (space === preview) {
      details.inert = !details.inert
      toggle.setAttribute('aria-expanded', !details.inert)
      return
    }
    const direction = Math.sign(space.id - preview.id)
    preview = space
    $('#zoom').setAttribute('aria-label', 'Увеличить фото · ' + space.title)
    for (const btn of all('.option>button')) {
      btn.setAttribute('aria-expanded', btn === toggle)
      btn.nextElementSibling.inert = btn !== toggle
    }
    showPreview(space, direction)
  }
  row.querySelector('.details button').onclick = () => book(space.id)
  options.append(row)
}
$('#zoom').onclick = () =>
  showDialog(
    `<img data-space="${preview.file}" src="${spacePhoto(preview.file)}" alt=""><h2 id="dialog-title">${preview.title}</h2>`,
    true,
  )

let selected = spaces[0]
const model = $('#model')
const buttons = $('.plan-options')
let scene
function selectZone(space, zoom = false) {
  selected = space
  $('#from-plan span').textContent = bookingAction(space)
  for (const el of all('#plan [data-id]')) el.setAttribute('aria-pressed', Number(el.dataset.id) === space.id)
  scene?.focus(space.id, zoom)
}
for (const space of spaces) {
  const button = document.createElement('button')
  button.dataset.id = space.id
  button.innerHTML = `<i>${space.id}</i> ${space.title}`
  button.onclick = () => {
    selectZone(space, true)
    if (!scene)
      loadFloor().then((tour) => {
        if (selected === space) tour?.focus(space.id, true)
      })
  }
  buttons.append(button)
}
selectZone(selected)
$('#from-plan').onclick = () => book(selected.id)

function lazy(element, load, ahead = 500) {
  let near, pending = false
  const observer = new IntersectionObserver(
    async (entries) => {
      near = entries.at(-1).isIntersecting
      if (!near || pending) return
      pending = true
      await waitForScroll()
      pending = false
      if (!near) return
      observer.disconnect()
      load()
    },
    { rootMargin: `-64px 0px ${ahead}px` },
  )
  observer.observe(element)
}
const tower = $('#tower')
const walk = $('#walk')
const bindLighting = watchTowerTime(tower, reduced, (theme) => {
  applyTheme(theme)
  currentSection = null
  onScroll()
})
function staticTower() {
  bindLighting(null)
  $('.tower-view').classList.add('fallback')
  $('#tower-state').hidden = true
}
$('#facade').addEventListener('rendererror', staticTower)
lazy(tower, async () => {
  try {
    const { mountTower } = await import('./tower.js')
    await mountTower(reduced, bindLighting)
  } catch (e) {
    console.warn('Башня', e)
    staticTower()
  }
})

let loading
function staticFloor() {
  bindLighting(null, walk)
  scene?.stop()
  scene = null
  setFloor(null)
  loading = Promise.resolve(null)
  model.classList.add('fallback')
  model.classList.remove('ready')
  $('.model-canvas').replaceChildren()
  $('.plan-cover').alt = 'План 24-го этажа'
  $('#labels').replaceChildren()
  $('.model-controls').hidden = true
  $('#plan-state').hidden = true
  $('.plan-copy p').textContent = 'Выберите зону из списка, чтобы перейти к бронированию.'
  $('.tower-copy .eyebrow').textContent = '24-й этаж'
  $('.tower-copy p').textContent = 'Откройте план 24-го этажа, чтобы выбрать рабочее место или переговорную.'
  $('nav a[href="#tower"]').textContent = 'Башня'
  if ($('#walk').open) {
    $('#walk').close()
    showDialog(
      '<h2 id="dialog-title">3D-тур недоступен</h2>' +
      '<p>Не удалось загрузить модель. Вы можете продолжить бронирование без 3D-тура.</p>' +
      '<button class="pill ink" id="use-list">' + bookingAction(selected) + '</button>',
    )
    $('#use-list').onclick = () => {
      $('dialog').close()
      book(selected.id)
    }
  }
  for (const button of all('[data-walk]')) button.hidden = true
}
$('.model-canvas').addEventListener('rendererror', staticFloor)
function loadFloor() {
  if (!loading)
    loading = import('./model.js')
      .then(async ({ mount }) => {
        scene = await mount(model, spaces, selectZone, reduced, book)
        bindLighting(scene.setNight, walk)
        setFloor(scene.bookingPlan ? scene : null)
        selectZone(selected)
        return scene
      })
      .catch((e) => {
        console.warn('Этаж', e)
        staticFloor()
      })
  return loading
}
// Keep the large interior from competing with the facade on entry to #tower.
lazy(model, loadFloor, 64)
lazy($('#booking'), loadFloor)
$('#end-tour').onclick = () => walk.close()
$('#leave-tour').onclick = () => {
  walk.close()
  scene?.returnToPlan()
  if (location.hash === '#plan') $('#plan').scrollIntoView()
  else location.hash = 'plan'
}
walk.onclose = () => {
  if (walk.open) return
  if (location.hash.startsWith('#walk/')) history.replaceState(null, '', location.pathname + location.search)
  walk.removeAttribute('aria-busy')
  scene?.stop()
}
async function openWalk(id) {
  const space = spaces.find((space) => String(space.id) === id)
  if (space) selectZone(space)
  if (!scene) showWalkCover(id)
  if (!walk.open) walk.showModal()
  $('#tour-book').disabled = true
  const tour = await loadFloor()
  if (!walk.open) return
  if (!tour) {
    $('#walk-state').textContent = 'Для прогулки нужен WebGL'
    return
  }
  tour.walk(id)
}
for (const button of all('[data-walk]')) {
  button.onclick = () => {
    const source = button.dataset.walk
    openWalk(source === 'lobby' ? source : String(source === 'shown' ? shown.id : selected.id))
  }
}

// Direct links use the same validated destinations and camera as the selector.
function visitRoom() {
  const id = location.hash.match(/^#walk\/(\w+)$/)?.[1]
  if (id && all('#destination option').some((option) => option.value === id)) openWalk(id)
  else if (walk.open) walk.close()
}
$('#destination').addEventListener('change', (event) => {
  if (location.hash.startsWith('#walk/')) history.replaceState(null, '', '#walk/' + event.target.value)
})
window.addEventListener('hashchange', visitRoom)
visitRoom()

initMotion()
