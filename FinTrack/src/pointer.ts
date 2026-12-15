// A perspectiva é contínua entre a arte e o restante da janela.
export function viewportPointer({ clientX, clientY }: PointerEvent) {
  return {
    x: Math.max(-1, Math.min(1, (clientX / window.innerWidth) * 2 - 1)),
    y: Math.max(-1, Math.min(1, (clientY / window.innerHeight) * 2 - 1)),
  }
}
