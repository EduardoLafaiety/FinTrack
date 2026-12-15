// A gravação do cartão e as linhas SVG percorrem o mesmo ciclo, sem um segundo relógio.
export const spectrum = [
  '#ff174d', '#ff7021', '#ffed23', '#68ff2e', '#0eff96',
  '#08edff', '#3483ff', '#833aff', '#ed23ff', '#ff174d',
]

const lines = new Map<SVGLinearGradientElement, number>()
let phase = 0

function position(line: SVGLinearGradientElement, period: number) {
  line.setAttribute('gradientTransform', 'translate(' + (phase * period).toFixed(2) + ' 0)')
}

export function connectSpectrum(line: SVGLinearGradientElement, period: number) {
  lines.set(line, period)
  position(line, period)
  return () => { lines.delete(line) }
}

export function syncSpectrum(next: number) {
  if (phase === next) return
  phase = next
  lines.forEach((period, line) => position(line, period))
}
