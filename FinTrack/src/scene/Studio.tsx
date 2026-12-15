import { useLayoutEffect, useRef } from 'react'
import { viewportPointer } from '../pointer'
import { loadCurrency, type Currency } from './currency'
import { buildFallback } from './fallback'
import { Finish } from './finish'
import { spectrumPhase } from './spectrum'
import {
  Rig,
  clamp,
  interpolate,
  margin,
  padding,
  positionOf,
  type Frame,
  type StudioOptions,
} from './layout'
import { buildWebGL } from './webgl'

function mount(host: HTMLDivElement) {
  const rig = new Rig()
  const shadows = document.createElement('div')
  const stage = document.createElement('div')
  stage.style.cssText = 'position:absolute;overflow:hidden;inset:-' + margin * 100 + '%'
  shadows.style.cssText = 'position:absolute;inset:0'
  host.append(shadows, stage)
  const dark =
    'radial-gradient(ellipse closest-side,rgba(16,13,5,.68),rgba(20,17,7,.29) 47%, rgba(25,20,10,.08) 76%,transparent)'
  function shade(css: string) {
    const layer = document.createElement('div')
    layer.style.cssText = 'position:absolute;background:' + dark + ';border-radius:50%;' + css
    shadows.appendChild(layer)
    return layer
  }
  const base = shade('left:-2%;width:101%;height:20%'),
    contact = shade('left:0;width:43%;height:11%'),
    bill = shade('height:13%'),
    real = shade('height:11%')
  let currency: Currency | undefined
  let disposed = false
  loadCurrency().then((value) => {
    if (disposed) return
    currency = value
    wake()
  })
  let finish: Finish | undefined
  let engine: ReturnType<typeof buildFallback> | ReturnType<typeof buildWebGL> | undefined
  let options: StudioOptions = { mode: 'none', motion: false, explore: false }
  let frame = 0,
    previous = 0,
    start = 0,
    duration = 0
  let from: Frame | undefined, current: Frame | undefined
  let targetX = 0,
    targetY = 0,
    x = 0,
    y = 0,
    amount = 0
  let pen: { x: number; y: number } | undefined
  let anchor: HTMLElement | null = null
  let until = 0,
    scrollingUntil = 0
  let turnStart = -Infinity, lightStart = -Infinity, breatheUntil = 0
  let entrance = false
  let idle = false
  let selected: Element | null = null
  const turnDuration = 920

  function glint(spin: boolean) {
    if (!options.motion || options.mode === 'none') return
    lightStart = performance.now()
    if (spin && lightStart - turnStart > turnDuration) turnStart = lightStart
    breatheUntil = lightStart + 5400
    wake(turnDuration + 60)
  }

  // Aciona a mesma coreografia por clique, toque e ativação do botão pelo teclado.
  function play(event: Event) {
    const item = event.target instanceof Element ? event.target : null
    if (item?.closest('[data-studio]') && !document.querySelector('dialog[open]')) glint(true)
  }

  function highlight(event: Event) {
    const next = event.target instanceof Element
      ? event.target.closest('.entry-row, .flows button, .plot-point')
      : null
    if (next && next !== selected && !document.querySelector('dialog[open]')) glint(false)
    selected = next
  }

  // Trocas de rota podem ser interrompidas antes que o próximo bloco receba dados.
  // A origem é sempre a última pose efetivamente exibida, incluindo o atraso da moeda.
  function retarget(ms: number) {
    start = 0
    duration = ms
    from = options.mode === 'none' || host.hidden ? undefined : current
  }
  const resize = new ResizeObserver(() => wake())
  function wake(ms = 300) {
    idle = false
    until = Math.max(until, performance.now() + ms)
    if (!frame && !document.hidden && options.mode !== 'none') frame = requestAnimationFrame(draw)
  }
  function find() {
    const next = document.querySelector<HTMLElement>('[data-studio]')
    if (anchor !== next) {
      if (anchor) resize.unobserve(anchor)
      if (next && start) retarget(490)
      anchor = next
      if (anchor) resize.observe(anchor)
    }
    wake()
  }
  const observer = new MutationObserver(find)
  observer.observe(document.body, { childList: true, subtree: true })

  function initialize(art: Finish) {
    const canvas = document.createElement('canvas')
    try {
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
      if (gl) {
        const backend = buildWebGL(stage, rig, art, canvas, gl)
        canvas.addEventListener(
          'webglcontextlost',
          (event) => {
            event.preventDefault()
            backend.dispose()
            engine = buildFallback(stage, rig, art)
            wake()
          },
          { once: true },
        )
        return backend
      }
    } catch {
      // Falha de inicialização do driver. O navegador ainda pode projetar as camadas em CSS.
    }
    return buildFallback(stage, rig, art)
  }

  function draw(now: number) {
    frame = 0
    if (document.hidden || options.mode === 'none' || !currency) {
      host.hidden = true
      return
    }
    // A flutuação da capa pode rodar a 30 fps. Um gesto retoma a taxa da tela.
    if (idle && now - previous < 32) {
      frame = requestAnimationFrame(draw)
      return
    }
    const target = anchor?.isConnected ? positionOf(anchor, options.mode) : undefined
    if (!target?.width || !target.height) {
      // Conserva a pose durante breves esperas de rede, sem animar em direção a uma caixa vazia.
      if (!current || !options.motion || now >= until) host.hidden = true
      else frame = requestAnimationFrame(draw)
      return
    }
    const dt = Math.max(0, (now - previous) / 1000)
    previous = now
    const modals = document.querySelector('dialog[open]')
    if (!start) start = now
    // A primeira compilação do driver pode bloquear um quadro. Limitar o avanço
    // impede que o objeto pule a maior parte da curva quando a GPU volta a responder.
    else if (from && dt > 0.09) start += Math.min(100, dt * 1000 - 90)
    const elapsed = duration && from && options.motion && !modals ? clamp((now - start) / duration) : 1
    const bleed = target.height * margin
    if (elapsed === 1 && (target.y + target.height + bleed < 0 || target.y - bleed > innerHeight)) {
      host.hidden = true
      return
    }
    if (elapsed === 1) from = undefined
    const t = elapsed * elapsed * (3 - 2 * elapsed)
    current = from && elapsed < 1 ? interpolate(from, target, t) : target
    const { macro, width, height } = current
    const active = options.motion && !modals
    // Inicie o giro depois do primeiro desenho. A criação das texturas e a
    // compilação dos shaders podem consumir a duração inteira da entrada.
    if (entrance && active && engine) {
      entrance = false
      turnStart = lightStart = now
      breatheUntil = now + 5400
    }
    if (!active) {
      targetX = targetY = 0
      pen = undefined
      breatheUntil = 0
      turnStart = lightStart = -Infinity
    }
    const ease = active ? 1 - Math.exp(-Math.min(dt, 0.06) * 13) : 1
    x += ((active ? targetX : 0) - x) * ease
    y += ((active ? targetY : 0) - y) * ease
    const reveal = active ? clamp((current.scroll - 0.14) / 0.55) : 0
    amount += (reveal - amount) * ease
    if (Math.abs(amount - reveal) < 0.001) amount = reveal
    // Um giro finito. O arco da moeda é parabólico, a rotação desacelera ao pousar.
    const turn = active ? clamp((now - turnStart) / turnDuration) : 1
    const light = active ? clamp((now - lightStart) / 750) : 1
    const landing = options.mode === 'landing'
    const breathing = active && (landing ? current.scroll < 1 : now < breatheUntil)
    const weight = landing ? 1.32 * (1 - current.scroll) : clamp((breatheUntil - now) / 1300)
    const drift = breathing ? Math.sin(now * 0.0018) * weight : 0
    const pulse = 4 * turn * (1 - turn)
    rig.setFrame(active ? current : { ...current, scroll: 0 }, x, y, {
      drift,
      pulse,
      spin: turn === 1 ? 0 : turn * (2 - turn) * Math.PI * 2,
      glint: light < 1 ? light * 1.9 - 0.45 : -1,
    })
    host.hidden = false
    host.style.width = width + 'px'
    host.style.height = height + 'px'
    host.style.transform = 'translate3d(' + current.x + 'px,' + current.y + 'px,0)'
    // No enquadramento rasante o cartão sai de cena aos poucos, sem corte brusco.
    host.style.clipPath = macro > 0 ? 'inset(' + (macro - 1) * margin * 100 + '%)' : ''
    base.style.top = 80 + macro * 3 + drift * 0.45 + '%'
    base.style.opacity = String(1 - macro * 0.4 - pulse * 0.25 - drift * 0.08)
    contact.style.top = 84 + macro * 4 + '%'
    bill.style.left = 44 + macro * 19 + '%'
    bill.style.width = 50 - macro * 15 + pulse * 4 + '%'
    bill.style.opacity = String(currency.bill ? 0.8 - 0.6 * pulse : 0)
    bill.style.top = 89 - macro * 5 + '%'
    real.hidden = !currency.coin
    real.style.left = rig.coinShadow.left + '%'
    real.style.top = rig.coinShadow.top + '%'
    real.style.width = rig.coinShadow.width + '%'
    finish ??= new Finish(currency)
    engine ??= initialize(finish)
    // O cartão acompanha o mesmo ciclo das linhas visíveis.
    const flowing = active && amount < 1
    if (flowing) finish.phase = spectrumPhase(now)
    const hit =
      pen && active
        ? engine.hit(
            ((pen.x - current.x) / width + margin) / padding,
            ((pen.y - current.y) / height + margin) / padding,
          )
        : undefined
    finish.stamp(hit, active ? dt : 1)
    pen = undefined
    engine.render(amount, width * padding, height * padding, elapsed < 1 || now < scrollingUntil)
    const animating =
      now < until ||
      (active && (entrance || turn < 1 || light < 1)) ||
      elapsed < 1 ||
      finish.fade > 0 ||
      amount !== reveal ||
      (active && Math.abs(x - targetX) + Math.abs(y - targetY) > 0.001)
    idle = (breathing || flowing) && !animating
    if (animating || breathing || flowing) frame = requestAnimationFrame(draw)
  }

  function release() {
    if (targetX || targetY || pen) {
      pen = undefined
      targetX = targetY = 0
      wake()
    }
  }
  function pointer(event: PointerEvent) {
    if (
      !current ||
      !options.motion ||
      (event.pointerType === 'touch' && !options.explore) ||
      options.mode === 'none' ||
      document.querySelector('dialog[open]')
    )
      return
    const { clientX, clientY } = event
    if (current.y + current.height * (1 + margin) <= 0 || current.y - current.height * margin >= innerHeight)
      return release()
    const u = (clientX - current.x) / current.width
    const v = (clientY - current.y) / current.height
    if (event.pointerType === 'touch') {
      // O gesto de exploração continua limitado ao cartão para preservar a rolagem.
      if (u < 0 || u > 1 || v < 0 || v > 1) return release()
      targetX = (u * 2 - 1) * 2.7
      targetY = (v * 2 - 1) * 2.7
    } else {
      const cursor = viewportPointer(event)
      targetX = cursor.x
      targetY = cursor.y
    }
    // Somente o pincel de metal segue a posição física sobre a superfície.
    pen = u >= -margin && u <= 1 + margin && v >= -margin && v <= 1 + margin
      ? { x: clientX, y: clientY }
      : undefined
    wake(90)
  }

  function scroll() {
    pen = undefined
    scrollingUntil = performance.now() + (options.mode === 'landing' ? 420 : 120)
    wake(options.mode === 'landing' ? 620 : 300)
  }
  function change() {
    wake()
  }
  function endTouch(event: PointerEvent) {
    if (event.pointerType === 'touch') release()
  }
  window.addEventListener('pointermove', pointer, { passive: true })
  window.addEventListener('click', play)
  window.addEventListener('pointerover', highlight)
  window.addEventListener('focusin', highlight)
  document.documentElement.addEventListener('pointerleave', release)
  window.addEventListener('pointerdown', pointer, { passive: true })
  window.addEventListener('pointercancel', release)
  window.addEventListener('pointerup', endTouch)
  window.addEventListener('blur', release)
  window.addEventListener('scroll', scroll, { passive: true })
  window.addEventListener('resize', change)
  document.addEventListener('visibilitychange', change)
  document.fonts.addEventListener('loadingdone', change)

  return {
    update(next: StudioOptions) {
      const changed = next.mode !== options.mode
      if (changed) {
        retarget(next.mode === 'landing' || options.mode === 'landing' ? 740 : 530)
        selected = null
        release()
      }
      if ((!next.explore && options.explore) || !next.motion) release()
      if (changed || next.motion !== options.motion) {
        entrance = next.motion && next.mode !== 'none' && next.mode !== 'access'
      }
      options = next
      if (next.mode === 'none') host.hidden = true
      find()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      resize.disconnect()
      engine?.dispose()
      host.replaceChildren()
      window.removeEventListener('pointermove', pointer)
      window.removeEventListener('click', play)
      window.removeEventListener('pointerover', highlight)
      window.removeEventListener('focusin', highlight)
      document.documentElement.removeEventListener('pointerleave', release)
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('pointerup', endTouch)
      window.removeEventListener('blur', release)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', change)
      document.removeEventListener('visibilitychange', change)
      document.fonts.removeEventListener('loadingdone', change)
    },
  }
}

export function Studio({ mode, motion, explore }: StudioOptions) {
  const ref = useRef<HTMLDivElement>(null)
  const controller = useRef<ReturnType<typeof mount> | null>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    const scene = mount(ref.current)
    controller.current = scene
    return () => {
      scene.dispose()
      controller.current = null
    }
  }, [])
  useLayoutEffect(
    () => controller.current?.update({ mode, motion, explore }),
    [mode, motion, explore],
  )
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-studio-layer=""
      style={{ position: 'fixed', top: 0, left: 0, zIndex: 2, pointerEvents: 'none' }}
    />
  )
}
