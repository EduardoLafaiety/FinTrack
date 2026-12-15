import { Plane, Raycaster, Vector2, Vector3, type Object3D } from 'three'
import { cardH, cardW, radius, rgbBand, surface } from './engraving'
import type { Finish } from './finish'
import { padding, type Rig } from './layout'
import { bend } from './paper'

// Pré-renderize uma vez a ondulação da folha. O CSS anima a projeção inteira.
function banknote(image: HTMLImageElement) {
  const w = image.naturalWidth, h = image.naturalHeight
  const margin = Math.ceil(w * 0.08)
  const sheet = surface(w, h + margin * 2)
  for (let i = 0; i < w; i++) {
    const x = 2 * i / w - 1
    const point = bend(x, 0)
    const slope = (bend(x + 0.001, 0).z - point.z) * 1000
    const y = Math.round(margin - point.y * w * 0.5)
    sheet.drawImage(image, i, 0, 1, h, i, y, 1, h)
    sheet.fillStyle = slope > 0 ? '#fffde8' : '#171c15'
    sheet.globalAlpha = Math.abs(slope) * 0.24
    sheet.fillRect(i, y, 1, h)
    sheet.globalAlpha = 1
  }
  return sheet.canvas
}

// O CSS recebe a projeção da mesma câmera.
export function buildFallback(host: HTMLElement, rig: Rig, art: Finish) {
  const field = document.createElement('div')
  field.style.cssText = 'position:absolute;inset:0;transform-style:preserve-3d'
  host.replaceChildren(field)
  host.dataset.renderer = 'fallback'
  const overlay = surface(cardW * 2, cardH * 2)
  const light = rgbBand()
  const edge = surface(light.width, light.height)
  edge.drawImage(light, 0, 0)
  const plane = new Plane(new Vector3(0, 0, 1))
  const ray = new Raycaster()
  let painted = -1,
    version = -1

  function project(group: HTMLElement, object: Object3D, unit: number) {
    field.append(group)
    return (scale: number) => {
      group.hidden = !object.visible
      const matrix = object.matrixWorld.elements.map((v, index) => {
        if (index === 15) return 1
        const factor = index >= 12 ? 1 : unit
        const sign = (index % 4 === 1 ? -1 : 1) * (index >= 4 && index < 8 ? -1 : 1)
        return v * scale * factor * sign
      })
      group.style.transform = 'matrix3d(' + matrix.join(',') + ')'
    }
  }

  function part(face: HTMLCanvasElement, object: Object3D, reverse?: HTMLCanvasElement) {
    const card = object === rig.card
    const group = document.createElement('div')
    const w = card ? cardW : 500,
      h = card ? cardH : 500
    group.style.cssText =
      'position:absolute;left:50%;top:50%;transform-style:preserve-3d;' +
      'width:' +
      w +
      'px;height:' +
      h +
      'px;margin:' +
      -h * 0.5 +
      'px 0 0 ' +
      -w * 0.5 +
      'px'
    const box =
      'position:absolute;inset:0;width:100%;height:100%;max-width:none;border-radius:' +
      (card ? radius + 'px' : '50%') +
      ';'
    const rim = card ? '#675e53,#fff8ed,#847768,#c6b7a1,#fffcef' : '#935718,#ffe194,#855623,#d78f21,#fffbc6'
    function illuminate(strip: HTMLCanvasElement, depth: number) {
      const clip = document.createElement('div')
      clip.style.cssText = box + 'overflow:hidden;transform:translateZ(' + depth + 'px)'
      strip.style.cssText = 'position:absolute;left:0;top:0;max-width:none;will-change:transform;height:100%'
      strip.style.width = strip.width + 'px'
      clip.append(strip)
      group.append(clip)
    }
    for (let i = 12; i > 0; i--) {
      if (card && i > 6 && i < 11) {
        if (i === 10) illuminate(edge.canvas, -i)
        continue
      }
      const layer = document.createElement('div')
      layer.style.cssText =
        box +
        'transform:translateZ(-' +
        (card ? i : i * 3.1) +
        'px);background:' +
        (card
          ? 'linear-gradient(120deg,' + rim + ')'
          : 'repeating-conic-gradient(' + rim + ' 2.25deg)')
      group.append(layer)
    }
    if (card) illuminate(light, 0)
    face.style.cssText = box + 'transform:translateZ(.25px)'
    group.append(face)
    const flash = card ? document.createElement('div') : null
    if (card) {
      overlay.canvas.style.cssText = box + 'transform:translateZ(.5px)'
      group.append(overlay.canvas)
    } else if (reverse) {
      reverse.style.cssText = box + 'transform:translateZ(-37.5px) rotateY(180deg)'
      face.style.filter = reverse.style.filter = 'brightness(1.12)'
      group.append(reverse)
    }
    if (flash) {
      flash.style.cssText = box + 'transform:translateZ(.7px);background:linear-gradient(104deg,transparent 42%,#fffbe976 50%,transparent 58%) 0% 50%/200% 100% no-repeat'
      group.append(flash)
    }
    const update = project(group, object, card ? 1 : 2 / w)
    return (scale: number) => {
      update(scale)
      if (flash) {
        flash.hidden = rig.sweep < -0.45
        flash.style.backgroundPositionX = (1 - rig.sweep) * 100 + '%'
      }
    }
  }
  const parts = [part(art.graphite, rig.card)]
  const { coin, bill } = art.currency
  if (coin) parts.push(part(coin.front, rig.real, coin.back))
  if (bill) {
    const group = document.createElement('div')
    const sheet = banknote(bill)
    group.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0'
    sheet.style.cssText = 'position:absolute;max-width:none;transform:translate(-50%,-50%)'
    group.append(sheet)
    parts.push(project(group, rig.bill, 2 / sheet.width))
  }
  return {
    hit(x: number, y: number) {
      ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), rig.camera)
      const local = ray.ray.clone().applyMatrix4(rig.card.matrixWorld.clone().invert())
      const pt = local.intersectPlane(plane, new Vector3())
      if (pt && Math.abs(pt.x) <= cardW / 2 && Math.abs(pt.y) <= cardH / 2)
        return { x: pt.x / cardW + 0.5, y: pt.y / cardH + 0.5 }
    },
    render(amount: number, width: number) {
      const k = width / (padding * 1000)
      field.style.perspective = rig.camera.position.z * k + 'px'
      for (const update of parts) update(k)
      const offset = (1 - art.phase) * (light.width - cardW)
      light.style.transform = edge.canvas.style.transform = 'translateX(-' + offset + 'px)'
      if (painted !== amount || version !== art.version) {
        version = art.version
        painted = amount
        art.blend(overlay, amount, light, offset)
      }
    },
    dispose() {
      field.remove()
    },
  }
}
