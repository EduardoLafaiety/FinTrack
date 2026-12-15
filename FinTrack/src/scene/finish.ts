import type { Currency } from './currency'
import { cardH, cardW, cardSurface, surface } from './engraving'

export interface UV {
  x: number
  y: number
}

// O desenho fica em coordenadas da face. A câmera e a mão podem se mover independentemente.
export class Finish {
  graphite = cardSurface(false)
  platinum = cardSurface(true)
  mask = surface(384, 224)
  phase = 0
  fade = 0
  version = 0
  private last?: UV
  private halo?: CanvasRenderingContext2D

  constructor(readonly currency: Currency) {}

  stamp(hit: UV | undefined, dt: number) {
    if (!hit && !this.fade) return
    const c = this.mask
    const { width, height } = c.canvas
    c.save()
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt)
      c.globalCompositeOperation = 'destination-out'
      c.fillStyle = 'rgba(0,0,0,' + (this.fade ? 1 - Math.exp(-dt * 3.2) : 1) + ')'
      c.fillRect(0, 0, width, height)
    }
    if (hit) {
      const x = hit.x * width,
        y = (1 - hit.y) * height
      const dx = x - (this.last?.x ?? x),
        dy = y - (this.last?.y ?? y)
      const length = Math.min(Math.hypot(dx, dy), 120)
      c.globalCompositeOperation = 'source-over'
      c.translate(x, y)
      c.rotate(Math.atan2(dy, dx))
      c.translate(-length * 0.35, 0)
      c.scale(1 + length / 86, 1)
      const brush = c.createRadialGradient(0, 0, 9, 0, 0, 62)
      brush.addColorStop(0, '#fff')
      brush.addColorStop(0.5, '#ffffffde')
      brush.addColorStop(1, '#fff0')
      c.fillStyle = brush
      c.fillRect(-62, -62, 124, 124)
      this.last = { x, y }
      this.fade = 0.8
    } else if (!this.fade) {
      this.last = undefined
    }
    this.version++
    c.restore()
  }

  // O modo de compatibilidade usa o mesmo acabamento e a mesma máscara UV.
  blend(to: CanvasRenderingContext2D, amount: number, band: HTMLCanvasElement, offset: number) {
    to.globalCompositeOperation = 'source-over'
    to.drawImage(this.platinum, 0, 0)
    to.globalCompositeOperation = 'destination-in'
    to.drawImage(this.mask.canvas, 0, 0, cardW * 2, cardH * 2)
    if (this.fade > 0 && amount < 1) {
      // Isole a transição da máscara para iluminar só a borda do pincel.
      const mask = this.mask.canvas
      this.halo ??= surface(mask.width, mask.height)
      const halo = this.halo
      halo.globalCompositeOperation = 'copy'
      halo.drawImage(mask, 0, 0)
      halo.globalCompositeOperation = 'source-in'
      halo.drawImage(band, offset, 0, cardW, band.height, 0, 0, mask.width, mask.height)
      halo.globalCompositeOperation = 'destination-out'
      halo.drawImage(mask, 0, 0)
      to.globalCompositeOperation = 'lighter'
      to.drawImage(halo.canvas, 0, 0, cardW * 2, cardH * 2)
    }
    to.globalCompositeOperation = 'source-over'
    to.globalAlpha = amount
    to.drawImage(this.platinum, 0, 0)
    to.globalAlpha = 1
  }
}
