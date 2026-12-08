import { buildable, buildingTypes, isSpecialUnit, resourceKeys, resourceNames, unitTypes, type BuildingType, type Cost, type UnitType } from '../game/simulation/catalog'
import { buildingUpgrades } from '../game/simulation/buildingUpgrades'
import { goldPerSecond } from '../game/simulation/controlPoints'
import { technologies, technologyKeys } from '../game/simulation/research'
import type { RtsMatch } from '../game/simulation/RtsMatch'
import type { MatchEvent } from '../game/simulation/entities'
import type { BattleAudio } from '../game/battleAudio'
import type { RoomConnection } from '../game/online/RoomConnection'
import { specialUnitArtUrl } from '../game/unitArt'
import { emblems } from './overlay'
import { mountMinimap, type MinimapCamera } from './minimap'

const integer = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 })
const resourceSymbols = { food: '❋', wood: '♧', gold: '◈' } as const
const units = Object.keys(unitTypes) as UnitType[]
const timeBonus = (multiplier: number) => `%${Math.round((1 - multiplier) * 100)} daha kısa`
const upgradeBenefits: Record<BuildingType, string> = {
  town: `${timeBonus(buildingUpgrades.town.trainingTime)} işçi eğitimi · +%${Math.round((buildingUpgrades.town.income - 1) * 100)} kaynak geliri · +${buildingUpgrades.town.population} nüfus`,
  barracks: `${timeBonus(buildingUpgrades.barracks.trainingTime)} birlik eğitimi · +%12 saldırı, +%10 azami can · Kuşatma Koçbaşı`,
  depot: `Teslimat başına +%${Math.round((buildingUpgrades.depot.delivery - 1) * 100)} kaynak`,
  tower: `${buildingUpgrades.tower.range} menzil · ${buildingUpgrades.tower.damage} temel hasar · ${decimal.format(buildingUpgrades.tower.interval)} sn/vuruş`,
  workshop: `${timeBonus(buildingUpgrades.workshop.researchTime)} araştırma süresi · Üç ileri araştırma`,
}

function formatCost(cost: Cost): string {
  return resourceKeys.flatMap((key) => cost[key] ? [`${cost[key]} ${resourceNames[key].toLocaleLowerCase('tr-TR')}`] : []).join(' · ')
}

function write(node: Element, value: string): void {
  if (node.textContent !== value) node.textContent = value
}

function battleNotice(event: MatchEvent): { text: string; priority: number; tone: string } | undefined {
  if (event.kind === 'raid-started') {
    return { text: `Rakip baskını başladı · ${event.count} birlik`, priority: 2, tone: 'warning' }
  }
  if (event.kind === 'point-captured') {
    return { text: event.side === 'player' ? `${event.name} ele geçirildi` : `Rakip ${event.name} noktasını aldı`,
      priority: 2, tone: event.side === 'player' ? 'success' : 'warning' }
  }
  if (event.kind === 'building-completed' && event.side === 'player') {
    return { text: `${buildingTypes[event.type].name} tamamlandı`, priority: 1, tone: 'success' }
  }
  if (event.kind === 'building-upgraded') {
    const prefix = event.side === 'rival' ? 'Rakip ' : ''
    return { text: `${prefix}${buildingTypes[event.type].name} Sv. 2 oldu`, priority: 2, tone: 'success' }
  }
  if (event.kind === 'research-completed' && event.side === 'player') {
    return { text: `${technologies[event.tech].name} araştırıldı`, priority: 1, tone: 'success' }
  }
  if (event.kind === 'building-destroyed') {
    const rival = event.side === 'rival'
    const name = rival && event.type === 'town' ? 'Rakip Karakol' :
      (rival ? 'Rakip ' : '') + buildingTypes[event.type].name
    return { text: `${name} yıkıldı`, priority: rival ? 2 : 3, tone: rival ? 'success' : 'warning' }
  }
}

export function showHud(
  root: HTMLElement, match: RtsMatch, onExit: () => void, onRestart: () => void, onHome: () => void,
  audio: BattleAudio, mapCamera: MinimapCamera, connection?: RoomConnection,
): (seconds: number) => void {
  const { civilization, economy, home, rivalBase } = match
  const roster = units.filter((type) => !isSpecialUnit(type) || type === match.specialUnitFor('player'))
  root.innerHTML = `
    <div class="hud" style="--faction:${civilization.color}">
      <div class="hud-header">
        <header class="hud-top">
          <div class="hud-faction">
            <span aria-hidden="true">${emblems[civilization.id]}</span>
            <div><small>Medeniyet</small><strong>${civilization.name}</strong></div>
          </div>
          <dl class="resource-bar" aria-label="Kaynaklar">${resourceKeys.map((key) => `
            <div><span aria-hidden="true">${resourceSymbols[key]}</span>
              <dt>${resourceNames[key]}</dt><dd data-resource="${key}"></dd>
            </div>`).join('')}
            <div class="population"><dt>Nüfus</dt><dd data-population></dd></div>
          </dl>
          <div class="hud-nav">
            <button type="button" class="hud-exit hud-audio" data-audio aria-pressed="${audio.enabled}">${audio.enabled ? 'Ses açık' : 'Ses kapalı'}</button>
            <button type="button" class="hud-exit" data-home title="H">Merkeze dön</button>
            <button type="button" class="hud-exit" data-exit>${connection ? 'Odadan çık' : 'Medeniyet seçimi'}</button>
          </div>
        </header>
        <section class="base-status" aria-label="Üs durumu">
          <div><span>Köy Merkezi</span><strong data-health="home"></strong>
            <progress aria-label="Köy Merkezi canı" max="${home.maxHealth}" value="${home.health}"></progress></div>
          <div class="rival-base"><span>Rakip Karakol</span><strong data-health="rival"></strong>
            <progress aria-label="Rakip Karakol canı" max="${rivalBase.maxHealth}" value="${rivalBase.health}"></progress></div>
        </section>
        ${connection ? '<p class="network-status" data-network role="status" aria-atomic="true"></p>' : ''}
        <p class="battle-feedback" data-battle-feedback role="status" aria-atomic="true"></p>
      </div>
      <div class="hud-bottom">
        <section class="command-panel" aria-labelledby="command-title">
          <div class="command-heading">
            <div class="command-subject"><img class="unit-portrait" data-unit-portrait alt="" hidden><h2 id="command-title"></h2></div>
            <span data-selection-summary></span>
          </div>
          <p class="command-description" data-context></p>
          <p class="unit-traits" data-unit-traits hidden></p>
          <div class="command-actions" data-build-list hidden>
            ${buildable.map((type) => `
              <button type="button" class="action-button" data-build="${type}">
                <strong>${buildingTypes[type].name} kur</strong><small>${formatCost(buildingTypes[type].cost)}</small>
              </button>`).join('')}
          </div>
          <div class="command-actions" data-train-list hidden>
            ${roster.map((type) => `
              <button type="button" class="action-button${isSpecialUnit(type) ? ' special-training' : ''}" data-train="${type}" title="${unitTypes[type].description}">
                ${isSpecialUnit(type) ? `<img class="unit-portrait" src="${specialUnitArtUrl(type)}" alt="">` : ''}
                <span>
                  <strong>${unitTypes[type].name} üret</strong>
                  <small data-train-cost></small>
                </span>
              </button>`).join('')}
          </div>
          <div class="command-actions" data-research-list hidden>
            ${technologyKeys.map((tech) => `
              <button type="button" class="action-button research-action" data-research="${tech}">
                <strong>${technologies[tech].name}</strong>
                <small>${technologies[tech].description}</small>
                <small data-research-state></small>
              </button>`).join('')}
          </div>
          <div class="training-queue" data-queue hidden>
            <span data-queue-label></span>
            <progress aria-label="Üretim ilerlemesi" max="1" value="0"></progress>
          </div>
          <button type="button" class="action-button upgrade-action" data-upgrade hidden>
            <strong>Sv. 2’ye yükselt</strong>
            <small data-upgrade-cost></small>
            <small data-upgrade-benefit></small>
          </button>
          <div class="training-queue" data-upgrade-progress hidden>
            <span data-upgrade-time></span>
            <progress aria-label="Yükseltme ilerlemesi" max="1" value="0"></progress>
          </div>
          <div class="command-toolbar">
            <button type="button" class="text-button" data-army>Orduyu seç</button>
            <button type="button" class="text-button" data-stop hidden>Dur</button>
            <button type="button" class="text-button" data-cancel hidden>İnşayı iptal et</button>
          </div>
          <p class="command-notice" data-notice role="status" hidden></p>
        </section>
        <div class="map-tools">
          <section class="minimap-panel" aria-labelledby="minimap-title">
            <h2 id="minimap-title">Mini Harita</h2>
            <canvas data-minimap width="432" height="288" tabindex="0" aria-label="Mini harita. Kamerayı kaydırmak için tıkla, sürükle veya ok tuşlarını kullan."></canvas>
            <small class="minimap-control-status" data-control-status></small>
          </section>
          <aside class="controls" aria-label="Kontroller">
            <div><kbd>Sol tık / Sürükle</kbd> <span>Tekli / çoklu seçim</span> · <kbd>Shift</kbd> <span>Seçime ekle</span></div>
            <div><kbd>Sağ tık</kbd> <span>Hareket et / topla / saldır</span></div>
            <div><kbd>WASD</kbd> veya fare kenarı <span>Kamera</span> · <kbd>Tekerlek</kbd> <span>Yakınlaştır</span> · <kbd>H</kbd> <span>Merkez</span></div>
          </aside>
        </div>
      </div>
      <section class="match-end" role="dialog" aria-modal="true" aria-labelledby="match-title" hidden>
        <div>
          <h2 id="match-title"></h2>
          <p data-result-detail></p>
          <div class="command-actions">
            <button type="button" class="action-button" data-restart>${connection ? 'Online menüye dön' : 'Yeniden oyna'}</button>
            <button type="button" class="action-button" data-leave${connection ? ' hidden' : ''}>Medeniyet seçimi</button>
          </div>
        </div>
      </section>
    </div>`

  const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const drawMinimap = mountMinimap($<HTMLCanvasElement>('[data-minimap]'), match, mapCamera)
  const button = (selector: string) => $<HTMLButtonElement>(selector)
  const resources = resourceKeys.map((key) => ({ key, label: $(`[data-resource="${key}"]`) }))
  const bases = [
    { building: home, text: $('[data-health="home"]'), meter: $<HTMLProgressElement>('.base-status progress') },
    { building: rivalBase, text: $('[data-health="rival"]'), meter: $<HTMLProgressElement>('.rival-base progress') },
  ]
  const title = $('#command-title')
  const portrait = $<HTMLImageElement>('[data-unit-portrait]')
  const summary = $('[data-selection-summary]')
  const context = $('[data-context]')
  const traits = $('[data-unit-traits]')
  const queue = $('[data-queue]')
  const queueLabel = $('[data-queue-label]')
  const queueProgress = $<HTMLProgressElement>('[data-queue] progress')
  const upgradeButton = button('[data-upgrade]')
  const upgradeCost = $('[data-upgrade-cost]')
  const upgradeBenefit = $('[data-upgrade-benefit]')
  const upgradeProgress = $('[data-upgrade-progress]')
  const upgradeTime = $('[data-upgrade-time]')
  const upgradeMeter = $<HTMLProgressElement>('[data-upgrade-progress] progress')
  const population = $('[data-population]')
  const controlStatus = $('[data-control-status]')
  const notice = $('[data-notice]')
  const buildList = $('[data-build-list]')
  const trainList = $('[data-train-list]')
  const researchList = $('[data-research-list]')
  const army = button('[data-army]')
  const stop = button('[data-stop]')
  const cancel = button('[data-cancel]')
  const restart = button('[data-restart]')
  const end = $('.match-end')
  const feedback = $('[data-battle-feedback]')
  const network = root.querySelector('[data-network]')
  const commandPanel = $('.command-panel')
  const audioButton = button('[data-audio]')
  const buildButtons = buildable.map((type) => ({ type, node: button(`[data-build="${type}"]`) }))
  const trainButtons = roster.map((type) => {
    const node = button(`[data-train="${type}"]`)
    return { type, node, cost: node.querySelector('[data-train-cost]')! }
  })
  const researchButtons = technologyKeys.map((tech) => {
    const node = button(`[data-research="${tech}"]`)
    return { tech, node, state: node.querySelector('[data-research-state]')! }
  })

  button('[data-home]').addEventListener('click', onHome)
  button('[data-exit]').addEventListener('click', onExit)
  button('[data-leave]').addEventListener('click', onExit)
  restart.addEventListener('click', onRestart, { once: true })
  stop.addEventListener('click', () => match.stop())
  army.addEventListener('click', () => match.selectArmy())
  cancel.addEventListener('click', () => match.cancelPlacement())
  buildButtons.forEach(({ type, node }) => node.addEventListener('click', () => match.beginPlacement(type)))
  trainButtons.forEach(({ type, node }) => node.addEventListener('click', () => match.train(type)))
  researchButtons.forEach(({ tech, node }) => node.addEventListener('click', () => match.startResearch(tech)))
  upgradeButton.addEventListener('click', () => match.startUpgrade())
  audioButton.disabled = !audio.available
  audioButton.addEventListener('click', () => {
    const enabled = audio.toggle()
    audioButton.setAttribute('aria-pressed', String(enabled))
    write(audioButton, enabled ? 'Ses açık' : 'Ses kapalı')
  })

  let noticeLeft = 0
  let noticePriority = 0
  let endDelay = 1.05
  function refresh(seconds: number): void {
    drawMinimap(seconds)
    if (connection && network) {
      write(network, `Oda ${connection.code} · ${connection.status}`)
      commandPanel.inert = !connection.connected || !connection.running
    }
    noticeLeft = Math.max(0, noticeLeft - seconds)
    if (!noticeLeft && feedback.textContent) {
      write(feedback, '')
      noticePriority = 0
    }
    for (const event of match.visibleEvents) {
      const notice = battleNotice(event)
      if (!notice || notice.priority < noticePriority) continue
      write(feedback, notice.text)
      feedback.dataset.tone = notice.tone
      noticePriority = notice.priority
      noticeLeft = 2.9
    }
    for (const { key, label } of resources) write(label, integer.format(Math.floor(economy.player.stock[key] + 1e-8)))
    for (const { building, text, meter } of bases) {
      const known = building.side === 'player' || match.vision.player.sees(building) || match.result ? building :
        match.vision.player.buildings.get(building.id)
      write(text, known ? `${Math.ceil(known.health)} / ${known.maxHealth}` : 'Keşfedilmedi')
      meter.hidden = !known
      if (known) {
        if (meter.max !== known.maxHealth) meter.max = known.maxHealth
        if (meter.value !== known.health) meter.value = known.health
      }
    }
    write(population, `${match.population} / ${match.populationCapacity('player')}`)
    const controlled = match.controlCount('player')
    write(controlStatus, `Kadim Noktalar ${controlled}/3 · +${decimal.format(controlled * goldPerSecond *
      (home.level === 2 ? buildingUpgrades.town.income : 1))} altın/sn`)
    const selected = match.selectedUnits
    const single = selected.length === 1 ? selected[0] : undefined
    const special = single && isSpecialUnit(single.type) ? single.type : undefined
    const workers = selected.filter(({ type }) => type === 'worker')
    const building = match.selectedBuilding
    const inProgress = building && building.progress < 1
    const upgrade = building?.upgrade
    upgradeProgress.hidden = !upgrade
    upgradeButton.hidden = !building || !!inProgress || building.level !== 1 || !!upgrade
    if (building && !upgradeButton.hidden) {
      const spec = buildingUpgrades[building.type]
      upgradeButton.disabled = !match.canUpgrade(building)
      write(upgradeCost, `${formatCost(spec.cost)} · ${spec.seconds} sn`)
      write(upgradeBenefit, `${spec.health} azami can · ${upgradeBenefits[building.type]}`)
    }
    if (upgrade) {
      write(upgradeTime, `Sv. 2 yükseltmesi · ${Math.ceil(upgrade.left)} sn`)
      upgradeMeter.value = 1 - upgrade.left / upgrade.duration
    }
    const trains = building && !inProgress ? match.trainingOptions(building) : []
    const workshop = building?.type === 'workshop' && !inProgress ? building : undefined
    stop.hidden = !selected.length
    cancel.hidden = !match.placement
    army.disabled = !match.units.some(({ side, type }) => side === 'player' && type !== 'worker')
    buildList.hidden = workers.length === 0
    trainList.hidden = trains.length === 0
    researchList.hidden = !workshop
    portrait.hidden = !special
    traits.hidden = !special && single?.type !== 'ram'
    if (special) {
      const url = specialUnitArtUrl(special)
      if (portrait.getAttribute('src') !== url) portrait.setAttribute('src', url)
      const stats = unitTypes[special]
      const armor = stats.damageReduction ? ` · %${Math.round(stats.damageReduction * 100)} hasar azaltma` : ''
      write(traits, `${decimal.format(stats.interval)} sn/vuruş${armor}${single?.veteran ? ' · Sv. 2 Kışla eğitimi' : ''}`)
    }
    if (single?.type === 'ram') write(traits, `${match.structureDamage(single)} yapı hasarı · ${decimal.format(unitTypes.ram.interval)} sn/vuruş`)
    if (building) {
      write(title, `${buildingTypes[building.type].name} · Sv. ${building.level}`)
      write(summary, inProgress ? `İnşa %${Math.floor(building.progress * 100)}` : `${Math.ceil(building.health)}/${building.maxHealth} can`)
      const tower = building.type === 'tower' ? match.towerStats(building) : undefined
      const stats = tower ? ` ${tower.range} menzil · ${tower.damage} hasar · ${decimal.format(tower.interval)} sn/vuruş.` :
        building.level === 2 ? ` ${upgradeBenefits[building.type]}.` : ''
      write(context, inProgress ? 'İşçiler seçiliyken temele sağ tıklayarak inşaya devam et.' :
        buildingTypes[building.type].description + stats + (trains.length ? ' Toplanma yeri için haritaya sağ tıkla.' : ''))
    } else if (selected.length) {
      const detail = single ? `${Math.ceil(single.health)}/${single.maxHealth} can · ${single.power} güç · ${single.speed} hız` :
        units.flatMap((type) => {
          const count = selected.filter((unit) => unit.type === type).length
          return count ? [`${count} ${unitTypes[type].name.toLocaleLowerCase('tr-TR')}`] : []
        }).join(' · ')
      write(title, single ? unitTypes[single.type].name : `${selected.length} birlik seçili`)
      write(summary, detail)
      write(context, match.placement ? `${buildingTypes[match.placement].name} için haritada açık bir alana sol tıkla.` :
        special ? unitTypes[special].description : single?.type === 'ram' ? unitTypes.ram.description :
          workers.length ? `İşçilere toplama emri vermek için bir kaynak noktasına sağ tıkla.${single ? ` Taşıma kapasitesi ${match.carryCapacity('player')}.` : ''}` :
          single?.veteran ? 'Sv. 2 Kışlada eğitildi. +%12 saldırı ve +%10 azami can.' :
          'Hareket için zemine, saldırı için rakibe sağ tıkla.')
    } else {
      write(title, 'Birlik veya bina seç')
      write(summary, '')
      write(context, 'İşçilerle kaynak topla, kışla kur ve rakip karakolu yık.')
    }
    for (const { type, node } of buildButtons) {
      node.disabled = !economy.player.canAfford(buildingTypes[type].cost)
      const pressed = String(type === match.placement)
      if (node.getAttribute('aria-pressed') !== pressed) node.setAttribute('aria-pressed', pressed)
    }
    for (const { type, node, cost } of trainButtons) {
      node.hidden = !trains.includes(type)
      node.disabled = !building || !match.canQueue(building, type)
      if (building && !node.hidden) write(cost, `${formatCost(unitTypes[type].cost)} · ${decimal.format(match.trainingDuration(building, type))} sn`)
    }
    if (workshop) for (const { tech, node, state } of researchButtons) {
      const spec = technologies[tech]
      const done = match.research.complete(workshop.side, tech)
      const active = match.research.active(match.buildings, workshop.side, tech)
      const locked = workshop.level < spec.level && !done && !active
      node.disabled = !!match.result || !match.research.canStart(match.buildings, workshop, tech, economy[workshop.side])
      node.classList.toggle('research-locked', locked)
      write(state, done ? 'Tamamlandı' : active ? 'Araştırılıyor' : locked ? 'Kilitli · Sv. 2 Atölye gerekir' :
        `${formatCost(spec.cost)} · ${decimal.format(match.research.duration(workshop, tech))} sn`)
    }
    const entry = building?.queue[0]
    const study = workshop?.research
    queue.hidden = !entry && !study
    if (study) {
      write(queueLabel, `${technologies[study.tech].name} · ${Math.ceil(study.left)} sn`)
      queueProgress.value = 1 - study.left / study.duration
    } else if (entry) {
      const waiting = building!.queue.length - 1
      write(queueLabel, `${unitTypes[entry.type].name} · ${Math.ceil(entry.left)} sn${waiting ? ` · Sırada ${waiting}` : ''}`)
      queueProgress.value = 1 - entry.left / entry.duration
    }
    notice.hidden = !match.notice
    write(notice, match.notice)
    if (match.result && end.hidden) {
      endDelay -= seconds
      if (endDelay > 0) return
      const win = match.result === 'victory'
      write($('#match-title'), win ? 'Zafer' : 'Mağlubiyet')
      write($('[data-result-detail]'), connection?.finish ? connection.status : win ? 'Rakip karakolu yıktın.' : 'Köy merkezin düştü.')
      $('.hud-header').inert = true
      $('.hud-bottom').inert = true
      end.hidden = false
      restart.focus()
    }
  }

  refresh(0)
  return refresh
}
