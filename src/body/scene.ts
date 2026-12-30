import * as THREE from 'three'
import type { Dressed, Garment, Part } from './parts'

const SKIN = 0xece9e4
const VIEW = 17 // degrees; a long lens, like a shop photo

/** Draws the dressed figures. It only draws when asked, so a still picture costs no battery. */
export class Stage {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(VIEW, 1, 0.5, 30)
  private people = new THREE.Group()
  private reach = { height: 1.9, width: 0.8 }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    // A phone's memory is small and its screen is fine enough at twice the size.
    const phone = matchMedia('(pointer: coarse)').matches
    this.renderer.setPixelRatio(Math.min(phone ? 2 : 3, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.VSMShadowMap
    // Together these show cloth that faces the viewer in its own color, measured on white and blue clothes. More from the
    // key light burns out white cloth, and a tinted light from below takes the blue out of jeans.
    const key = new THREE.DirectionalLight(0xffffff, 1.2)
    key.position.set(-1.7, 2.7, 3.4)
    key.target.position.set(0, 0.95, 0)
    key.castShadow = true
    key.shadow.mapSize.setScalar(phone ? 1024 : 2048)
    Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.25, bottom: -1.25, near: 1, far: 9 })
    key.shadow.radius = 7
    key.shadow.blurSamples = 16
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.01
    const side = new THREE.DirectionalLight(0xffffff, 0.55), rim = new THREE.DirectionalLight(0xffffff, 0.6)
    side.position.set(3.2, 1.8, 2)
    rim.position.set(-1.5, 2.2, -3)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xe0e0e0, 2.3), key, key.target, side, rim, this.people)
  }

  show(figures: Dressed[]) {
    const ready = figures.map((f) => f.garments.map(clothMaterials))
    this.clear()
    figures.forEach((figure, i) => {
      const person = new THREE.Group()
      const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.62, vertexColors: true })
      const leather = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, vertexColors: true })
      for (const part of figure.mannequin.parts) person.add(solid(part, skin))
      for (const shoe of figure.mannequin.shoes) person.add(solid(shoe, leather, shoe.color))
      figure.garments.forEach((g, n) => person.add(solid(g, ready[i][n])))
      person.add(...ground(figure.mannequin.shoes))
      person.position.set(figure.place.x, 0, figure.place.z)
      person.rotation.y = figure.place.turn
      this.people.add(person)
    })
    const box = new THREE.Box3()
    this.people.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow) box.expandByObject(o) }) // the soft floor shadows do not count
    this.reach = { height: box.max.y, width: 2 * Math.max(-box.min.x, box.max.x, -box.min.z * 0.8, box.max.z * 0.8) }
  }

  /** Fits everyone in the picture with a little air around them. */
  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.zoom = 1
    const tall = this.reach.height * 1.09, wide = (this.reach.width * 1.1) / this.camera.aspect
    const away = Math.max(tall, wide) / 2 / Math.tan((VIEW * Math.PI) / 360)
    this.camera.position.set(0, this.reach.height * 0.56, away)
    this.camera.lookAt(0, this.reach.height * 0.485, 0)
    this.camera.updateProjectionMatrix()
  }

  draw(turn: number) {
    this.people.rotation.y = turn
    this.renderer.render(this.scene, this.camera)
  }

  /** For looking closely while developing. */
  zoom(times: number, y: number, x = 0) {
    this.camera.zoom = times
    this.camera.lookAt(x, y, 0)
    this.camera.updateProjectionMatrix()
  }

  private clear() {
    this.people.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.geometry.dispose()
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose() }
    })
    this.people.clear()
  }

  dispose() {
    this.clear()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() }
      if (o instanceof THREE.DirectionalLight) o.dispose()
    })
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/** The soft dark patch shoes leave on a shop floor in even light. */
function ground(shoes: Part[]) {
  const N = 64, data = new Uint8Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { const x = ((i % N) + 0.5) / N * 2 - 1, y = (Math.floor(i / N) + 0.5) / N * 2 - 1, f = Math.max(0, 1 - Math.hypot(x, y)); data[i * 4 + 3] = 255 * f * f * (3 - 2 * f) }
  const map = new THREE.DataTexture(data, N, N)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const patch = (x: number, z: number, wide: number, long: number, opacity: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, long), new THREE.MeshBasicMaterial({ map, color: 0x23242a, transparent: true, opacity, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    m.position.set(x, 0.001, z)
    return m
  }
  const spots = shoes.map((s) => { const b = new THREE.Box3().setFromArray(s.position), c = b.getCenter(new THREE.Vector3()); return { x: c.x, z: c.z } })
  return [...spots.map((s) => patch(s.x, s.z, 0.3, 0.5, 0.42)), patch((spots[0].x + spots[1].x) / 2, (spots[0].z + spots[1].z) / 2, 1.0, 0.95, 0.16)]
}

function solid(part: Part, material: THREE.Material | THREE.Material[], color?: Float32Array) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(part.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3))
  const tint = new Float32Array(part.shade.length * 3)
  for (let i = 0; i < tint.length; i++) tint[i] = part.shade[(i / 3) | 0] * (color ? color[i] : 1)
  g.setAttribute('color', new THREE.BufferAttribute(tint, 3))
  if (part.uv) g.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2))
  g.setIndex(new THREE.BufferAttribute(part.index, 1))
  if (Array.isArray(material)) {
    const split = (part as Garment).split
    // Every panel is drawn twice, its outside and its inside, because the two need other rules.
    for (const inside of [0, 2]) {
      g.addGroup(0, split, inside)
      g.addGroup(split, part.index.length - split, inside + 1)
    }
  }
  const mesh = new THREE.Mesh(g, material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function clothMaterials(g: Garment) {
  const maps = g.sheets.map(({ data, width, height }) => {
    const map = new THREE.DataTexture(data, width, height)
    map.generateMipmaps = true
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    map.needsUpdate = true
    return map
  })
  // Without any shine: even a faint one turns black cloth gray.
  const outside = maps.map((map) => new THREE.MeshLambertMaterial({ map, side: THREE.FrontSide, vertexColors: true }))
  // In a tight crease the inside can lie a hair in front of the outside. Set back a few millimetres, it no longer shows there.
  const inside = maps.map((map) => new THREE.MeshLambertMaterial({ map, side: THREE.BackSide, vertexColors: true, polygonOffset: true, polygonOffsetUnits: 1500 }))
  return [...outside, ...inside]
}
