import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Menu, Plus, X } from 'lucide-react'
import type { User } from '../shared/types'
import type { Settings } from './motion'
import { Brand, money } from './ui'
import { Demo } from './Access'
import { Contours } from './Art'
import { RgbStroke } from './scene/RgbStroke'
import { routeHref } from './navigation'
import './landing.css'

const repository = 'https://github.com/EduardoLafaiety/FinTrack'
const accessLabel = __PAGES__ ? 'Como Usar' : 'Criar Conta'
const sections = [
  ['topo', 'Início', 'Seu dinheiro, sob controle.'],
  ['recursos', 'Recursos', 'Contas, categorias e limites mensais.'],
  ['demonstracao', 'Experimente', 'Uma despesa de R$ 50 muda o quê?'],
  ['duvidas', 'Dúvidas', 'Registro manual e exportação dos dados.'],
]

// Um gesto contínuo em cada prévia: marca, contas, saldo e perguntas.
const sketches = [
  'M12 114 Q113 77 135 120 C146 142 64 131 90 92 C112 55 198 31 210 18 C138 28 89 84 67 128 Q113 59 201 62 Q170 78 128 84 L288 80',
  'M5 131 L103 117 L135 45 L267 21 L233 100 L104 121 L74 107 L110 30 L229 6 L219 26 M127 63 L248 38 M133 100 L170 93',
  'M6 123 L46 123 Q56 123 69 96 L94 41 Q99 30 106 43 L141 99 Q149 111 157 94 L186 52 Q191 44 195 49 L208 60 L267 14 L239 18 M267 14 L262 45',
  'M16 122 Q67 103 136 104 C130 79 212 79 205 40 C201 1 96 -2 84 46 Q80 61 94 52 M145 126 Q131 137 149 135 C156 133 154 125 145 126 L289 107',
]
const faq = [
  ...(__PAGES__ ? [[
    'Onde ficam os dados da demonstração?',
    'Os lançamentos ficam nesta aba. Use apenas informações fictícias e restaure os exemplos em Meu perfil. Para usar a versão com cadastro, siga as instruções no GitHub.',
  ]] : []),
  [
    'Preciso conectar meu banco?',
    'Não. Informe o saldo inicial de cada conta e registre suas movimentações. O FinTrack não solicita senhas bancárias.',
  ],
  [
    'Como registro uma transferência?',
    'Em Nova movimentação, escolha Transferência, informe o valor, a data e duas contas diferentes. Registre apenas uma transferência que já fez. O FinTrack não envia dinheiro.',
  ],
  [
    'Posso exportar meus dados?',
    'Sim. Escolha o período e os filtros em Movimentações e selecione Exportar CSV. O arquivo inclui todos os resultados, mesmo os de outras páginas.',
  ],
]

function MenuPublic({
  close,
  user,
  settings,
}: {
  close: () => void
  user?: User | null
  settings: Settings
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  function dismiss() {
    const node = ref.current!
    if (!settings.motion) return close()
    const exit = node.animate(
      [{ clipPath: 'ellipse(95% 135% at 50% 0)' }, { clipPath: 'ellipse(65% 0% at 50% 0)' }],
      { duration: 230, easing: 'cubic-bezier(.65,0,.65,1)', fill: 'forwards' },
    )
    exit.onfinish = close
  }
  return (
    <dialog
      className="public-menu"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      aria-label="Menu principal"
    >
      <div className="section-head">
        <Brand />
        <button className="square" onClick={dismiss} aria-label="Fechar menu">
          <X />
        </button>
      </div>
      <div className="menu-body">
        <nav>
          {sections.map(([id, title], i) => (
            <a
              key={id}
              href={'#' + id}
              data-preview={index === i}
              onFocus={() => setIndex(i)}
              onMouseEnter={() => setIndex(i)}
              onClick={close}
            >
              <span className="menu-window">
                <span>{title}</span>
                <span aria-hidden="true">{title}</span>
              </span>
              <ArrowUpRight />
            </a>
          ))}
        </nav>
        <div key={index} className="menu-preview" aria-hidden="true">
          <Contours />
          <svg viewBox="0 0 300 145" className="preview-sketch" fill="none">
            <RgbStroke period={300} tips={[]}>
              <path d={sketches[index]} pathLength="1" />
            </RgbStroke>
          </svg>
          <span className="eyebrow">0{index + 1}</span>
          <p>{sections[index][2]}</p>
        </div>
      </div>
      <div className="menu-access">
        {user && (
          <a className="link" href={routeHref('/app')}>
            Meu Painel <ArrowUpRight />
          </a>
        )}
        <a className="link" href={__PAGES__ ? repository : routeHref('/entrar')}>
          {__PAGES__ ? 'GitHub' : 'Entrar'}
        </a>
        <a className="btn primary" href={routeHref(__PAGES__ ? '/entrar' : '/cadastro')}>
          {accessLabel}
        </a>
        <button
          type="button"
          className="link"
          aria-describedby="motion-status"
          onClick={() => settings.setMotion(!settings.motion)}
        >
          {settings.motion ? 'Pausar Animações' : 'Retomar Animações'}
        </button>
        <span className="sr" role="status" id="motion-status">
          {settings.motion ? 'Animações ativas.' : 'Animações pausadas.'}
        </span>
      </div>
    </dialog>
  )
}

function Preview() {
  const [added, add] = useState(false)
  const [summary, show] = useState(false)
  const spent = added ? 53000 : 48000
  return (
    <section id="demonstracao" className="preview intro-section">
      <div>
        <span className="eyebrow">Teste com dados de exemplo</span>
        <h2>
          Registre uma <em>despesa.</em>
        </h2>
        <p>Experimente lançar R$ 50 em Alimentação. Esta prévia fica separada da sua conta.</p>
        <button className="btn demo" aria-pressed={added} onClick={() => add(!added)}>
          {added ? 'Desfazer despesa' : 'Registrar R$ 50'}
          <ArrowUpRight />
        </button>
      </div>
      <div className="preview-result">
        <h3>Veja quanto resta</h3>
        <div aria-live="polite">
          <b key={spent}>{money(60000 - spent)}</b>
          <div className="meter">
            <i style={{ width: spent / 600 + '%' }} />
          </div>
          <p>{money(spent)} de R$ 600,00 em Alimentação</p>
        </div>
        <button className="link" aria-expanded={summary} onClick={() => show(!summary)}>
          Confira o mês <Plus />
        </button>
        {summary && (
          <div className="preview-month">
            <span>
              Receitas <b>{money(640000)}</b>
            </span>
            <span>
              Despesas <b>{money(150000 + spent)}</b>
            </span>
            <span>
              Resultado <b>{money(490000 - spent)}</b>
            </span>
          </div>
        )}
      </div>
    </section>
  )
}

interface Props {
  done: (user: User) => void
  user?: User | null
  settings: Settings
  explore: boolean
  toggleExplore: () => void
}
export function Landing({ done, user, settings, explore, toggleExplore }: Props) {
  const [menu, setMenu] = useState(false)
  const page = useRef<HTMLElement>(null)
  const { motion } = settings
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [])
  useLayoutEffect(() => {
    if (!motion) return
    const root = page.current!
    const opening = root.querySelector<HTMLElement>('.opening')!
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>(
        '.features h2, .preview > div, .questions h2, .questions details',
      ),
    )
    // A rolagem dispara a entrada. A animação termina mesmo com a roda parada.
    const notes = root.querySelectorAll<HTMLElement>('.feature-notes article')
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.setAttribute('data-in-view', '')
        else if (entry.boundingClientRect.top >= innerHeight) entry.target.removeAttribute('data-in-view')
      }
    })
    notes.forEach((note) => observer.observe(note))

    let frame = 0, previous = 0
    let travel = Math.min(1, Math.max(0, scrollY / (opening.clientHeight * 0.82)))
    const measure = (now: number) => {
      frame = 0
      const height = window.innerHeight
      const goal = Math.min(1, Math.max(0, scrollY / (opening.clientHeight * 0.82)))
      // Um único progresso para a câmera e o fundo, sem alterar a rolagem nativa.
      const dt = previous ? Math.min(48, now - previous) : 16
      previous = now
      travel += (goal - travel) * (1 - Math.exp(-dt / 72))
      if (Math.abs(goal - travel) < 0.0005) travel = goal
      const remaining = Math.max(0, root.getBoundingClientRect().bottom - height)
      const positions = targets.map((item) => item.getBoundingClientRect().top)
      root.style.setProperty('--scroll', String(travel))
      targets.forEach((item, index) => {
        const visible = height - positions[index]
        const track = Math.max(1, Math.min(height * 0.3, visible + remaining))
        const progress = Math.min(1, Math.max(0, visible / track))
        item.style.setProperty('--enter', String(progress))
      })
      if (travel !== goal) frame = requestAnimationFrame(measure)
      else previous = 0
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure(performance.now())
    const size = new ResizeObserver(schedule)
    size.observe(root)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      notes.forEach((note) => note.removeAttribute('data-in-view'))
      size.disconnect()
      root.style.removeProperty('--scroll')
      targets.forEach((item) => item.style.removeProperty('--enter'))
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [motion])
  return (
    <main className="landing" tabIndex={-1} ref={page} data-motion={motion ? 'on' : 'off'}>
      <div className="opening" id="topo">
        <svg className="opening-wave" viewBox="0 0 1600 320" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 292C660 292 780 40 1600 40V320H0Z" fill="var(--surface)" />
          <g fill="none" stroke="currentColor">
            {Array.from({ length: 13 }, (_, index) => (
              <path key={index} d={`M0 ${292 + index * 2} C660 ${292 + index * 2} 780 ${40 + index * 17} 1600 ${40 + index * 17}`} />
            ))}
          </g>
          <RgbStroke period={1600} tips={[[0, 292, 112], [1600, 40, 112]]}>
            <path d="M0 292C660 292 780 40 1600 40" fill="none" strokeWidth="3" />
          </RgbStroke>
        </svg>
        <div className="opening-grid">
          <header className="public-header">
            <a href="#topo" className="home">
              <Brand />
            </a>
            <a href={__PAGES__ ? repository : routeHref('/entrar')} className="signin">
              {__PAGES__ ? 'GitHub' : 'Entrar'} <ArrowUpRight />
            </a>
            <a href={routeHref(__PAGES__ ? '/entrar' : '/cadastro')} className="btn primary">
              {accessLabel}
            </a>
            <button
              className="square"
              onClick={() => setMenu(true)}
              aria-label="Abrir menu"
              aria-haspopup="dialog"
              aria-expanded={menu}
            >
              <Menu />
            </button>
          </header>
          <div className="cover-type">
            <h1>
              <span>Seu </span>
              <span>dinheiro, </span>
              <em>
                sob controle.
                <svg className="mobile-ink" viewBox="0 0 320 18" preserveAspectRatio="none" aria-hidden="true">
                  <RgbStroke period={320} tips={[[2, 16, 42], [318, 16, 42]]}>
                    <path d="M2 16 Q160 -11 318 16" fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                  </RgbStroke>
                </svg>
              </em>
            </h1>
            <p>Organize suas finanças sem conectar seu banco.</p>
            <Demo done={done} />
          </div>
          <button
            type="button"
            className="opening-art"
            data-studio=""
            data-explore={motion && explore}
            disabled={!motion}
            aria-label="Girar a moeda e iluminar o cartão"
          >
            <Contours />
            <svg
              className="ink-stroke orbit-back"
              viewBox="0 0 900 744"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {/* Alinhe a parte da órbita atrás da moeda à frente, deslocada 35,45% da capa. */}
              <RgbStroke period={440} origin={-510} tips={[[89, 160, 18], [331, 80, 22], [183, 187, 12], [231, 149, 12]]}>
                <path pathLength="1" d="M89 160C98 111 307 54 331 80M183 187Q204 166 231 149" />
              </RgbStroke>
            </svg>
          </button>
          <svg
            className="ink-stroke orbit-front"
            viewBox="0 0 1440 900"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <RgbStroke period={440} tips={[[293, 599, 33], [697, 262, 35], [600, 233, 23], [822, 160, 21]]}>
              <path pathLength="1" d="M293 599 C143 616 106 609 180 592 S341 572 431 578 S518 581 541 564 C606 516 590 326 697 262" />
              <path pathLength="1" d="M600 233 C557 311 851 199 859 172 C865 158 844 158 822 160" />
            </RgbStroke>
          </svg>
          <button hidden={!motion} className="eyebrow explore" onClick={toggleExplore} aria-pressed={explore}>
            {explore ? 'Sair do 3D' : 'Explorar 3D'}
          </button>
        </div>
      </div>
      <section id="recursos" className="features intro-section">
        <Contours />
        <h2>
          <span>Entra</span> <em>e sai.</em>
          <svg className="features-ink" viewBox="0 0 640 140" fill="none" aria-hidden="true">
            <RgbStroke period={640} tips={[[92, 96, 17], [502, 42, 40]]}>
              <path pathLength="1" d="M92 96 C-56 119 41 56 244 90 S592 111 619 50 C632 18 535 23 502 42" />
            </RgbStroke>
          </svg>
        </h2>
        <div className="feature-notes">
          <article>
            <h3>Junte suas contas</h3>
            <p>
              Veja o saldo da carteira e de cada conta em reais. Registre transferências sem contar o dinheiro
              duas vezes.
            </p>
          </article>
          <article>
            <h3>Planeje seus gastos</h3>
            <p>
              Defina limites por categoria e acompanhe os próximos vencimentos antes de confirmar cada
              pagamento.
            </p>
          </article>
          <article>
            <h3>Entenda o mês</h3>
            <p>Selecione um ponto do gráfico para conferir quais lançamentos mudaram o seu saldo.</p>
          </article>
        </div>
      </section>
      <Preview />
      <section id="duvidas" className="questions intro-section">
        <h2>
          Dúvidas <em>frequentes.</em>
        </h2>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer>
        <a href="#topo">
          <Brand />
        </a>
        <a href={routeHref(__PAGES__ ? '/entrar' : '/cadastro')} className="btn primary">
          {accessLabel}
        </a>
        <a href={__PAGES__ ? repository : routeHref('/entrar')} className="link">
          {__PAGES__ ? 'GitHub' : 'Entrar'} <ArrowUpRight />
        </a>
      </footer>
      {menu && <MenuPublic user={user} settings={settings} close={() => setMenu(false)} />}
    </main>
  )
}
