// A gravação do cartão e os traços de todas as páginas compartilham um ciclo de oito segundos.
export const spectrum = [
  '#ff1538', '#ff7400', '#ffe500', '#28f539', '#00f5aa', '#00dfff',
  '#1483ff', '#5341ff', '#b624ff', '#ff009c', '#ff1538',
]

type Paint = (phase: number) => void
const visible = new Map<Paint, Element>()
let phase = 0
let previous = 0
let frame = 0
let playing = false

export function spectrumPhase(now: number) {
  if (playing && previous) phase = (phase + Math.min(100, now - previous) / 8000) % 1
  previous = now
  return phase
}

// A cena 3D pode estar fora de quadro ou nem existir na página atual.
function paint(now: number) {
  spectrumPhase(now)
  const dialog = document.querySelector('dialog[open]')
  visible.forEach((element, draw) => {
    if (!dialog || element === document.documentElement || dialog.contains(element)) draw(phase)
  })
  frame = requestAnimationFrame(paint)
}

function schedule() {
  if (!playing || !visible.size) {
    cancelAnimationFrame(frame)
    frame = 0
    previous = 0
  } else if (!frame) {
    frame = requestAnimationFrame(paint)
  }
}

export function setSpectrumMotion(enabled: boolean) {
  playing = enabled
  schedule()
}

export function connectSpectrum(element: Element, draw: Paint) {
  draw(phase)
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && element.isConnected) visible.set(draw, element)
    else visible.delete(draw)
    schedule()
  })
  observer.observe(element)
  return () => {
    observer.disconnect()
    visible.delete(draw)
    schedule()
  }
}
