import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { cardDepth, cardH, cardW } from '../src/scene/engraving'
import { padding, Rig } from '../src/scene/layout'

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
