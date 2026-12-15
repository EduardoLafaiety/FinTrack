import { useContext, type ComponentProps } from 'react'
import { Eye, EyeOff, Play } from 'lucide-react'
import { ResumeMotion } from './motion'
import { RgbStroke } from './scene/RgbStroke'
import { money } from './ui'

export function Contours() {
  return (
    <svg className="contours" viewBox="0 0 940 550" fill="none" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 55 }, (_, i) => (
        <path
          key={i}
          stroke="currentColor"
          strokeWidth=".68"
          d={`M-125 ${355 + i * 6} C 40 ${380 + i * 3} ${85 + i * 3} ${40 + i * 6} 257 ${135 + i * 5} S ${467 + i * 1.7} ${-109 + i * 10} ${600 + i * 2.3} ${18 + i * 7} S 850 ${-110 + i * 8} 1100 ${-24 + i * 11}`}
        />
      ))}
    </svg>
  )
}

export function Saldo({ amount, hidden, toggle }: { amount: number; hidden: boolean; toggle: () => void }) {
  const value = hidden ? 'R$ ••••••' : money(amount)
  return (
    <div className="saldo">
      <div className="eyebrow">
        Saldo consolidado
        <button aria-label={hidden ? 'Mostrar saldo' : 'Ocultar saldo'} className="icon-btn" onClick={toggle}>
          {hidden ? <EyeOff /> : <Eye />}
        </button>
      </div>
      <strong
        data-testid="balance"
        className={value.length > 15 ? 'very-long' : value.length > 11 ? 'long' : ''}
      >
        {value}
      </strong>
    </div>
  )
}
export function StudioButton({ children, ...props }: ComponentProps<'button'>) {
  const resume = useContext(ResumeMotion)
  return (
    <button
      type="button"
      {...props}
      aria-label={resume ? 'Ativar 3D' : props['aria-label']}
      aria-description={resume ? 'Retoma as animações do FinTrack neste navegador.' : undefined}
      onClick={resume}
    >
      {children}
      {resume && (
        <span className="studio-start">
          <Play size={15} fill="currentColor" aria-hidden="true" /> Ativar 3D
        </span>
      )}
    </button>
  )
}

export function BandArt({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <div className="band-object" data-studio="">
        <Contours />
        <StudioButton className="animate-bill" aria-label="Girar a moeda, movimentar a nota e iluminar o cartão" />
      </div>
      <svg
        className="ink-stroke band-stroke"
        viewBox="0 0 1200 340"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <RgbStroke
          period={760}
          tips={
            compact
              ? [[130, 266, 34], [1080, 270, 36], [1147, 181, 54], [994, 221, 34]]
              : [[210, 211, 32], [917, 306, 40], [1048, 235, 48], [919, 270, 36]]
          }
        >
          <path
            d={
              compact
                ? 'M130 266 Q22 300 24 274 C 26 229 250 182 486 264 S 950 332 1080 270 M1147 181 C1230 186 1195 269 1063 279 S956 230 994 221'
                : 'M210 211 Q60 233 61 216 C63 195 337 155 484 218 S646 342 917 306 M1048 235 C1146 229 1085 283 982 300 S870 288 919 270'
            }
          />
        </RgbStroke>
      </svg>
    </>
  )
}
