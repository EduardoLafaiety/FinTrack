import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { connectSpectrum, spectrum } from './spectrum'

interface Range {
  period: number
  origin?: number
}

interface Props extends Range {
  // Ponta e alcance do fade no mesmo sistema de coordenadas da curva.
  tips: [number, number, number][]
  children: ReactNode
}

export function RgbGradient({ id, period, origin = 0 }: Range & { id: string }) {
  const gradient = useRef<SVGLinearGradientElement>(null)
  useLayoutEffect(() => {
    const line = gradient.current!
    return connectSpectrum(line.ownerSVGElement!, (phase) => {
      line.setAttribute('gradientTransform', 'translate(' + (phase * period).toFixed(2) + ' 0)')
    })
  }, [period])
  return (
    <linearGradient
      id={id}
      ref={gradient}
      gradientUnits="userSpaceOnUse"
      x1={origin}
      x2={origin + period}
      spreadMethod="repeat"
    >
      {spectrum.map((color, i) => (
        <stop key={i} offset={i / (spectrum.length - 1)} stopColor={color} />
      ))}
    </linearGradient>
  )
}

export function RgbStroke({ period, origin, tips, children }: Props) {
  const id = useId()
  return (
    <>
      <defs>
        <RgbGradient id={id} period={period} origin={origin} />
        <radialGradient id={id + '-fade'}>
          <stop offset="0" stopOpacity="1" />
          <stop offset=".5" stopOpacity=".36" />
          <stop offset="1" stopOpacity="0" />
        </radialGradient>
        <mask id={id + '-tips'} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%" stroke="none">
          <rect width="100%" height="100%" fill="white" />
          {tips.map(([x, y, radius], i) => (
            <circle key={i} cx={x} cy={y} r={radius} fill={`url(#${id}-fade)`} />
          ))}
        </mask>
      </defs>
      <g className="rgb-stroke" stroke={`url(#${id})`} mask={`url(#${id}-tips)`}>
        {children}
      </g>
    </>
  )
}
