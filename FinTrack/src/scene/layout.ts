import { Matrix4, Object3D, PerspectiveCamera, Vector3 } from 'three'
import { cardDepth, cardH, cardW } from './engraving'

export interface StudioOptions {
  mode: 'landing' | 'access' | 'dashboard' | 'history' | 'none'
  explore: boolean
  motion: boolean
}

export interface Pose {
  drift: number
  pulse: number
  spin: number
  glint: number
}

export interface Frame {
  x: number
  y: number
  width: number
  height: number
  macro: number
  hero: number
  trail: number
  scroll: number
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (n: number) => Math.max(0, Math.min(n, 1))
const focal = 2250
export const margin = 0.075
export const padding = 1 + margin * 2

export function positionOf(element: HTMLElement, mode: StudioOptions['mode']): Frame {
  const { left: x, top: y, width, height } = element.getBoundingClientRect()
  return {
    x,
    y,
    width,
    height,
    trail: 0,
    scroll: mode === 'landing' ? Number(getComputedStyle(element).getPropertyValue('--scroll')) || 0 : 0,
    macro: mode === 'history' ? 1 : 0,
    hero: mode === 'landing' ? 1 : 0,
  }
}

export function interpolate(a: Frame, b: Frame, t: number): Frame {
  const lift = Math.abs(a.hero - b.hero) * Math.sin(t * Math.PI)
  const bank = Math.abs(a.macro - b.macro) * Math.sin(t * Math.PI)
  return {
    x: lerp(a.x, b.x, t) + lift * b.width * 0.075 - bank * b.width * 0.036,
    y: lerp(a.y, b.y, t) - lift * Math.min(a.height, b.height) * 0.21,
    width: lerp(a.width, b.width, t),
    height: lerp(a.height, b.height, t),
    macro: lerp(a.macro, b.macro, t),
    hero: lerp(a.hero, b.hero, t),
    trail: lerp(a.trail, b.trail, t) + lift + bank * 0.72,
    scroll: lerp(a.scroll, b.scroll, t),
  }
}

export class Rig {
  camera = new PerspectiveCamera(22, 1, 10, 5000)
  card = new Object3D()
  bill = new Object3D()
  real = new Object3D()
  coinShadow = { left: 0, top: 0, width: 0 }
  shine = 0
  sweep = -1
  private corner = new Vector3()

  constructor() {
    this.camera.position.z = focal
    this.camera.updateMatrixWorld()
  }

  setFrame(frame: Frame, pointerX: number, pointerY: number, pose: Pose) {
    const { hero, macro, trail } = frame
    const height = (1000 * frame.height) / frame.width
    const camera = this.camera
    camera.zoom = 1 / padding
    camera.aspect = 1000 / height
    camera.fov = (Math.atan(height / (focal * 2)) * 360) / Math.PI
    camera.updateProjectionMatrix()

    // O eixo horizontal e a rotação em torno dele determinam as duas vistas do mesmo cartão.
    const x = lerp(0.803, 0.96, macro)
    const y = lerp(0.191, 0.116, macro)
    const z = Math.sqrt(1 - x * x - y * y)
    const u = new Vector3(x, y, z)
    const v = new Vector3(-y, x, 0).normalize().applyAxisAngle(u, lerp(-0.8, -1.338, macro))
    const basis = new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v))
    this.card.quaternion.setFromRotationMatrix(basis)
    // Inclinação de rota, resposta à mão e movimento de repouso em eixos independentes.
    const angle = 1 - macro * 0.54
    const { drift, pulse, spin, glint } = pose
    const roll = frame.scroll * Math.PI
    this.card.rotateX((pointerY * 0.137 + drift * 0.033 - trail * 0.28 + pulse * 0.20) * angle)
    this.card.rotateY(
      (pointerX * 0.225 + drift * 0.045 + pulse * 0.34 * hero) * angle + trail * 0.35 - 0.32 * Math.sin(roll),
    )
    this.card.rotateZ((pointerX * 0.045 - 0.19 * trail + 0.022 * drift) * angle + roll * 0.19)
    this.card.position.set(
      lerp(lerp(-70, -26 + 43 * pulse, hero), 126, macro),
      lerp(25 * (1 - hero), 31, macro) + drift * 9 * angle,
      -29 * (1 - macro) - trail * 145 - 92 * Math.sin(roll) - hero * (52 + 410 * pulse),
    )
    const naturalHeight = lerp(lerp(758, 822, hero), 260, macro)
    // O gesto explícito de exploração amplia a rotação. Ao aproximar uma quina
    // da lente, recue a peça o suficiente para mantê-la dentro da tela.
    const reach = hero * (Math.max(0, pointerX) * 0.074 + Math.max(0, -pointerY) * 0.027)
    this.card.scale.setScalar(
      (lerp(lerp(0.91, 1, hero), 1, macro) * Math.min(1, height / naturalHeight)) / (1 + reach),
    )
    this.shine = pointerX * 0.21 + pointerY * 0.09 + macro * 0.22 + drift * 0.07 - 0.36 * trail
    this.sweep = glint
    this.card.updateMatrixWorld()
    // Uma quina pode avançar além do canvas quando o cartão muda de inclinação.
    // Calcule o recuo mínimo em perspectiva, incluindo a espessura do cartão.
    if (hero > 0 && macro === 0) {
      // Na capa, reserve espaço para o título à esquerda e os botões no topo.
      // A restrição se desfaz com a rolagem, sem mudar a direção do giro.
      const limit = padding * 0.97
      const clear = lerp(limit, 0.92, hero * (1 - frame.scroll))
      let retreat = 0
      for (let i = 0; i < 8; i++) {
        const point = this.corner
          .set((i & 1 ? 1 : -1) * cardW / 2, (i & 2 ? 1 : -1) * cardH / 2, i & 4 ? -cardDepth : 0)
          .applyMatrix4(this.card.matrixWorld)
        const extent = Math.max(
          Math.abs(point.x) / (500 * (point.x < 0 ? clear : limit)),
          Math.abs(point.y) / (height * 0.5 * (point.y > 0 ? clear : limit)),
        )
        retreat = Math.max(retreat, point.z + focal * (extent - 1))
      }
      if (retreat > 0) {
        this.card.position.z -= retreat
        this.card.updateMatrixWorld()
      }
    }

    // Coordenadas de tela em milésimos da largura e fração da altura.
    const place = (object: Object3D, cx: number, cy: number, depth: number, size: number) => {
      const k = 1 - depth / focal
      object.position.set((cx - 500) * k, (0.5 - cy) * height * k, depth)
      object.scale.setScalar(size * k * 0.5)
    }
    // A cédula ondula e sobe com o gesto, mantendo a face impressa orientada à câmera.
    const sway = Math.sin(spin)
    place(
      this.bill,
      lerp(690, 800, macro) + pointerX * 12 - trail * 42 + drift * 6,
      lerp(0.765 + hero * 0.02, 0.54, macro) + pointerY * 0.012 - pulse * 0.086 - drift * 0.012,
      800,
      lerp(Math.min(459 + hero * 14, height * 0.66), 304, macro),
    )
    this.bill.rotation.set(
      -0.22 + pointerY * 0.09 + sway * 0.32 + drift * 0.045,
      0.16 + pointerX * 0.11 + pulse * 0.21 - Math.sin(roll) * 0.32,
      lerp(0.20, 0.115, macro) + drift * 0.025 - sway * 0.085,
      'ZXY',
    )
    this.bill.updateMatrixWorld()
    // No painel, deixe a moeda à esquerda da marca. No extrato, aproveite
    // a área livre acima da quina do cartão sem passar da faixa recortada.
    const narrow = clamp((560 - frame.width) / 130)
    const coinX = lerp(154, 240, hero) - pointerX * 20 + trail * 90
    const coinY =
      lerp(lerp(0.174, 0.134 + 0.035 * narrow, hero), 0.30, macro) -
      pointerY * 0.015 + drift * 0.011 + pulse * lerp(-0.012, 0.032, hero)
    const diameter = lerp(
      lerp(Math.min(204, height * 0.27), Math.min(234 - 10 * narrow, height * 0.3), hero),
      Math.min(180, height * 0.43),
      macro,
    )
    place(this.real, coinX, coinY, 460, diameter)
    this.coinShadow.left = (coinX - diameter * 0.55) / 10
    this.coinShadow.top = (coinY + diameter * 0.34 / height) * 100
    this.coinShadow.width = diameter * 0.11
    const bank = -0.44 - pointerX * 0.104
    this.real.lookAt(camera.position)
    this.real.rotateZ(bank)
    this.real.rotateY(-0.61 - pointerY * 0.24 - drift * 0.1 - spin - roll)
    this.real.rotateZ(-bank * 1.13)
    this.real.updateMatrixWorld()
  }
}
