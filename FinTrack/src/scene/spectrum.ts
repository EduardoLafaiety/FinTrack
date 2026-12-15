// A gravação do cartão e os traços de todas as páginas compartilham um ciclo de oito segundos.
export const spectrum = [
  '#24dfff', '#3e91ff', '#735bff', '#bb4bff', '#ff43c9',
  '#ff647b', '#ff9360', '#ff549f', '#ab5aff', '#438aff', '#24dfff',
]

const visible = new Map<SVGLinearGradientElement, number>()
let phase = 0
let previous = 0
let frame = 0
let playing = false

export function spectrumPhase(now: number) {
  if (playing && previous) phase = (phase + Math.min(100, now - previous) / 8000) % 1
  previous = now
  return phase
}

function position(line: SVGLinearGradientElement, period: number) {
  line.setAttribute('gradientTransform', 'translate(' + (phase * period).toFixed(2) + ' 0)')
}

// A cena 3D pode estar fora de quadro ou nem existir na página atual.
function paint(now: number) {
  spectrumPhase(now)
  const dialog = document.querySelector('dialog[open]')
  visible.forEach((period, line) => {
    if (!dialog || dialog.contains(line)) position(line, period)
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

export function connectSpectrum(line: SVGLinearGradientElement, period: number) {
  position(line, period)
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && line.isConnected) visible.set(line, period)
    else visible.delete(line)
    schedule()
  })
  observer.observe(line.ownerSVGElement!)
  return () => {
    observer.disconnect()
    visible.delete(line)
    schedule()
  }
}
