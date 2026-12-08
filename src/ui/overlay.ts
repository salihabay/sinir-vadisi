import { civilizations, modifiers, type Civilization } from '../game/simulation/civilizations'
import { defaultOpponentTempo, opponentTempos, type OpponentTempo } from '../game/simulation/opponentTempo'
import { roomCodePattern } from '../game/online/protocol'

const artUrl = new URL(`${import.meta.env.BASE_URL}art/civilizations.png`, document.baseURI).href
export const emblems = { zirve: '⛰', yesil: '❧', kum: '☀' } as const

function modifierList(civilization: Civilization): string {
  return [...modifiers]
    .sort((left, right) => civilization[right.key] - civilization[left.key])
    .map(({ key, label }) => {
      const percent = Math.round((civilization[key] - 1) * 100)
      const positive = percent > 0
      return `<li class="${positive ? 'positive' : 'negative'}">
        <span class="stat-marker" aria-hidden="true">${positive ? '↑' : '↓'}</span>
        <span>${label}</span><strong>${positive ? '+' : '−'}% ${Math.abs(percent)}</strong>
      </li>`
    }).join('')
}

interface SelectionOptions {
  online: boolean
  switchMode(online: boolean): void
  pick(civilization: Civilization, tempo: OpponentTempo, code?: string): void
  cancel(): void
  tempo?: OpponentTempo
  error?: string
}

export function showSelection(root: HTMLElement, options: SelectionOptions) {
  const { online, tempo = defaultOpponentTempo } = options
  root.innerHTML = `
    <section class="selection-screen" aria-labelledby="selection-title">
      <header class="masthead"><span class="brand-icon" aria-hidden="true">✦</span> SINIR VADİSİ</header>
      <div class="selection-inner">
        <div class="introduction">
          <div class="ornament" aria-hidden="true"><span></span>◆<span></span></div>
          <h1 id="selection-title">Medeniyet Seçimi</h1>
          <div class="mode-picker" role="group" aria-label="Oyun modu">
            <button type="button" class="text-button" data-mode="bot" aria-pressed="${!online}">Bot ile Oyna</button>
            <button type="button" class="text-button" data-mode="online" aria-pressed="${online}">Online Oyna</button>
          </div>
          ${online ? `<div class="tempo-setting room-setting">
            <label for="room-action">Oda</label>
            <select id="room-action"><option value="create">Oda oluştur</option><option value="join">Odaya katıl</option></select>
            <label for="room-code" data-code-label hidden>Oda kodu</label>
            <input id="room-code" type="text" maxlength="6" autocomplete="off" spellcheck="false" autocapitalize="characters" hidden>
          </div>` : `<div class="tempo-setting">
            <label for="opponent-tempo">Rakip zorluğu</label>
            <select id="opponent-tempo" aria-describedby="tempo-details">
              ${Object.entries(opponentTempos).map(([key, profile]) =>
                `<option value="${key}"${key === tempo ? ' selected' : ''}>${profile.label}</option>`).join('')}
            </select>
            <span id="tempo-details"></span>
          </div>`}
        </div>
        <div class="room-wait" data-room-wait hidden>
          <label for="share-room-code">Oda kodun</label>
          <input id="share-room-code" readonly aria-label="Paylaşılacak oda kodu">
          <button type="button" class="text-button" data-cancel-room>Odadan çık</button>
        </div>
        <p class="load-feedback" role="status"></p>
        <div class="civilizations" aria-label="Medeniyetler">
          ${civilizations.map((civilization, index) => `
            <article class="civilization" style="--faction:${civilization.color}">
              <div class="civilization-art" style="--art:url('${artUrl}'); --art-position:${index * 50}%"></div>
              <div class="civilization-body">
                <span class="civilization-emblem" aria-hidden="true">${emblems[civilization.id]}</span>
                <h2>${civilization.name}</h2>
                <p>${civilization.description}</p>
                <ul class="stats">${modifierList(civilization)}</ul>
                <button type="button" data-pick="${civilization.id}" aria-label="${civilization.name} ile başla">
                  Medeniyeti seç <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>`).join('')}
        </div>
      </div>
    </section>`

  const tempoSelect = root.querySelector<HTMLSelectElement>('#opponent-tempo')
  const tempoDetails = root.querySelector('#tempo-details')!
  const describeTempo = () => {
    if (!tempoSelect) return
    const profile = opponentTempos[tempoSelect.value as OpponentTempo]
    tempoDetails.textContent = profile.description
  }
  describeTempo()
  tempoSelect?.addEventListener('change', describeTempo)
  const roomAction = root.querySelector<HTMLSelectElement>('#room-action')
  const codeInput = root.querySelector<HTMLInputElement>('#room-code')
  const codeLabel = root.querySelector<HTMLElement>('[data-code-label]')
  const waiting = root.querySelector<HTMLElement>('[data-room-wait]')!
  const share = root.querySelector<HTMLInputElement>('#share-room-code')!
  const cancel = root.querySelector<HTMLButtonElement>('[data-cancel-room]')!
  const feedback = root.querySelector<HTMLElement>('.load-feedback')!
  feedback.textContent = options.error ?? ''
  const modes = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mode]'))
  for (const button of modes) button.addEventListener('click', () => {
    const next = button.dataset.mode === 'online'
    if (next !== online) options.switchMode(next)
  })
  roomAction?.addEventListener('change', () => {
    codeInput!.hidden = codeLabel!.hidden = roomAction.value !== 'join'
    if (!codeInput!.hidden) codeInput!.focus()
  })
  share.addEventListener('focus', () => share.select())
  cancel.addEventListener('click', options.cancel)

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-pick]'))
  buttons.forEach((button, index) => {
    button.addEventListener('click', () => {
      const code = roomAction?.value === 'join' ? codeInput!.value.trim().toUpperCase() : undefined
      if (code !== undefined && !roomCodePattern.test(code)) {
        feedback.textContent = 'Geçerli bir altı karakterli oda kodu gir.'
        codeInput!.focus()
        return
      }
      update(true, online ? 'Oda sunucusuna bağlanılıyor…' : 'Vadi yükleniyor…')
      options.pick(civilizations[index], tempoSelect ? tempoSelect.value as OpponentTempo : tempo, code)
    })
  })

  function update(busy: boolean, status: string, code = ''): void {
    for (const input of [...buttons, tempoSelect, roomAction, codeInput]) if (input) input.disabled = busy
    waiting.hidden = !online || !busy
    share.hidden = !code
    waiting.querySelector('label')!.hidden = !code
    share.value = code
    feedback.textContent = status
  }

  return update
}
