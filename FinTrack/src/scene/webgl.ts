import {
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { cardW, cardH, cardDepth, radius, rgbCycles, rgbTexture } from './engraving'
import type { Finish } from './finish'
import type { Rig } from './layout'
import { bend, halfHeight } from './paper'

const vertexShader = `
varying vec2 surface;
varying vec3 facing;
void main() {
  surface = uv;
  facing = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`

const surfaceShader = `
varying vec2 surface;
uniform sampler2D printMap;
uniform float shift;
uniform float sweep;
#ifdef CARD
uniform sampler2D silver;
uniform sampler2D brush;
uniform sampler2D rgbStrip;
uniform float phase;
uniform float reveal;
#endif
float glint(float d,float spread) { return exp(-d*d/spread); }
void main() {
  vec4 printInk=texture2D(printMap,surface);
  vec3 base=printInk.rgb;
  float x=surface.x, y=surface.y;
  #ifdef CARD
    // O percurso diagonal da luz continua no chanfro.
    vec3 rgb=texture2D(rgbStrip,vec2((.79*x+.21*y)*${rgbCycles}-phase,.5)).rgb;
    float etching=1.-printInk.a;
    base+=rgb*etching;
    float mask=texture2D(brush,surface).a;
    // A borda refrata a gravura em vez de colar uma luz circular sobre o cartão.
    vec2 stepUV=vec2(.0052,.0089);
    vec2 grad=vec2(texture2D(brush,surface+vec2(stepUV.x,0.)).a-
                   texture2D(brush,surface-vec2(stepUV.x,0.)).a,
                   texture2D(brush,surface+vec2(0.,stepUV.y)).a-
                   texture2D(brush,surface-vec2(0.,stepUV.y)).a);
    float wave=sin(y*38.+x*8.)*.042 + cos(x*39.-y*14.)*.042;
    float field=mask*(1.+wave);
    float edge=(1.-reveal)*glint(field-.32,.003);
    vec2 refracted=surface+grad*vec2(.12,.17)*(1.-reveal);
    vec3 platinum=texture2D(silver,refracted).rgb;
    base=mix(base,platinum,mix(smoothstep(.18,.48,field),1.,reveal));
    base+=rgb*(edge*.74+.21*(1.-reveal)*glint(field-.29,.032));
    float s=x-y*.115-shift;
    float sheen=.235*glint(s-.648,.005) + .1*glint(s-.64,.00028) + .23*glint(s+.02,.0028);
    sheen+=.14*glint(s-.925,.0014)+.055*glint(s-.26,.00056);
    vec3 light=vec3(1.,.94,.98)*sheen;
    base+=light*(1.-base)*(.97-.7*etching*(1.-reveal));
  #else
    float s=x-.26*y-shift*1.4;
    base=base*(1.+.11*sin(6.*(x+y)))+vec3(.055,.053,.04);
    base+=vec3(1.,.95,.86)*(.135*glint(s-.26,.006)+.11*glint(s-.91,.009));
  #endif
  float line=x-.24*y-sweep;
  float sparkle=.64*glint(line,.0007)+.23*glint(line+.04,.009);
  base+=vec3(1.,.98,.82)*sparkle*(1.-base*.66);
  gl_FragColor=vec4(base,1.);
}`

const paperShader = `
varying vec2 surface;
varying vec3 facing;
uniform sampler2D printMap;
void main() {
  vec3 n=normalize(facing);
  vec3 light=normalize(vec3(-.78,.66,1.));
  float diffuse=max(dot(n,light),0.);
  vec3 ink=texture2D(printMap,surface).rgb;
  float edge=min(min(surface.x,1.-surface.x),min(surface.y,1.-surface.y)*.42857);
  vec3 paper=ink*(.71+.44*diffuse)+vec3(.048,.044,.03)*diffuse;
  gl_FragColor=vec4(mix(paper*0.6,paper,smoothstep(0.,.003,edge)),1.);
}`

function banknote() {
  const sheet = new PlaneGeometry(2, 2 * halfHeight, 64, 8)
  const vertices = sheet.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i)
    const { y, z } = bend(x, vertices.getY(i))
    vertices.setXYZ(i, x, y, z)
  }
  sheet.computeVertexNormals()
  return sheet
}

// Luzes alongadas acompanham o chanfro e as ranhuras nas bordas.
const rimShader = `
varying vec2 surface;
varying vec3 facing;
uniform float shift;
#ifdef CARD
uniform sampler2D rgbStrip;
uniform float phase;
#endif
float spot(float x,float k){return exp(-k*x*x);}
void main(){
  vec3 n=normalize(facing);
  float t=surface.x + shift*.13;
  float p=surface.y;
  float intensity=.27+.14*sin(47.*t)+.03*sin(64.*t);
  intensity+=.82*spot(fract(t*6.1)-.5,45.)+.21*spot(n.z-.55,112.);
  intensity+=.42*spot(p-.12,300.)+.39*spot(p-.96,60.);
  vec3 metal=vec3(1.,.935,.83);
  #ifdef CARD
    intensity+=.22*cos(p*18.)+.7*spot(p-.035,440.);
    intensity+=.83*spot(t-.51,2100.)+.8*spot(t-.93,1300.);
    vec3 rgb=texture2D(rgbStrip,vec2(surface.x*${rgbCycles}-phase,.5)).rgb;
    float channel=smoothstep(.47,.59,p)*(1.-smoothstep(.82,.93,p));
    metal=mix(metal,rgb,channel);
    intensity=mix(intensity,.91+.21*intensity,channel);
  #else
    intensity+=.27*n.z+.16*sin(t*220.);
    metal=vec3(1.,.743,.415);
    intensity*=mix(1.,.43+.6*smoothstep(-.12,.62,cos(surface.x*1005.31)),smoothstep(.12,.24,p)*(1.-smoothstep(.86,.94,p)));
  #endif
  gl_FragColor=vec4(metal*max(.12,intensity),1.);
}`

function cardOutline() {
  const points: Vector2[] = []
  for (let side = 0; side < 4; side++) {
    const x = (side === 0 || side === 3 ? 1 : -1) * (cardW / 2 - radius)
    const y = (side < 2 ? 1 : -1) * (cardH / 2 - radius)
    for (let i = 0; i <= 20; i++) {
      const a = ((side + i / 20) * Math.PI) / 2
      points.push(new Vector2(x + radius * Math.cos(a), y + radius * Math.sin(a)))
    }
  }
  return points
}

function cardFront(outline: Vector2[]) {
  const pos = [0, 0, 0],
    uv = [0.5, 0.5],
    indices: number[] = []
  outline.forEach(({ x, y }, i) => {
    pos.push(x, y, 0)
    uv.push(x / cardW + 0.5, y / cardH + 0.5)
    indices.push(0, i + 1, ((i + 1) % outline.length) + 1)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Cada anel do perfil é ligado ao seguinte por uma faixa de triângulos.
function edge(card: Vector2[] | null) {
  const rings = card
    ? [
        [0, 0],
        [1.7, -0.65],
        [3, -2.2],
        [3.35, -4],
        [3.35, -10],
        [2.6, -12],
        [0, -cardDepth],
      ]
    : [
        [0.965, 0],
        [0.973, 0.012],
        [0.985, 0.013],
        [1, 0],
        [1, -0.015],
        [1, -0.123],
        [0.996, -0.136],
        [0.97, -0.151],
      ]
  const steps = card ? card.length : 640
  const vertices: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const a = f * Math.PI * 2
    const point = card?.[i % steps]
    for (let j = 0; j < rings.length; j++) {
      const [r, z] = rings[j]
      if (point) {
        const u = Math.max(0, Math.abs(point.x) - cardW / 2 + radius) / radius
        const v = Math.max(0, Math.abs(point.y) - cardH / 2 + radius) / radius
        vertices.push(point.x + Math.sign(point.x) * u * r, point.y + Math.sign(point.y) * v * r, z)
      } else {
        const rad = r - (i % 4 === 2 && (j === 4 || j === 5) ? 0.014 : 0)
        vertices.push(Math.cos(a) * rad, Math.sin(a) * rad, z)
      }
      const along = point ? (point.x / cardW + 0.5) * 0.79 + (point.y / cardH + 0.5) * 0.21 : f
      uvs.push(along, j / (rings.length - 1))
      if (i < steps && j < rings.length - 1) {
        const ix = i * rings.length + j
        indices.push(ix, ix + 1, ix + rings.length, ix + rings.length, ix + 1, ix + rings.length + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function buildWebGL(
  host: HTMLElement,
  rig: Rig,
  art: Finish,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  const scene = new Scene()
  const resources: Array<{ dispose: () => void }> = []
  const raycaster = new Raycaster()
  const shift = { value: 0 }
  const sweep = { value: -1 }
  const reveal = { value: 0 }
  const phase = { value: 0 }

  function texture(image: HTMLCanvasElement | HTMLImageElement) {
    const map = new Texture(image)
    map.needsUpdate = true
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    resources.push(map)
    return map
  }
  const mask = texture(art.mask.canvas)
  mask.minFilter = LinearFilter
  mask.generateMipmaps = false
  let maskVersion = -1
  const silver = texture(art.platinum)
  const rgbStrip = { value: texture(rgbTexture()) }
  rgbStrip.value.wrapS = RepeatWrapping
  const shape = cardOutline()

  function mount(group: Object3D, print: HTMLCanvasElement, reverse?: HTMLCanvasElement) {
    const card = group === rig.card
    const printMap = texture(print)
    printMap.premultiplyAlpha = card
    const defines = card ? { CARD: 1 } : {}
    const surface = new ShaderMaterial({
      vertexShader,
      fragmentShader: surfaceShader,
      defines,
      uniforms: {
        shift,
        sweep,
        reveal,
        phase,
        rgbStrip,
        printMap: { value: printMap },
        silver: { value: silver },
        brush: { value: mask },
      },
    })
    const rim = new ShaderMaterial({
      vertexShader,
      fragmentShader: rimShader,
      defines,
      uniforms: { shift, phase, rgbStrip },
      side: DoubleSide,
    })
    const front = card ? cardFront(shape) : new CircleGeometry(0.967, 160)
    const sides = edge(card ? shape : null)
    const face = new Mesh(front, surface)
    const backMaterial = reverse ? new ShaderMaterial({
      vertexShader,
      fragmentShader: surfaceShader,
      uniforms: { shift, sweep, printMap: { value: texture(reverse) } },
    }) : surface
    if (reverse) resources.push(backMaterial)
    const back = new Mesh(front, backMaterial)
    back.position.z = card ? -cardDepth : -0.151
    back.rotation.y = Math.PI
    resources.push(surface, rim, front, sides)
    group.add(face, new Mesh(sides, rim), back)
    scene.add(group)
    return face
  }
  const card = mount(rig.card, art.graphite)
  const { coin, bill } = art.currency
  if (coin) mount(rig.real, coin.front, coin.back)
  if (bill) {
    const paper = new ShaderMaterial({
      vertexShader,
      fragmentShader: paperShader,
      uniforms: { printMap: { value: texture(bill) } },
    })
    const sheet = banknote()
    rig.bill.add(new Mesh(sheet, paper))
    resources.push(sheet, paper)
    scene.add(rig.bill)
  }
  host.replaceChildren(canvas)
  host.dataset.renderer = 'webgl'
  canvas.style.cssText = 'width:100%;height:100%;display:block'
  const coarse = matchMedia('(pointer:coarse)')
  const lastCard = new Matrix4()
  const lastBill = new Matrix4()
  const lastReal = new Matrix4()
  let w = 0,
    h = 0
  return {
    hit(x: number, y: number) {
      raycaster.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), rig.camera)
      const intersect = raycaster.intersectObjects([card, rig.bill, rig.real], true)[0]
      return intersect?.object === card ? intersect.uv : undefined
    },
    render(amount: number, width: number, height: number, moving: boolean) {
      const dpr = Math.min(window.devicePixelRatio, coarse.matches ? 1.4 : 1.8, 1900 / width)
      const targetW = Math.round(width * dpr),
        targetH = Math.round(height * dpr)
      // Durante a viagem da câmera o CSS interpola o tamanho visual. Recriar os
      // buffers com antialias em cada quadro interromperia a animação em GPUs modestas.
      if ((!moving || w === 0) && (w !== targetW || h !== targetH)) {
        w = targetW
        h = targetH
        renderer.setSize(w, h, false)
      } else if (
        maskVersion === art.version &&
        phase.value === art.phase &&
        sweep.value === rig.sweep &&
        reveal.value === amount &&
        lastCard.equals(rig.card.matrixWorld) &&
        lastBill.equals(rig.bill.matrixWorld) &&
        lastReal.equals(rig.real.matrixWorld)
      ) {
        // A página pode ter apenas deslocado a âncora. O quadro pronto continua válido.
        return
      }
      lastCard.copy(rig.card.matrixWorld)
      lastBill.copy(rig.bill.matrixWorld)
      lastReal.copy(rig.real.matrixWorld)
      shift.value = rig.shine
      phase.value = art.phase
      sweep.value = rig.sweep
      reveal.value = amount
      if (maskVersion !== art.version) {
        mask.needsUpdate = true
        maskVersion = art.version
      }
      renderer.render(scene, rig.camera)
    },
    dispose() {
      for (const item of resources) item.dispose()
      renderer.dispose()
      for (const obj of [rig.card, rig.bill, rig.real]) obj.clear()
      canvas.remove()
    },
  }
}
