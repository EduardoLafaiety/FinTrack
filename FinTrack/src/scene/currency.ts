import realUrl from './assets/real.jpg'
import billUrl from './assets/usd-100.jpg'
import { surface } from './engraving'

async function photo(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    return image
  } catch {
    // Um arquivo indisponível não deve impedir a exibição das outras peças.
    return undefined
  }
}

export async function loadCurrency() {
  const [real, bill] = await Promise.all([photo(realUrl), photo(billUrl)])
  // A foto da moeda de 2013 traz as duas faces lado a lado. Exclua a margem branca.
  function side(image: HTMLImageElement, left: number) {
    const face = surface(625, 625)
    face.drawImage(image, left + 6, 6, 625, 625, 0, 0, 625, 625)
    return face.canvas
  }
  return {
    coin: real && { front: side(real, 0), back: side(real, 637) },
    bill,
  }
}

export type Currency = Awaited<ReturnType<typeof loadCurrency>>
