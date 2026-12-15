import { connectSpectrum, spectrum } from './spectrum'

export const brandPath =
  'M10 29C19 6 21 2 39 2H63C59 14 57 18 44 18H27C20 18 14 22 10 29ZM1 56C9 33 13 24 28 24H50C46 35 43 40 33 40H25C18 40 21 52 1 56Z'

// Sobre o fundo claro, escurecemos cada cor conservando seu matiz.
const paperSpectrum = [
  '#e5002c', '#e95000', '#c58000', '#009738', '#00916c', '#0089b8',
  '#0066e2', '#4724f6', '#a509e4', '#e00083', '#e5002c',
]
const logoColors = spectrum.map((color) => `color-mix(in srgb, ${color}, white var(--logo-shine))`).join(', ')

export function lightBrand(element: HTMLSpanElement | null) {
  if (!element) return
  element.style.setProperty('--logo-bright', logoColors)
  element.style.setProperty('--logo-deep', paperSpectrum.join(', '))
  return connectSpectrum(element, (phase) => element.style.setProperty('--logo-phase', phase.toFixed(4)))
}

// O navegador recebe até oito imagens por segundo. Cada quadro é gerado só na primeira volta.
const frameCount = 64
const bands = [paperSpectrum, spectrum].map((colors) => [...colors, ...colors.slice(1)])

export function animateFavicon() {
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!icon) return
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const pen = canvas.getContext('2d')
  if (!pen) return

  const original = icon.href
  const type = icon.type
  const theme = matchMedia('(prefers-color-scheme: dark)')
  const symbol = new Path2D(brandPath)
  const frames = new Map<number, string>()
  let last = -1
  pen.scale(0.5, 0.5)
  pen.translate(0, 3.5)
  icon.type = 'image/png'
  const disconnect = connectSpectrum(document.documentElement, (phase) => {
    const step = Math.floor(phase * frameCount)
    const key = step + (theme.matches ? frameCount : 0)
    if (key === last) return
    last = key
    let url = frames.get(key)
    if (!url) {
      // Duas voltas do degradê mantêm a passagem contínua entre o último quadro e o primeiro.
      const band = bands[theme.matches ? 1 : 0]
      const x = (step / frameCount - 1) * 72
      const y = 57 - x / 2
      const gradient = pen.createLinearGradient(x, y, x + 144, y - 72)
      band.forEach((color, i) => gradient.addColorStop(i / (band.length - 1), color))
      pen.clearRect(0, 0, 64, 57)
      pen.fillStyle = gradient
      pen.fill(symbol)
      url = canvas.toDataURL()
      frames.set(key, url)
    }
    icon.href = url
  })
  return () => {
    disconnect()
    icon.type = type
    icon.href = original
  }
}
