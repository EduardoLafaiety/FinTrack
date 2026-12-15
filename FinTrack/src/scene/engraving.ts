import { brandPath } from './brand'
import { spectrum } from './spectrum'

// Desenhos próprios em coordenadas de fabricação, usados nos dois renderizadores.
export const cardW = 1074
export const cardH = 632
export const cardDepth = 13.5
export const radius = 54

type Pen = CanvasRenderingContext2D

export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')!
}

function metal(g: CanvasGradient, colors: string[]) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

// Escovação anisotrópica, determinística entre aberturas.
function grain(c: Pen, strength: number) {
  const { width, height } = c.canvas
  const tile = surface(768, 480)
  const pixels = tile.createImageData(768, 480)
  let state = 53
  const random = () => (state = Math.imul(state, 16807) >>> 0) / 4294967296
  for (let y = 0; y < 480; y++) {
    let streak = random()
    for (let x = 0; x < 768; x++) {
      const i = (y * 768 + x) * 4
      if (random() < 0.035) streak = random()
      const shade = (random() * 0.34 + streak * 0.66) * 255
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade
      pixels.data[i + 3] = 255
    }
  }
  tile.putImageData(pixels, 0, 0)
  c.save()
  c.resetTransform()
  c.globalAlpha = strength
  c.globalCompositeOperation = 'overlay'
  c.fillStyle = c.createPattern(tile.canvas, 'repeat')!
  c.fillRect(0, 0, width, height)
  c.restore()
}

function ribbon(c: Pen, silver: boolean) {
  const f = new Path2D(brandPath)
  c.save()
  c.translate(62, 201)
  c.transform(2.68, 0, 0.51, 2.72, 0, 0)
  c.shadowColor = '#000c'
  c.shadowBlur = 17
  c.shadowOffsetY = 15
  c.shadowOffsetX = 5
  c.fill(f)
  c.shadowColor = 'transparent'
  for (let i = 5; i >= 1; i--) {
    c.save()
    c.translate(i * 0.25, i * 0.65)
    c.fillStyle = i === 5 ? '#130f0b' : i === 3 ? '#e9d0b9' : '#615548'
    c.fill(f)
    c.restore()
  }
  c.fillStyle = metal(c.createLinearGradient(5, 4, 56, 43), [
    '#67605b',
    '#f9f1e6',
    '#fffdfa',
    '#aea497',
    '#5a534b',
    '#e3d9c9',
    '#f9eee4',
  ])
  c.fill(f)
  // A luz da gravura passa pelo miolo do F, preservando o chanfro e o relevo.
  if (!silver) {
    c.save()
    c.globalCompositeOperation = 'destination-out'
    c.globalAlpha = 0.86
    c.fill(f)
    c.restore()
  }
  c.strokeStyle = '#fffdeb'
  c.lineWidth = 0.42
  c.stroke(f)
  c.clip(f)
  grain(c, 0.12)
  c.restore()
}

export function rgbTexture() {
  const c = surface(512, 1)
  c.fillStyle = metal(c.createLinearGradient(0, 0, 512, 0), spectrum)
  c.fillRect(0, 0, 512, 1)
  return c.canvas
}

// Voltas do espectro na diagonal do cartão, compartilhadas pela face e pelo chanfro.
export const rgbCycles = 1.45

export function rgbBand() {
  // Só há uma mudança suave de tom na vertical. O CSS interpola as amostras.
  const height = 64
  // Uma volta extra permite deslocar a luz sem saltos ao reiniciar o ciclo.
  const period = Math.round(cardW / (0.79 * rgbCycles))
  const c = surface(cardW + period, height)
  const x = 1 / period, y = 0.21 * rgbCycles / height
  const scale = 3 / (x * x + y * y)
  const gradient = c.createLinearGradient(0, height, x * scale, height - y * scale)
  c.fillStyle = metal(gradient, [...spectrum, ...spectrum.slice(1), ...spectrum.slice(1)])
  c.fillRect(0, 0, c.canvas.width, height)
  return c.canvas
}

function guilloche(c: Pen, silver: boolean) {
  c.save()
  const wave = new Path2D('M-10 604 C470 296 835 475 1100 -65 L1100 680 H-10Z')
  // A gravação recorta o grafite para revelar a luz por baixo. O canal alfa
  // conserva as linhas finas mesmo quando a câmera se afasta do cartão.
  if (!silver) {
    c.globalCompositeOperation = 'destination-out'
    c.shadowBlur = 44
    c.shadowColor = '#000a'
    c.lineWidth = 3
    c.strokeStyle = '#fff'
    c.stroke(wave)
    c.shadowBlur = 0
    c.shadowColor = 'transparent'
  }
  c.clip(wave)
  c.fillStyle = metal(
    c.createLinearGradient(56, 651, 1000, 270),
    silver
      ? ['#fffbec', '#85836f', '#eae7cf', '#aba895']
      : ['#ffffff8c', '#ffffff4d', '#ffffff1f', '#ffffff4f', '#ffffff18', '#ffffff4d'],
  )
  c.fillRect(0, 0, cardW, cardH)
  c.lineWidth = 1.38
  c.strokeStyle = silver ? '#141815' : '#fff'
  // Faixas entrelaçadas com espaçamento crescente até a borda inferior.
  for (let i = 0; i < 67; i++) {
    const t = i / 66
    c.beginPath()
    c.moveTo(-15, 603 + t * 245)
    c.bezierCurveTo(455 + t * 215, 300 + t * 990, 838 + t * 152, 470 - t * 450, 1105, -75 + t * 770)
    c.stroke()
  }
  c.strokeStyle = silver ? '#363823' : '#fff'
  c.lineWidth = 1.05
  for (let i = 0; i < 57; i++) {
    const t = i / 56
    c.beginPath()
    c.moveTo(-15, 594 + 380 * t)
    c.bezierCurveTo(390 + 240 * t, 260 + 430 * t, 940 - 800 * t, 493 - 110 * t, 1100, 44 + t * 730)
    c.stroke()
  }
  c.lineWidth = 1.18
  for (let i = 0; i < 63; i++) {
    const t = i / 62
    c.beginPath()
    c.moveTo(5 + t * 1150, 710)
    c.bezierCurveTo(90 + t * 330, 330 - t * 115, 792 + t * 220, 876 - 590 * t, 1107, 145 - t * 238)
    c.stroke()
  }
  c.restore()
}

export function cardSurface(silver: boolean) {
  const c = surface(cardW * 2, cardH * 2)
  c.scale(2, 2)
  c.fillStyle = metal(
    c.createLinearGradient(4, 90, 1068, 370),
    silver
      ? ['#767664', '#d1d2c9', '#fffdfa', '#ced0c6', '#9b9d8c', '#e4e7e3', '#868478']
      : ['#27231f', '#161514', '#272422', '#171615', '#211f1d', '#413e3a', '#22211f', '#171616'],
  )
  c.fillRect(0, 0, cardW, cardH)
  grain(c, 0.46)
  if (silver) {
    c.lineWidth = 0.95
    c.strokeStyle = '#565a41bc'
    for (let i = -80; i < 80; i++) {
      c.beginPath()
      c.moveTo(120 + i * 20, 710)
      c.bezierCurveTo(930 + i * 2, 0, 310 + i * 5, 190, 1095, i * 9)
      c.stroke()
    }
  }
  guilloche(c, silver)
  c.save()
  c.font = '900 80px "Mona Sans Variable", Arial, sans-serif'
  c.letterSpacing = '-3px'
  c.translate(59, 105)
  c.transform(1.035, 0, -0.06, 1, 0, 0)
  c.shadowColor = '#090709dc'
  c.shadowOffsetY = 6
  c.shadowOffsetX = 2
  c.shadowBlur = 6
  c.fillStyle = silver ? '#141915' : '#fffef9'
  c.fillText('FinTrack', 0, 0, 318)
  if (!silver) {
    // A camada branca residual mantém as letras legíveis na fase azul do ciclo.
    c.shadowColor = 'transparent'
    c.globalCompositeOperation = 'destination-out'
    c.globalAlpha = 0.78
    c.fillText('FinTrack', 0, 0, 318)
  }
  c.restore()
  ribbon(c, silver)
  c.strokeStyle = '#fffde1cb'
  c.lineWidth = 2
  c.beginPath()
  c.roundRect(1, 1, cardW - 2, cardH - 2, radius - 1)
  c.stroke()
  return c.canvas
}
