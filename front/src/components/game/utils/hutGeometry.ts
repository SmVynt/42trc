import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry, Vector2,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three'

type Point = [number, number, number]
const tau = Math.PI * 2

// Bake facet shading into one static mesh for the game's unlit scene.
export function hutGeometry() {
  const vertices: number[] = []
  const colors: number[] = []
  const sun = new Vector3(-0.45, 0.8, 0.4).normalize()
  function add(shape: BufferGeometry, tint: string, [x, y, z]: Point, yaw = 0) {
    const geometry = shape.index ? shape.toNonIndexed() : shape
    geometry.rotateY(yaw).translate(x, y, z)
    geometry.computeVertexNormals()
    const { position, normal } = geometry.attributes
    const base = new Color(tint)
    const n = new Vector3()
    for (let i = 0; i < position.count; i++) {
      const light = 0.64 + 0.36 * n.fromBufferAttribute(normal, i).dot(sun)
      vertices.push(position.getX(i), position.getY(i), position.getZ(i))
      colors.push(base.r * light, base.g * light, base.b * light)
    }
  }
  function pole(p: Point, radius: number, height: number, color: string, top = radius, sides = 10) {
    add(new CylinderGeometry(top, radius, height, sides), color, p)
  }
  function plank(p: Point, size: Point, color: string, yaw = 0) {
    add(new BoxGeometry(...size), color, p, yaw)
  }
  function oval(p: Point, size: Point, color: string) {
    add(new SphereGeometry(1, 12, 8).scale(...size), color, p)
  }
  const wood = '#88442b'
  const straw = '#ffcb65'
  const cream = '#fff6ce'
  const sea = '#27bba3'
  const red = '#ff633d'

  // Round counter with split bamboo facing, bound posts and a shaded back wall.
  function rim(y: number, inner: number, outer: number, height: number, color: string) {
    const profile = [
      new Vector2(inner, 0), new Vector2(outer, 0), new Vector2(outer, height),
      new Vector2(inner, height), new Vector2(inner, 0),
    ]
    add(new LatheGeometry(profile, 56), color, [0, y, 0])
  }
  // Raised floor under the seller, with an open well inside the counter.
  pole([0, 0.23, 0], 1.62, 0.8, '#854829', 1.62, 56)
  for (let i = -5; i <= 5; i++) {
    const z = i * 0.27
    const width = 2 * Math.sqrt(1.63 ** 2 - z ** 2)
    plank([0, 0.63, z], [width, 0.025, 0.258], i % 2 ? '#ad6035' : '#bd7045')
  }
  for (let i = 0; i < 56; i++) {
    const angle = tau * i / 56
    const x = Math.sin(angle) * 1.66
    const z = Math.cos(angle) * 1.66
    const high = z < -0.55
    const height = high ? 3.85 : 1.35
    pole([x, height / 2 - 0.22, z], 0.101, height, high ? '#a9592e' : ['#f2ae45', straw, '#e78f33'][i % 3])
    pole([x, 0.37 + (i % 4) * 0.1, z], 0.108, 0.045, '#bc732c')
  }
  for (const y of [0.055, 0.955, 3.415]) rim(y, 1.54, 1.78, 0.13, wood)
  rim(1.07, 1.27, 1.91, 0.16, '#bf6435')
  rim(1.23, 1.25, 1.92, 0.05, '#ffbe6e')
  for (const x of [-1.46, 1.46]) {
    pole([x, 2.4, 0.78], 0.115, 2.35, straw)
    for (const y of [1.37, 2.15, 3.24, 3.32, 3.4]) pole([x, y, 0.78], 0.132, 0.066, wood)
  }

  // Offset layers of folded, pointed palm leaves.
  pole([0, 3.91, 0], 2.23, 0.96, '#bb6c29', 0.03, 36)
  const shades = ['#e99729', '#ffbe43', '#ffcf60', '#f7ac39', '#ffdf7b']
  for (let layer = 0; layer < 4; layer++) {
    const count = 36 - layer * 7
    const radius = 2.42 - layer * 0.56
    const y = 3.2 + layer * 0.3
    const width = 4.6 * radius / count
    for (let i = 0; i < count; i++) {
      const tip = [0, -0.09 + Math.sin(i * 42) * 0.09, radius]
      const spine = [0, 0.32, radius - 0.26]
      const root = [0, 0.68, Math.max(0, radius - 1.1)]
      const points: number[] = []
      for (const side of [-1, 1]) {
        const edge = [side * width, 0.24, radius - 0.17]
        const base = [side * width * 0.78, 0.46, Math.max(0, radius - 0.85)]
        for (const triangle of [[tip, spine, edge], [edge, spine, base], [base, spine, root]]) {
          points.push(...(side === 1 ? triangle.reverse() : triangle).flat())
        }
      }
      const leaf = new BufferGeometry()
      leaf.setAttribute('position', new Float32BufferAttribute(points, 3))
      add(leaf, shades[(i * 3 + layer) % shades.length], [0, y, 0], (i + layer * 0.45) * tau / count)
    }
  }
  pole([0, 4.64, 0], 0.22, 0.32, wood, 0.105)
  pole([0, 4.68, 0], 0.18, 0.09, straw)

  // Painted fish medallion and a striped float on the counter.
  plank([0, 0.65, 1.8], [1.34, 0.57, 0.1], sea)
  oval([0.08, 0.65, 1.87], [0.35, 0.17, 0.04], cream)
  add(new CylinderGeometry(0, 0.2, 0.32, 3).rotateZ(-Math.PI / 2), cream, [-0.32, 0.65, 1.87])
  oval([0.26, 0.69, 1.91], [0.04, 0.04, 0.02], wood)
  oval([-1.12, 1.45, 1.18], [0.17, 0.21, 0.17], red)
  pole([-1.12, 1.45, 1.18], 0.174, 0.1, cream)
  pole([-1.12, 1.71, 1.18], 0.035, 0.18, straw)

  // Plank stand with cork handles, reels, guides and line.
  for (let i = -2; i <= 2; i++) {
    plank([2.92 + i * 0.35, 0.32, 0.34], [0.34, 1.18, 0.78], i % 2 ? '#c97942' : '#dc9052')
  }
  for (const y of [0.12, 0.89]) plank([2.92, y, 0.34], [1.86, 0.14, 0.93], wood)
  for (const i of [-1, 0, 1]) {
    const x = 2.92 + i * 0.55
    const paint = [straw, sea, red][i + 1]
    pole([x, 1.23, 0.35], 0.066, 0.61, '#f0b076')
    pole([x, 2.32, 0.35], 0.043, 1.87, paint, 0.019)
    oval([x, 1.42, 0.44], [0.14, 0.14, 0.08], '#253746')
    oval([x, 1.42, 0.51], [0.09, 0.09, 0.04], paint)
    pole([x + 0.065, 2.36, 0.35], 0.007, 1.78, cream)
    for (const y of [1.61, 2.25, 2.83, 3.22]) {
      add(new TorusGeometry(0.038, 0.014, 5, 8), '#253746', [x + 0.045, y, 0.35])
    }
  }

  // Small hand-painted RODS sign.
  plank([2.92, 0.51, 0.76], [1.58, 0.48, 0.06], sea)
  const letters = [
    ['110', '101', '110', '101', '101'],
    ['111', '101', '101', '101', '111'],
    ['110', '101', '101', '101', '110'],
    ['111', '100', '111', '001', '111'],
  ]
  letters.forEach((letter, index) => letter.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') plank([2.92 + (index - 1.5) * 0.34 + (x - 1) * 0.073, 0.51 + (2 - y) * 0.07, 0.8], [0.074, 0.071, 0.02], cream)
    }
  }))


  // Outfit fitted to the hero's idle pose.
  const skin = '#f4ad76'
  const beard = '#623627'
  for (const side of [-1, 1]) {
    oval([side * 0.205, 2.19, 1.066], [0.042, 0.072, 0.032], '#301e23')
    oval([side * 0.205, 2.213, 1.096], [0.013, 0.019, 0.008], cream)
    add(new BoxGeometry(0.15, 0.39, 0.12).rotateZ(-side * 0.48), sea, [side * 0.14, 1.65, 1.095])
  }
  for (const y of [1.36, 1.48]) oval([0, y, 1.112], [0.034, 0.034, 0.025], wood)
  for (let i = -3; i <= 3; i++) {
    const t = Math.abs(i) / 3
    oval([i * 0.115, 1.86 + t * 0.13, 1.08 - t * t * 0.17], [0.14, 0.215 - t * 0.04, 0.13], beard)
  }
  for (const side of [-1, 1]) oval([side * 0.108, 1.95, 1.19], [0.145, 0.07, 0.06], '#89452b')
  oval([0, 2.01, 1.2], [0.075, 0.055, 0.047], skin)
  pole([0, 2.48, 0.64], 0.81, 0.065, straw, 0.74, 32)
  pole([0, 2.7, 0.64], 0.52, 0.4, '#efad52', 0.4, 24)
  pole([0, 2.57, 0.64], 0.53, 0.125, '#81442e', 0.49, 24)
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  result.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return result
}
