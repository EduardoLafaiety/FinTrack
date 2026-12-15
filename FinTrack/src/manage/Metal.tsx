import { useId } from 'react'
import { Tag } from 'lucide-react'
import type { Category } from '../../shared/types'
import { viewportPointer } from '../pointer'
import { RgbGradient, RgbStroke } from '../scene/RgbStroke'
import { spectrum } from '../scene/spectrum'
import { categoryIcons } from '../ui'
import './metal.css'

// O listener acompanha a montagem da peça. Só o painel ilustrado recebe as variáveis.
export function metalInteraction(panel: HTMLDivElement | null) {
  if (!panel) return
  const { style } = panel
  function move(event: PointerEvent) {
    if (event.pointerType === 'touch' || document.documentElement.dataset.motion !== 'on' ||
        document.querySelector('dialog[open]')) return
    const { x, y } = viewportPointer(event)
    style.setProperty('--metal-x', String(x))
    style.setProperty('--metal-y', String(y))
  }
  function reset() {
    style.removeProperty('--metal-x')
    style.removeProperty('--metal-y')
  }
  window.addEventListener('pointermove', move, { passive: true })
  document.documentElement.addEventListener('pointerleave', reset)
  window.addEventListener('blur', reset)
  return () => {
    window.removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', reset)
    window.removeEventListener('blur', reset)
  }
}

export function Ink() {
  return (
    <svg
      className="manage-ink"
      aria-hidden="true"
      viewBox="0 0 420 36"
      fill="none"
      preserveAspectRatio="none"
    >
      <RgbStroke period={420} tips={[[127, 23, 14], [415, 23, 40]]}>
        <path
          d="M127 23 Q-8 42 8 23 C46 1 309 -3 415 23"
          strokeWidth="3.6"
          strokeLinecap="round"
          pathLength="1"
        />
      </RgbStroke>
    </svg>
  )
}

function MetalCard({ name }: { name?: string }) {
  const id = useId()
  return (
    <div className="fan-card">
      <svg viewBox="0 0 320 200" width="100%" height="100%" fill="none">
        <defs>
          <linearGradient
            id={id}
            gradientUnits="userSpaceOnUse"
            x1="-80"
            x2="320"
            gradientTransform="skewX(22)"
            spreadMethod="repeat"
          >
            {spectrum.map((color, i) => (
              <stop key={i} offset={i / (spectrum.length - 1)} stopColor={color} />
            ))}
          </linearGradient>
          <mask id={id + '-engraving'} stroke="white" strokeWidth=".8">
            {Array.from({ length: 75 }, (_, i) => (
              <path
                key={i}
                d={`M-14 ${209 + i * 0.38} C ${50 + i * 2} ${90 + i * 3} ${262 - i} ${192 - i * 2.7} 336 ${-20 + i * 2.2}`}
              />
            ))}
            <path d="M1 183 Q1 199 17 199 H303 Q319 199 319 183 V17" strokeWidth="2" opacity=".8" />
          </mask>
        </defs>
        <g mask={`url(#${id}-engraving)`}>
          <rect className="fan-spectrum" x="-400" width="800" height="200" fill={`url(#${id})`} />
        </g>
      </svg>
      <i />
      <span>FinTrack</span>
      {name && <strong key={name}>{name}</strong>}
    </div>
  )
}

export function CardFan({ selected, name }: { selected?: string; name?: string }) {
  return (
    <div className="account-fan" aria-hidden="true" key={selected}>
      <MetalCard />
      <MetalCard />
      <MetalCard name={name} />
    </div>
  )
}

// O relevo é decorativo. A lista contém os nomes e todos os controles.
export function Mint({ item }: { item?: Category }) {
  const id = useId()
  const Icon = item && Object.hasOwn(categoryIcons, item.icon) ? categoryIcons[item.icon] : Tag
  return (
    <div className="category-mint" aria-hidden="true" key={item?.id}>
      <div className="mint-face">
        <svg viewBox="0 0 200 200" className="mint-engraving" fill="none" stroke={`url(#${id})`}>
          <defs>
            <RgbGradient id={id} period={210} />
          </defs>
          <circle cx="100" cy="100" r="93" strokeWidth="2" />
          <circle cx="100" cy="100" r="88" strokeWidth="5" strokeDasharray="1 3" />
          {Array.from({ length: 44 }, (_, i) => (
            <ellipse
              key={i}
              cx="100"
              cy="100"
              rx="61"
              ry="84"
              strokeWidth=".85"
              transform={'rotate(' + (i * 180) / 44 + ' 100 100)'}
            />
          ))}
          <circle cx="100" cy="100" r="57" strokeWidth="1.25" />
        </svg>
        <Icon strokeWidth={2.3} className="mint-symbol" stroke={`url(#${id}-symbol)`}>
          <defs>
            <RgbGradient id={id + '-symbol'} period={32} origin={-4} />
          </defs>
        </Icon>
      </div>
    </div>
  )
}

// A escala acompanha o mês do vencimento ou o percentual de consumo.
export function Dial({ value, divisions }: { value: number; divisions: number }) {
  const finish = useId()
  const fraction = Math.min(1, value)
  const pin = `rotate(${fraction * 360})`
  return (
    <svg
      className="metal-dial"
      data-over={value > 1}
      viewBox="-60 -60 120 120"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={finish} x2="0.65" y2="1">
          <stop stopColor="#fcfae4" />
          <stop offset=".3" stopColor="#54584c" />
          <stop offset=".48" stopColor="#c4c4b6" />
          <stop offset=".76" stopColor="#585949" />
          <stop offset="1" stopColor="#ebe6ce" />
        </linearGradient>
        <mask id={finish + '-arc'} maskUnits="userSpaceOnUse" x="-60" y="-60" width="120" height="120">
          <circle
            className="dial-fill"
            r="46"
            pathLength="1"
            strokeDasharray={fraction + ' 1'}
            strokeWidth="7"
            stroke="white"
          />
          <g transform={pin}>
            <circle className="dial-pin-mask" cx="46" r="5" fill="white" />
          </g>
        </mask>
      </defs>
      <circle cy="3" r="46" stroke={`url(#${finish})`} strokeWidth="15" />
      <circle r="46" stroke="#161810" strokeWidth="15" />
      <circle r="46" stroke={`url(#${finish})`} strokeWidth="13" />
      <circle r="46" stroke="#24251d" strokeWidth="10" />
      <g transform="rotate(-90)">
        {/* Só as cores giram. O arco e o marcador continuam na posição indicada pelo valor. */}
        <g mask={`url(#${finish}-arc)`}>
          <circle r="52" fill="currentColor" />
          {value <= 1 && (
            <foreignObject className="dial-spectrum" x="-60" y="-60" width="120" height="120">
              <div style={{ height: '100%', background: `conic-gradient(from 90deg, ${spectrum.join(',')})` }} />
            </foreignObject>
          )}
        </g>
        <circle r="46" pathLength={divisions} strokeDasharray=".09 .91" stroke="#111112" strokeWidth="8" />
        <circle r="34" pathLength={divisions} strokeDasharray=".12 .88" stroke="#a9ad9c" strokeWidth="4" />
        <g transform={pin}>
          <circle className="dial-pin" cx="46" r="3.6" fill="var(--ink)" />
        </g>
      </g>
      <path d="M-9 0H9M0 -9V9" stroke="#8c907f" />
    </svg>
  )
}
