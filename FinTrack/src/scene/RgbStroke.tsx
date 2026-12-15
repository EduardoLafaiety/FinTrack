import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { connectSpectrum, spectrum } from './spectrum'

interface Props {
  period: number
  origin?: number
  // Ponta e alcance do fade no mesmo sistema de coordenadas da curva.
  tips: [number, number, number][]
  children: ReactNode
}

export function RgbStroke({ period, origin = 0, tips, children }: Props) {
  const id = useId()
  const gradient = useRef<SVGLinearGradientElement>(null)
  useLayoutEffect(() => connectSpectrum(gradient.current!, period), [period])
  return (
    <>
      <defs>
        <linearGradient
          id={id}
          ref={gradient}
          gradientUnits="userSpaceOnUse"
          x1={origin}
          x2={origin + period}
          spreadMethod="repeat"
        >
          {spectrum.map((color, i) => (
            <stop
              key={i}
              offset={i / (spectrum.length - 1)}
              stopColor={color}
              stopOpacity={0.81 + 0.19 * Math.cos(2 * Math.PI * i / (spectrum.length - 1))}
            />
          ))}
        </linearGradient>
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
