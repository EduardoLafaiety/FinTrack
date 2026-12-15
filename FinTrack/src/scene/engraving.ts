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

function ribbon(c: Pen) {
  const f = new Path2D(
    'M10 29C19 6 21 2 39 2H63C59 14 57 18 44 18H27C20 18 14 22 10 29ZM1 56C9 33 13 24 28 24H50C46 35 43 40 33 40H25C18 40 21 52 1 56Z',
  )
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

// Duas voltas do espectro para deslocar a luz no CSS sem repintar a gravura.
// Em coordenadas da face, a fase varia 0,79 na largura e 0,21 na altura.
export function rgbBand() {
  // Só há uma mudança suave de tom na vertical. O CSS interpola as amostras.
  const height = 64
  const c = surface(Math.round(cardW + cardW / 0.79), height)
  const x = 0.79 / cardW, y = 0.21 / height
  const scale = 2 / (x * x + y * y)
  const gradient = c.createLinearGradient(0, height, x * scale, height - y * scale)
  c.fillStyle = metal(gradient, [...spectrum, ...spectrum.slice(1)])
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
  c.restore()
  ribbon(c)
  c.strokeStyle = '#fffde1cb'
  c.lineWidth = 2
  c.beginPath()
  c.roundRect(1, 1, cardW - 2, cardH - 2, radius - 1)
  c.stroke()
  return c.canvas
}

const nickel = [
  '#716359',
  '#fffbef',
  '#afa595',
  '#efeadf',
  '#786b5f',
  '#efe6d9',
  '#a09384',
  '#fff8ef',
  '#938577',
]
const brass = [
  '#7e440e',
  '#f7ce79',
  '#ba7925',
  '#ffe2a7',
  '#915518',
  '#fbce6d',
  '#c08633',
  '#fff7cd',
  '#c6802c',
]

function circle(c: Pen, r: number, fill: string | CanvasGradient) {
  c.beginPath()
  c.arc(0, 0, r, 0, 2 * Math.PI)
  c.fillStyle = fill
  c.fill()
}

function etch(c: Pen, outer: number, inner: number, gold: boolean) {
  if (gold) {
    // Folhas em baixo-relevo sobre a coroa de latão.
    const leaf = new Path2D(
      'M-39 -372 Q-18 -420 39 -414 Q30 -389 -39 -372Z M-39 -372 Q1 -362 39 -330 Q-19 -320 -39 -372Z',
    )
    for (let i = 0; i < 32; i++) {
      c.save()
      c.rotate((i * Math.PI) / 16)
      c.lineWidth = 6
      c.strokeStyle = '#fff3a7'
      c.stroke(leaf)
      c.fillStyle = metal(c.createLinearGradient(-17, -392, 12, -348), ['#e2a341', '#ae6614', '#efc066'])
      c.fill(leaf)
      c.lineWidth = 3
      c.strokeStyle = '#87460d'
      c.stroke(leaf)
      c.beginPath()
      c.moveTo(-35, -372)
      c.lineTo(36, -414)
      c.moveTo(-35, -372)
      c.lineTo(36, -330)
      c.strokeStyle = '#ffecac'
      c.stroke()
      c.restore()
    }
    return
  }
  const base = '#756353'
  const peak = '#fff6e6'
  for (let i = 0; i < 180; i++) {
    c.save()
    c.rotate((i * Math.PI) / 90)
    c.beginPath()
    c.moveTo(outer, 0)
    c.bezierCurveTo(outer - 55, 22, inner + 38, 60, inner, 100)
    c.strokeStyle = base
    c.lineWidth = 2
    c.stroke()
    c.rotate(0.006)
    c.lineWidth = 1.8
    c.strokeStyle = peak
    c.stroke()
    c.restore()
  }
}

export function coinSurface(real: boolean) {
  const c = surface(896, 896)
  c.translate(448, 448)
  const rim = real ? brass : nickel
  circle(c, 448, metal(c.createLinearGradient(-300, -360, 290, 360), rim))
  circle(c, 436, real ? '#89561c' : '#675a49')
  circle(c, 431, metal(c.createLinearGradient(425, 61, -424, -149), rim))
  const field = real ? 314 : 387
  etch(c, 425, field - 18, real)
  circle(c, field + 8, real ? '#604018' : '#635343')
  circle(c, field + 4, '#fff9df')
  circle(
    c,
    field,
    metal(c.createLinearGradient(-316, -338, 325, 330), [
      '#60564e',
      '#c1b5a5',
      '#c3b9ae',
      '#857b74',
      '#b7ac9f',
    ]),
  )
  c.save()
  c.clip()
  for (let i = 0; i < 130; i++) {
    c.save()
    c.rotate((Math.PI * i) / 65)
    c.beginPath()
    c.moveTo(field + 4, 0)
    c.bezierCurveTo(field - 76, 82, field * 0.58, -86, 5, 157)
    c.lineWidth = 3.2
    c.strokeStyle = '#392c22cd'
    c.stroke()
    c.rotate(0.009)
    c.strokeStyle = '#ffffdf9c'
    c.stroke()
    c.restore()
  }
  c.restore()
  grain(c, 0.23)
  c.save()
  c.font = 'bold ' + (real ? 328 : 608) + 'px Arial,sans-serif'
  c.letterSpacing = '-18px'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const label = real ? 'R$' : '$'
  c.translate(-7, 19)
  c.shadowColor = '#120e08ee'
  c.shadowBlur = 29
  c.shadowOffsetX = 23
  c.shadowOffsetY = 28
  c.fillStyle = '#291d13'
  c.fillText(label, 0, 0, 528)
  c.shadowColor = 'transparent'
  for (let i = 26; i > 0; i--) {
    c.fillStyle =
      i < 5
        ? '#65584a'
        : i === 26
          ? '#423226'
          : metal(c.createLinearGradient(-280, -160, 137, 310), [
              '#c3b9aa',
              '#4f483e',
              '#2c221c',
              '#ad9d83',
              '#25231f',
            ])
    c.fillText(label, i * 0.65, i, 528)
  }
  c.strokeStyle = '#ffffedfa'
  c.lineWidth = 6
  c.strokeText(label, 0, 0, 528)
  c.fillStyle = metal(c.createLinearGradient(-170, -220, 210, 207), [
    '#fffff1',
    '#cec3b6',
    '#ede7dc',
    '#ded4c9',
    '#ddd5c6',
    '#ffffeb',
  ])
  c.fillText(label, 0, 0, 528)
  c.restore()
  return c.canvas
}
