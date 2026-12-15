// Meia largura unitária. A imagem da cédula tem 1400 × 600 pixels.
export const halfHeight = 600 / 1400

// A folha dobra no eixo longo e torce levemente entre as bordas.
export function bend(x: number, y: number) {
  const wave = Math.sin(3.48 * x - 0.42)
  return {
    y: y + 0.063 * wave + 0.055 * x * x,
    z: 0.154 * wave + 0.16 * x * y,
  }
}
