import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { cardDepth, cardH, cardW } from '../src/scene/engraving'
import { padding, Rig } from '../src/scene/layout'
import { bend, halfHeight } from '../src/scene/paper'

test('a moeda de R$ 1 fica visível no painel, no acesso e no extrato em repouso e durante o giro', () => {
  const rig = new Rig()
  for (const [width, height, macro] of [
    [418, 307, 0], [215, 158, 0], [570, 432, 0], [756, 196, 1], [172, 81, 1],
  ]) {
    const frame = { x: 0, y: 0, width, height, hero: 0, macro, trail: 0, scroll: 0 }
    // O extrato recorta a margem extra do canvas. Nas demais telas ela é visível.
    const crop = macro ? padding : 1
    const minRadius = 0.05 * (1000 * height / width)
    for (const [px, py] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16
        const pose = JSON.stringify({ width, height, px, py, t })
        rig.setFrame(frame, px, py, {
          drift: -py, pulse: 4 * t * (1 - t), spin: t * (2 - t) * Math.PI * 2, glint: -1,
        })
        assert.ok(rig.real.visible, pose)
        assert.ok(rig.real.scale.x > minRadius && rig.real.scale.y > minRadius, pose)
        for (const z of [0, -0.151]) {
          for (let j = 0; j < 32; j++) {
            const angle = j * Math.PI / 16
            const pt = new Vector3(Math.cos(angle), Math.sin(angle), z)
              .applyMatrix4(rig.real.matrixWorld).project(rig.camera)
            assert.ok(Math.max(Math.abs(pt.x), Math.abs(pt.y)) * crop < 1 && Math.abs(pt.z) < 1, pose)
          }
        }
      }
    }
  }
})

test('as bordas da cédula ficam visíveis durante o gesto na capa, no painel e no extrato', () => {
  const rig = new Rig()
  for (const [width, height, hero, macro] of [
    [906, 744, 1, 0], [375, 309, 1, 0], [411, 270, 1, 0],
    [418, 307, 0, 0], [756, 196, 0, 1], [172, 81, 0, 1],
  ]) {
    const frame = { x: 0, y: 0, width, height, hero, macro, trail: 0, scroll: 0 }
    for (const pointer of [-1, 1]) {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16
        rig.setFrame(frame, pointer, -pointer, {
          drift: pointer, pulse: 4 * t * (1 - t), spin: t * (2 - t) * Math.PI * 2, glint: -1,
        })
        for (let j = -16; j <= 16; j++) {
          for (const edge of [-halfHeight, halfHeight]) {
            const x = j / 16
            const { y, z } = bend(x, edge)
            const pt = new Vector3(x, y, z).applyMatrix4(rig.bill.matrixWorld).project(rig.camera)
            assert.ok(Math.max(Math.abs(pt.x), Math.abs(pt.y)) * padding < 1, JSON.stringify(frame))
          }
        }
      }
    }
  }
})

test('o cartão preserva a margem do título e do menu nos quatro cantos da janela', () => {
  const rig = new Rig()
  const frame = { x: 0, y: 0, width: 906, height: 744, hero: 1, macro: 0, trail: 0, scroll: 0 }
  for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const drift of [-1.32, 0, 1.32]) {
      rig.setFrame(frame, px, py, { drift, pulse: 0, spin: 0, glint: -1 })
      for (const x of [-cardW / 2, cardW / 2]) {
        for (const y of [-cardH / 2, cardH / 2]) {
          const corner = new Vector3(x, y, 0).applyMatrix4(rig.card.matrixWorld).project(rig.camera)
          assert.ok(Math.max(-corner.x, corner.y) * padding < 0.921)
        }
      }
    }
  }
})

test('as duas faces do cartão ficam dentro do quadro durante a rolagem', () => {
  const rig = new Rig()
  for (const [width, height] of [[1029, 796], [860, 620], [375, 309]]) {
    for (let i = 0; i <= 40; i++) {
      const frame = { x: 0, y: 0, width, height, hero: 1, macro: 0, trail: 0, scroll: i / 40 }
      for (const pointer of [-1, 0, 1]) {
        rig.setFrame(frame, pointer, -pointer, { drift: 0, pulse: 0, spin: 0, glint: -1 })
        for (const x of [-cardW / 2, cardW / 2]) {
          for (const y of [-cardH / 2, cardH / 2]) {
            for (const z of [0, -cardDepth]) {
              const point = new Vector3(x, y, z).applyMatrix4(rig.card.matrixWorld).project(rig.camera)
              assert.ok(Math.max(Math.abs(point.x), Math.abs(point.y)) < 1, JSON.stringify(frame))
            }
          }
        }
      }
    }
  }
})
