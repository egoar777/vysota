import { chairs, tableGroups } from './layout.js'
import { animate } from './motion.js'
import { spacePhoto } from './theme.js'

const $ = (selector) => document.querySelector(selector)
const dialog = $('dialog')
const content = $('.dialog-body')
const error = (message) => {
  $('#error').textContent = message
}
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const close = () => dialog.close()
let page = 0

export function showDialog(html, photo = false) {
  page++
  dialog.classList.toggle('photo', photo)
  content.innerHTML = html
  error('')
  if (!dialog.open) dialog.showModal()
  else animate(content, [{ opacity: 0.35, translate: '0 9px' }, { opacity: 1, translate: 'none' }], {
    duration: 300,
  })
  dialog.scrollTop = 0
  // The dialog stays open when a new step replaces the previous form.
  const initialFocus =
    content.querySelector('[data-focus]') || content.querySelector('#dialog-title[tabindex]') || $('.close')
  initialFocus.focus({ preventScroll: true })
}
$('.close').onclick = close
dialog.onclose = async () => {
  if (dialog.open) return
  const closed = ++page
  // Keep the content during the native exit transition, including Escape.
  await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
  if (!dialog.open && closed === page) content.replaceChildren()
}
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return
  const { top, bottom, left, right } = dialog.getBoundingClientRect()
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close()
})

async function api(url, method = 'GET', data = {}) {
  let res
  try {
    res = await fetch(
      '/api/' + url,
      method === 'GET'
        ? {}
        : {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          },
    )
  } catch {
    throw Error('Нет соединения с сервером. Проверьте подключение.')
  }
  const value = await res.json()
  if (!res.ok) throw Object.assign(Error(value.message), { status: res.status })
  return value
}
const minsk = (ms) => new Date(ms + 3 * 3600000).toISOString()
const visitTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Minsk',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const formatVisit = (from, until) => visitTime.formatRange(new Date(from), new Date(until))
const title = (name) => '<h2 id="dialog-title" tabindex="-1">' + name + '</h2>'

export function initBooking(spaces) {
  const zone = $('#zone'),
    date = $('#date'),
    start = $('#start-time'),
    end = $('#end-time')
  const seats = $('#seats'),
    next = $('#continue'),
    status = $('#availability')
  const area = $('.seat-area')
  const mapButton = $('#show-map')
  const listButton = $('#show-list')
  const inspect = $('#inspect-seat')
  const timeNote = $('#time-note')
  const roomState = $('#room-state')
  const zoom = $('#seat-zoom')
  const scroller = $('.seat-scroll')
  const codes = new Map(chairs().map((chair) => [chair.code, chair.zone]))
  const buttons = new Map()
  let floor,
    active,
    selected,
    room,
    wantedCode,
    preferMap = true,
    version = 0
  for (const { id, title } of spaces) zone.add(new Option(title, id))
  function defaults() {
    const now = Date.now()
    const soon = Math.ceil((now + 5 * 60000) / 1800000) * 1800000
    date.min = minsk(now).slice(0, 10)
    date.value = minsk(soon).slice(0, 10)
    start.value = minsk(soon).slice(11, 16)
    end.value = minsk(soon + 7200000).slice(11, 16)
  }
  function times() {
    if (!date.value || !start.value || !end.value) return null
    const overnight = start.value > end.value
    const last = overnight ? new Date(date.valueAsNumber + 86400000).toISOString().slice(0, 10) : date.value
    return { start: date.value + 'T' + start.value, end: last + 'T' + end.value }
  }
  function note(message) {
    status.textContent = message
  }
  function describeTime(timeslot) {
    let message
    const now = minsk(Date.now())
    date.min = now.slice(0, 10)
    if (!timeslot) message = 'Укажите дату, начало и окончание визита.'
    else if (timeslot.start <= now.slice(0, 16)) message = 'Выберите время начала в будущем.'
    else if (timeslot.start === timeslot.end) message = 'Начало и окончание не могут совпадать.'
    for (const field of [date, start, end]) {
      const invalid = !field.value || field.validity.rangeUnderflow ||
        (field === start && timeslot?.start <= now.slice(0, 16)) ||
        (field === end && start.value === end.value)
      field.setAttribute('aria-invalid', invalid)
    }
    timeNote.classList.toggle('invalid', !!message)
    if (message) {
      timeNote.textContent = message
      return false
    }
    const minutes = ((end.valueAsNumber - start.valueAsNumber + 86400000) / 60000) % 1440
    const duration = [minutes >= 60 && Math.floor(minutes / 60) + ' ч', minutes % 60 && minutes % 60 + ' мин']
      .filter(Boolean).join(' ')
    const tomorrow = start.value > end.value ? ' · До ' + end.value + ' на следующий день' : ''
    timeNote.textContent = 'По Минску · ' + duration + tomorrow
    return true
  }
  function magnify(enlarged) {
    scroller.classList.toggle('enlarged', enlarged)
    zoom.setAttribute('aria-pressed', enlarged)
    zoom.querySelector('span').textContent = enlarged ? 'Весь зал' : 'Увеличить'
    zoom.querySelector('use').setAttribute('href', enlarged ? '#reset' : '#magnify')
    if (!enlarged) return
    const pin = buttons.get(selected?.code)
    const center = pin ? pin.offsetLeft : scroller.scrollWidth / 2
    scroller.scrollLeft = center - scroller.clientWidth / 2
  }
  zoom.onclick = () => {
    const enlarge = !scroller.classList.contains('enlarged')
    magnify(enlarge)
    // Keep the bottom row and the zoom control in reach as the plan grows.
    const target = enlarge ? $('.chart') : $('#booking')
    target.scrollIntoView({ block: enlarge ? 'center' : 'start' })
  }

  function showSeats() {
    // A missing model or a new database seat without coordinates must never block booking.
    const mapped = floor !== null && (room
      ? codes.get(room.code) === active.id
      : [...buttons.keys()].every((code) => codes.get(code) === active.id))
    const useMap = mapped && (!!room || preferMap)
    $('.seat-modes').hidden = !mapped || !buttons.size
    $('.legend').hidden = !buttons.size
    roomState.hidden = !room
    mapButton.setAttribute('aria-pressed', useMap)
    listButton.setAttribute('aria-pressed', !useMap)
    area.classList.toggle('mapped', useMap)
    area.classList.toggle('loading-map', useMap && !floor)
    area.classList.toggle('empty', !room && !buttons.size)
    inspect.hidden = !floor || !mapped || (!room && !buttons.size)
    zoom.hidden = !useMap || !floor || active.id !== 1 || !buttons.size
    if (zoom.hidden && scroller.classList.contains('enlarged')) magnify(false)
    if (useMap && floor) floor.bookingPlan.show(active.id, buttons)
  }
  function setFloor(scene) {
    floor = scene
    showSeats()
  }
  mapButton.onclick = () => {
    preferMap = true
    showSeats()
  }
  listButton.onclick = () => {
    preferMap = false
    showSeats()
  }
  inspect.onclick = () => floor?.inspect(active.id, selected?.code)
  function showSelection() {
    $('#seating-title').textContent = active.id === 3 || active.id === 4
      ? active.title
      : selected
        ? 'Место ' + selected.code
        : 'Выберите место'
    const visit = ['Осмотреть зал', 'Осмотреть кабинет', 'Осмотреть комнату', 'Осмотреть кабинет']
    inspect.querySelector('span').textContent =
      selected && active.id !== 3 ? 'Вид с места' : visit[active.id - 1]
    next.querySelector('span').textContent = selected ? 'Продолжить · ' + selected.code : 'Продолжить'
  }
  function choose(button, seat) {
    selected = seat
    wantedCode = seat.code
    note('')
    showSelection()
    for (const el of buttons.values()) {
      el.setAttribute('aria-pressed', el === button)
      el.tabIndex = el === button ? 0 : -1
    }
    next.disabled = false
  }
  // Follow the displayed rows, including when a table wraps in list mode.
  seats.addEventListener('keydown', (event) => {
    const key = event.key
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return
    const origin = event.target.closest('button')
    if (!origin) return
    event.preventDefault()
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
    const direction = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
    let closest, distance = Infinity
    const available = [...seats.querySelectorAll('button:enabled')]
    for (const button of available) {
      if (button === origin) continue
      const dx = button.offsetLeft - origin.offsetLeft
      const dy = button.offsetTop - origin.offsetTop
      const along = (horizontal ? dx : dy) * direction
      const across = Math.abs(horizontal ? dy : dx)
      const score = along + 3 * across
      if (along > across && score < distance) {
        closest = button
        distance = score
      }
    }
    // At a row edge, continue in reading order, even if intervening seats are busy.
    if (!closest && horizontal) {
      closest = available[available.indexOf(origin) + direction]
    }
    if (closest) {
      origin.tabIndex = -1
      closest.tabIndex = 0
      closest.focus()
    }
  })
  async function refresh(keep = false, code) {
    const check = ++version
    // Keep the intended seat across intermediate/empty values from native time pickers.
    if (!keep) wantedCode = code
    active = spaces.find((space) => space.id === Number(zone.value))
    const timeslot = times()
    for (const field of [date, start, end]) {
      field.parentElement.dataset.display = field.value.split('-').reverse().join('.')
    }
    next.disabled = true
    selected = null
    room = null
    seats.replaceChildren()
    $('#free').textContent = ''
    buttons.clear()
    showSelection()
    showSeats()
    if (!describeTime(timeslot)) {
      note('Здесь появятся свободные места.')
      if (timeslot && timeslot.start <= minsk(Date.now()).slice(0, 16)) {
        const reset = document.createElement('button')
        reset.textContent = 'Выбрать ближайшее время'
        reset.onclick = () => {
          defaults()
          refresh(true)
        }
        status.append(reset)
      }
      return
    }
    note('Проверяем свободные места…')
    try {
      const result = await api('places?' + new URLSearchParams(timeslot))
      if (check !== version) return
      const space = result.find((item) => item.id === active.id)
      if (!space?.seats.length) return note('В этой зоне пока нет мест.')
      const total = space.seats.length
      const free = space.seats.filter((seat) => !seat.busy)
      seats.className = total === 1 ? 'solo' : total <= 4 ? 'small' : 'grid'
      note(free.length ? '' : 'Попробуйте другое время или пространство.')
      if (total === 1) {
        // A whole room has no choice of chairs. Keep its view unobstructed.
        room = space.seats[0]
        $('#free').textContent = active.id === 3 ? 'Вся комната · до 8 человек' : active.info
        roomState.classList.toggle('busy', room.busy)
        roomState.textContent = room.busy ? 'Занято' : 'Свободно'
        const image = new Image()
        image.alt = active.title
        image.dataset.space = active.file
        image.src = spacePhoto(active.file)
        seats.append(image)
        showSeats()
        if (!room.busy) choose(null, room)
        return
      }
      $('#free').textContent = 'Свободно ' + free.length + ' из ' + total
      let preselect
      for (const seat of space.seats) {
        const button = document.createElement('button')
        button.className = 'seat'
        const label = document.createElement('span')
        label.textContent = seat.code
        button.append(label)
        button.dataset.number = seat.code.slice(2)
        button.title = seat.code + (seat.busy ? ' · Занято' : '')
        button.disabled = seat.busy
        button.tabIndex = -1
        button.setAttribute('aria-pressed', 'false')
        button.setAttribute('aria-label', seat.code + (seat.busy ? ' · занято' : ''))
        button.onclick = () => choose(button, seat)
        buttons.set(seat.code, button)
        if (!seat.busy && seat.code === wantedCode) preselect = seat
      }
      const choice = preselect && buttons.get(preselect.code)
      const remaining = new Map(buttons)
      for (const [i, codes] of tableGroups(active.id).entries()) {
        const table = document.createElement('div')
        table.className = 'seat-table'
        table.setAttribute('role', 'group')
        table.setAttribute('aria-label', 'Стол ' + (i + 1))
        for (const code of codes) {
          if (buttons.has(code)) table.append(buttons.get(code))
          remaining.delete(code)
        }
        if (table.childElementCount) seats.append(table)
      }
      seats.append(...remaining.values())
      showSeats()
      if (choice) choose(choice, preselect)
      else if (free.length) seats.querySelector('button:enabled').tabIndex = 0
      if (wantedCode && !selected && free.length)
        note('Место ' + wantedCode + ' занято. Выберите другое место или время.')
    } catch (e) {
      if (check !== version) return
      note(e.message)
      const retry = document.createElement('button')
      retry.textContent = e.status === 400 ? 'Сбросить время' : 'Повторить'
      retry.onclick = () => {
        if (e.status === 400) defaults()
        refresh(true)
      }
      status.append(retry)
    }
  }

  defaults()
  zone.onchange = () => refresh()
  for (const field of [date, start, end]) {
    field.setAttribute('aria-describedby', 'time-note')
    field.oninput = () => refresh(true)
  }
  refresh()
  const go = (id, code) => {
    if (id) zone.value = id
    if (times() && times().start <= minsk(Date.now()).slice(0, 16)) defaults()
    refresh(!code && Number(zone.value) === active.id, code)
    $('#booking').focus({ preventScroll: true })
    if (location.hash === '#booking') $('#booking').scrollIntoView()
    else location.hash = 'booking'
  }
  // Recheck long-open tabs before the visitor starts interacting.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !dialog.open) refresh(true)
  })
  document.querySelectorAll('a[href="#booking"]').forEach((link) =>
    link.addEventListener('click', () => {
      if (times() && times().start <= minsk(Date.now()).slice(0, 16)) defaults()
      refresh(true)
    }),
  )

  function auth(after, register = false, previous = '') {
    const description = after === mine
      ? 'Здесь можно проверить время визита или отменить бронь.'
      : 'Ваш выбор сохранится. После входа вы сможете проверить и подтвердить бронь.'
    showDialog(
      title(register ? 'Регистрация' : 'Вход') +
        `
      <p>${register ? 'Придумайте логин и пароль для доступа к вашим броням.' : description}</p>
      <form>
        <label>Логин<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="auth-error"
          required minlength="3" maxlength="64" placeholder="От 3 символов" ${previous ? '' : 'data-focus'}></label>
        <label for="password">Пароль</label>
        <div class="password-field">
          <input id="password" name="password" type="password" aria-describedby="auth-error" autocomplete="${register ? 'new-password' : 'current-password'}"
            required minlength="6" placeholder="От 6 символов" ${previous ? 'data-focus' : ''}>
          <button type="button" class="circle" aria-controls="password" aria-label="Показать пароль">
            <svg aria-hidden="true"><use href="#eye"/></svg>
          </button>
        </div>
        <p id="auth-error" role="alert"></p>
        <button type="submit" class="pill ink">${register ? 'Создать аккаунт' : 'Войти'}</button>
      </form>
      <p class="auth-switch">${register ? 'Есть аккаунт?' : 'Нет аккаунта?'}
        <button class="text" id="switch">${register ? 'Войти' : 'Зарегистрироваться'}</button>
      </p>`,
    )
    const form = content.querySelector('form')
    const { login, password } = form.elements
    const reveal = form.querySelector('[aria-controls="password"]')
    const submit = form.querySelector('[type="submit"]')
    const switchMode = $('#switch')
    const authError = $('#auth-error')
    login.value = previous
    const current = page
    switchMode.onclick = () => auth(after, !register, login.value)
    reveal.onclick = () => {
      const show = password.type === 'password'
      password.type = show ? 'text' : 'password'
      reveal.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль')
      reveal.querySelector('use').setAttribute('href', show ? '#eye-off' : '#eye')
    }
    form.oninput = () => {
      authError.textContent = ''
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (submit.disabled) return
      authError.textContent = ''
      submit.disabled = switchMode.disabled = true
      submit.textContent = register ? 'Создаём аккаунт…' : 'Входим…'
      try {
        await api('session', 'POST', { ...Object.fromEntries(new FormData(form)), register })
        if (current === page) after()
      } catch (err) {
        if (current !== page) return
        submit.disabled = switchMode.disabled = false
        submit.textContent = register ? 'Создать аккаунт' : 'Войти'
        if (err.status === 401) password.focus()
        else if (err.status === 409) login.focus()
        else submit.focus()
        authError.textContent = err.message
      }
    }
  }

  function cancel(booking) {
    showDialog(
      title('Отменить бронь?') +
        `
      <article class="visit">
        <strong>${escape(booking.name)} · ${escape(booking.code)}</strong>
        <p>${formatVisit(booking.starts_at, booking.ends_at)}</p>
      </article>
      <p>После отмены это время смогут выбрать другие гости.</p>
      <button class="pill ink" id="keep" data-focus>Оставить бронь</button>
      <button class="pill danger" id="cancel">Отменить бронь</button>`,
    )
    const keep = $('#keep')
    keep.onclick = () => mine()
    const current = page
    $('#cancel').onclick = async (event) => {
      const target = event.currentTarget
      error('')
      target.disabled = keep.disabled = true
      target.textContent = 'Отменяем…'
      try {
        await api('bookings/' + booking.id, 'DELETE')
        refresh(true)
        if (current === page) mine('Бронь №' + booking.id + ' отменена')
      } catch (err) {
        if (current !== page) return
        if (err.status === 401) return auth(mine)
        keep.disabled = false
        if (err.status === 404) {
          target.hidden = true
          keep.textContent = 'К моим броням'
        } else {
          target.disabled = false
          target.textContent = 'Отменить бронь'
        }
        keep.focus()
        error(err.message)
      }
    }
  }

  async function mine(notice = '') {
    showDialog(title('Мои брони') + '<p role="status">Загружаем…</p>')
    const current = page
    try {
      const user = await api('account')
      if (current !== page) return
      if (!user) return auth(mine)
      const now = Date.now()
      const active = (b) => !b.cancelled_at && Date.parse(b.ends_at) > now
      const upcoming = user.bookings.filter(active).reverse()
      const past = user.bookings.filter((b) => !active(b))
      const item = (b) => `<article>
        <strong id="place-${b.id}">${escape(b.name)} · ${escape(b.code)}</strong>
        <p id="visit-${b.id}">${formatVisit(b.starts_at, b.ends_at)}</p>
        ${active(b)
          ? `<button data-cancel="${b.id}" aria-describedby="place-${b.id} visit-${b.id}">Отменить бронь</button>`
          : '<small>' + (b.cancelled_at ? 'Отменена' : 'Завершена') + '</small>'}
      </article>`
      showDialog(
        title('Мои брони') +
          `<div class="account-row"><p>${escape(user.login)}</p><button class="text" id="logout">Выйти</button></div>
          ${notice ? '<p class="notice" role="status">' + escape(notice) + '</p>' : ''}
          <p>${upcoming.length ? 'Время указано по Минску' : 'Активных броней пока нет.'}</p>
          ${upcoming.map(item).join('')}
          ${past.length ? '<details><summary>История бронирований · ' + past.length + '</summary>' + past.map(item).join('') + '</details>' : ''}
          <button class="pill ink" id="another">Выбрать место</button>`,
      )
      const stage = page
      content.querySelectorAll('[data-cancel]').forEach((button) => {
        button.onclick = () => cancel(upcoming.find((b) => b.id === Number(button.dataset.cancel)))
      })
      $('#another').onclick = () => {
        close()
        go()
      }
      $('#logout').onclick = async (event) => {
        const target = event.currentTarget
        target.disabled = true
        try {
          await api('session', 'DELETE')
          if (stage === page) close()
        } catch (err) {
          if (stage !== page) return
          target.disabled = false
          error(err.message)
        }
      }
    } catch (err) {
      if (current === page) {
        showDialog(title('Мои брони') + '<button id="retry" class="pill ink">Повторить</button>')
        error(err.message)
        $('#retry').onclick = () => mine(notice)
      }
    }
  }
  for (const button of document.querySelectorAll('[data-account]')) button.onclick = () => mine()

  async function review(request, label) {
    showDialog(title('Проверка брони') + '<p role="status">Проверяем данные…</p>')
    const current = page
    try {
      const user = await api('account')
      if (current !== page) return
      if (!user) return auth(() => review(request, label))
      const summary = `<article class="visit"><strong>${escape(label)}</strong>
        <p>${formatVisit(request.start + ':00+03:00', request.end + ':00+03:00')}</p>
        <p>Минск · Royal Plaza · 24-й этаж</p></article>`
      showDialog(
        title('Проверка брони') +
          summary +
          '<button id="confirm" class="pill ink">Подтвердить бронь</button><button id="edit" class="text">Изменить детали</button>',
      )
      const edit = $('#edit')
      edit.onclick = close
      const stage = page
      $('#confirm').onclick = async (event) => {
        const target = event.currentTarget
        error('')
        target.disabled = edit.disabled = true
        target.textContent = 'Подтверждаем…'
        try {
          const saved = await api('bookings', 'POST', request)
          refresh()
          if (stage !== page) return
          showDialog(
            '<div class="success"><svg><use href="#check"/></svg></div>' +
              title('Место за вами') +
              '<p>Бронь №' +
              saved.id +
              ' подтверждена</p>' +
              summary +
              '<button class="pill ink" id="saved">Мои брони</button>',
          )
          $('#saved').onclick = () => mine()
        } catch (err) {
          if (stage !== page) return
          if (err.status === 401) return auth(() => review(request, label))
          edit.disabled = false
          if ([400, 404, 409].includes(err.status)) {
            refresh()
            target.hidden = true
            edit.className = 'pill ink'
            edit.textContent = 'Вернуться к выбору'
            edit.focus()
          } else {
            target.disabled = false
            target.textContent = 'Подтвердить бронь'
            target.focus()
          }
          error(err.message)
        }
      }
    } catch (err) {
      if (current === page) {
        showDialog(title('Проверка брони') + '<button id="retry" class="pill ink">Повторить</button>')
        error(err.message)
        $('#retry').onclick = () => review(request, label)
      }
    }
  }
  next.onclick = () => {
    if (selected && times())
      review({ seat: selected.id, ...times() }, zone.selectedOptions[0].text + ' · ' + selected.code)
  }
  return { book: go, setFloor }
}
