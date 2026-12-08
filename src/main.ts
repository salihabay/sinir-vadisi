import { RtsMatch } from './game/simulation/RtsMatch'
import { BattleAudio } from './game/battleAudio'
import type { Civilization } from './game/simulation/civilizations'
import { defaultOpponentTempo, type OpponentTempo } from './game/simulation/opponentTempo'
import { OnlineMatch } from './game/online/OnlineMatch'
import { RoomConnection } from './game/online/RoomConnection'
import { showSelection } from './ui/overlay'
import { showHud } from './ui/rtsHud'
import './ui/styles.css'

const overlay = document.querySelector<HTMLElement>('#overlay')!
const audio = new BattleAudio()
const wakeAudio = (event: Event) => {
  if (event.isTrusted) audio.wake()
}
window.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse') wakeAudio(event)
}, true)
window.addEventListener('pointerup', wakeAudio, true)
window.addEventListener('keydown', (event) => {
  if (!event.repeat) wakeAudio(event)
}, true)
window.addEventListener('pagehide', (event) => {
  if (event.persisted) audio.stopAll()
  else audio.dispose()
})

let screen = 0
let room: RoomConnection | undefined
let botTempo = defaultOpponentTempo

function menu(online = false, error?: string): void {
  const current = ++screen
  room?.close()
  room = undefined
  const update = showSelection(overlay, {
    online, switchMode: (next) => menu(next), cancel: () => menu(online), tempo: botTempo, error,
    pick: (civilization, tempo, code) => {
      if (!online) {
        botTempo = tempo
        startBot(civilization, tempo, current)
        return
      }
      let match: OnlineMatch | undefined
      const connection = new RoomConnection(code ? { kind: 'join', code, civ: civilization.id } : { kind: 'create', civ: civilization.id }, {
        change: () => { if (current === screen && (!match || !connection.error)) update(!connection.error, connection.status, connection.code) },
        start: (setup, state) => {
          if (current !== screen) return
          if (match) { match.receive(state); return }
          try {
            match = new OnlineMatch(setup, state, connection)
            void launch(match, current, () => menu(true), connection)
          } catch (error) {
            console.error(error)
            menu(true, 'Online maç yüklenemedi. Yeniden dene.')
          }
        },
        state: (state) => match?.receive(state),
        rejected: () => match?.showNotice('Komut uygulanamadı. Birimleri, konumu veya kaynaklarını kontrol et.'),
      })
      room = connection
    },
  })
}

function startBot(civilization: Civilization, tempo: OpponentTempo, current: number): void {
  try {
    const match = new RtsMatch(civilization, tempo)
    void launch(match, current, () => startBot(civilization, tempo, current))
  } catch (error) {
    console.error(error)
    menu(false, 'Oyun başlatılamadı. Tekrar deneyebilirsin.')
  }
}

async function launch(simulation: RtsMatch, current: number, onRestart: () => void, connection?: RoomConnection): Promise<void> {
  try {
    const [{ default: Phaser }, { ValleyScene }] = await Promise.all([
      import('phaser'),
      import('./game/scenes/ValleyScene'),
    ])
    if (current !== screen) return
    let refresh: ((seconds: number) => void) | undefined
    let leaving = false
    const close = (error?: string) => {
      if (leaving) return
      leaving = true
      game.destroy(true)
      if (current === screen) menu(!!connection, error)
    }
    const restart = () => {
      if (connection) { close(); return }
      if (leaving) return
      leaving = true
      game.events.once(Phaser.Core.Events.DESTROY, onRestart)
      game.destroy(true)
    }
    const scene = new ValleyScene(
      simulation,
      () => {
        if (current !== screen) { close(); return }
        refresh = showHud(overlay, simulation, () => close(), restart, () => scene.focusHome(), audio, {
          terrain: scene.mapPreview, bounds: () => scene.cameraBounds, focus: (point) => scene.focusMap(point),
        }, connection)
        connection?.ready()
      },
      (seconds) => refresh?.(seconds),
      () => close('Harita veya oyun görselleri yüklenemedi. Medeniyeti yeniden seçerek tekrar deneyebilirsin.'),
      audio,
    )

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      backgroundColor: '#252f1b',
      pixelArt: false,
      antialias: true,
      roundPixels: false,
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
      scale: {
        parent: 'game',
        mode: Phaser.Scale.RESIZE,
        width: '100%',
        height: '100%',
      },
      scene: [scene],
    })
    game.events.once(Phaser.Core.Events.DESTROY, () => audio.stopAll())
  } catch (error) {
    console.error(error)
    if (current === screen) menu(!!connection, 'Oyun başlatılamadı. Tekrar deneyebilirsin.')
  }
}

menu()
