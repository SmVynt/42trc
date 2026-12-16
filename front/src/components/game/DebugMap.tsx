import { useEffect, useState, useMemo } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import ground from '../../assets/models/envir/ground_01.glb?url'
import treeSpawns from './spawns/trees.json'
import type { PlayerPosition } from './Player'
import { SLOT_MACHINE_POSITION } from './SlotMachine3D'
import { SHOP_POSITION } from './utils/fishingShop'
import { PICNIC_TABLE_POSITION } from './utils/picnicTable'

// World area shown on the map (ground model is ~200 x 200)
const MIN_X = -100
const MAX_X = 100
const MIN_Z = -100
const MAX_Z = 100

// Drawing layout (square, so the world isn't stretched)
const MAP_LEFT = 54
const MAP_TOP = 30
const MAP_WIDTH = 425
const MAP_HEIGHT = 425
const VIEW_WIDTH = 520
const VIEW_HEIGHT = 495

const GRID_STEP = 20     // world units between grid lines
const WATER_LEVEL = 0.25 // same height as <Water> in Environment.tsx

const MIN_ZOOM = 1
const MAX_ZOOM = 8

const LAND_COLOR = '#0f172a'
const WATER_COLOR = '#7dd3fc'
const TREE_COLOR = '#22c55e'
const SHOP_COLOR = '#fb7185'
const SLOT_COLOR = '#f59e0b'
const PLAYER_COLOR = '#38bdf8'
const PICNIC_TABLE_COLOR = '#7a1bb9'

const toMapX = (x: number) => MAP_LEFT + ((x - MIN_X) / (MAX_X - MIN_X)) * MAP_WIDTH
const toMapY = (z: number) => MAP_TOP + ((z - MIN_Z) / (MAX_Z - MIN_Z)) * MAP_HEIGHT

const buttonStyle = { border: 0, borderRadius: 6, padding: '6px 10px', background: '#334155', color: 'white', cursor: 'pointer' }
// Land triangles of the ground mesh seen from above: [x1, z1, x2, z2, x3, z3]; everything else is water
let landTriangles: number[][] | null = null

const loadLandTriangles = async (): Promise<number[][]> => {
  if (landTriangles) return landTriangles
  const gltf = await new GLTFLoader().loadAsync(ground)
  gltf.scene.updateMatrixWorld(true)

  const tris: number[][] = []
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()

  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry.attributes.position
    const index = mesh.geometry.index
    const count = index ? index.count : pos.count

    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
      b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld)
      c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld)

      // Keep only the part of the triangle above the water line (cut edges where they cross it)
      const corners = [a, b, c]
      const poly: number[] = []
      for (let k = 0; k < 3; k++) {
        const p = corners[k]
        const q = corners[(k + 1) % 3]
        const pAbove = p.y >= WATER_LEVEL
        if (pAbove) poly.push(p.x, p.z)
        if (pAbove !== q.y >= WATER_LEVEL) {
          const t = (WATER_LEVEL - p.y) / (q.y - p.y)
          poly.push(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)
        }
      }
      if (poly.length >= 6) tris.push(poly)    }
  })

  landTriangles = tris
  return tris
}

const DebugMap = ({ position, onClose }: { position: PlayerPosition; onClose: () => void }) => {
  const [land, setLand] = useState<number[][]>(landTriangles ?? [])
  const [zoom, setZoom] = useState(MIN_ZOOM)

  useEffect(() => {
   if (landTriangles) return
    loadLandTriangles().then(setLand).catch((e) => console.error('land triangles failed:', e))
  }, [])
  // All land triangles as one SVG path; rebuilt only when the data changes, not on every move
  const landPath = useMemo(
    () =>
      land
        .map((poly) => {
          let d = `M${toMapX(poly[0])} ${toMapY(poly[1])}`
          for (let i = 2; i < poly.length; i += 2) d += `L${toMapX(poly[i])} ${toMapY(poly[i + 1])}`
          return d + 'Z'
        })
        .join(''),
    [land],
  )

  // Visible part of the map: smaller at higher zoom, centered on the player, kept inside the map
  const viewW = VIEW_WIDTH / zoom
  const viewH = VIEW_HEIGHT / zoom
  const viewX = Math.min(Math.max(toMapX(position.x) - viewW / 2, 0), VIEW_WIDTH - viewW)
  const viewY = Math.min(Math.max(toMapY(position.z) - viewH / 2, 0), VIEW_HEIGHT - viewH)

  const changeZoom = (factor: number) =>
    setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor)))

  const gridXs = Array.from({ length: Math.floor((MAX_X - MIN_X) / GRID_STEP) + 1 }, (_, i) => MIN_X + i * GRID_STEP)
  const gridZs = Array.from({ length: Math.floor((MAX_Z - MIN_Z) / GRID_STEP) + 1 }, (_, i) => MIN_Z + i * GRID_STEP)

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'flex-start',
        padding: 18,
        pointerEvents: 'none',
      }}
    >
      <section
        aria-label="World coordinate debug map"
        style={{
          width: 'min(540px, calc(100vw - 36px))',
          maxHeight: 'calc(100vh - 36px)',
          overflow: 'auto',
          padding: 14,
          borderRadius: 12,
          border: '1px solid rgba(148, 163, 184, 0.45)',
          background: 'rgba(2, 6, 23, 0.94)',
          color: '#e2e8f0',
          boxShadow: '0 16px 48px rgba(0,0,0,.4)',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          pointerEvents: 'auto',
        }}
      >
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>World coordinates</div>
            <div style={{ color: '#94a3b8', fontSize: 11 }}>Top-down view · X/Z in world units · {zoom.toFixed(1)}×</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => changeZoom(1 / 1.5)} style={buttonStyle}>−</button>
            <button onClick={() => changeZoom(1.5)} style={buttonStyle}>+</button>
            <button onClick={onClose} style={buttonStyle}>Close (M)</button>
          </div>
        </header>

        <svg
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
          onWheel={(e) => changeZoom(e.deltaY < 0 ? 1.25 : 0.8)}
          role="img"
          aria-label="Coordinate grid showing water, trees, slot machine, picnic table, tackle shop, and player"
          style={{ width: '100%', display: 'block' }}
        >
          <rect x={MAP_LEFT} y={MAP_TOP} width={MAP_WIDTH} height={MAP_HEIGHT} fill={WATER_COLOR} stroke="#64748b" />
          <path d={landPath} fill={LAND_COLOR} />

          {gridXs.map((x) => (
            <g key={`x-${x}`}>
              <line x1={toMapX(x)} y1={MAP_TOP} x2={toMapX(x)} y2={MAP_TOP + MAP_HEIGHT} stroke="#334155" strokeWidth="1" />
              <text x={toMapX(x)} y={MAP_TOP + MAP_HEIGHT + 17} fill="#94a3b8" fontSize="10" textAnchor="middle">{x}</text>
            </g>
          ))}
          {gridZs.map((z) => (
            <g key={`z-${z}`}>
              <line x1={MAP_LEFT} y1={toMapY(z)} x2={MAP_LEFT + MAP_WIDTH} y2={toMapY(z)} stroke="#334155" strokeWidth="1" />
              <text x={MAP_LEFT - 9} y={toMapY(z) + 3} fill="#94a3b8" fontSize="10" textAnchor="end">{z}</text>
            </g>
          ))}
          <text x={MAP_LEFT + MAP_WIDTH / 2} y={VIEW_HEIGHT - 5} fill="#cbd5e1" fontSize="11" textAnchor="middle">X</text>
          <text x="12" y={MAP_TOP + MAP_HEIGHT / 2} fill="#cbd5e1" fontSize="11" textAnchor="middle" transform={`rotate(-90 12 ${MAP_TOP + MAP_HEIGHT / 2})`}>Z</text>

          {treeSpawns.map((tree, index) => {
            const x = tree.p[0]
            const z = -tree.p[1]
            return <circle key={index} cx={toMapX(x)} cy={toMapY(z)} r={3.2 / zoom} fill={TREE_COLOR} stroke="#052e16" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          })}
          <rect x={toMapX(SLOT_MACHINE_POSITION[0]) - 5 / zoom} y={toMapY(SLOT_MACHINE_POSITION[2]) - 5 / zoom} width={10 / zoom} height={10 / zoom} fill={SLOT_COLOR} stroke="#451a03" vectorEffect="non-scaling-stroke" />
          <rect x={toMapX(PICNIC_TABLE_POSITION[0]) - 5 / zoom} y={toMapY(PICNIC_TABLE_POSITION[2]) - 5 / zoom} width={10 / zoom} height={10 / zoom} fill={PICNIC_TABLE_COLOR} stroke="#451a03" vectorEffect="non-scaling-stroke" />
          <g transform={`translate(${toMapX(SHOP_POSITION[0])} ${toMapY(SHOP_POSITION[2])}) scale(${1 / zoom})`}>
            <title>{`Tackle shop · X ${SHOP_POSITION[0]} · Z ${SHOP_POSITION[2]}`}</title>
            <path d="M0 -7 L7 0 L0 7 L-7 0 Z" fill={SHOP_COLOR} stroke="#57152a" />
          </g>
          {/* Player: arrow pointing where the character faces */}
          <g transform={`translate(${toMapX(position.x)} ${toMapY(position.z)}) rotate(${180 - ((position.rotY ?? 0) * 180) / Math.PI}) scale(${1 / zoom})`}>            <polygon
              points="0,-10 7,8 0,4 -7,8"
              fill={PLAYER_COLOR}
              stroke="white"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </svg>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', color: '#cbd5e1', fontSize: 11, margin: '6px 0 10px' }}>
          <span><i style={{ color: WATER_COLOR }}>■</i> Water</span>
          <span><i style={{ color: TREE_COLOR }}>●</i> Trees ({treeSpawns.length})</span>
          <span><i style={{ color: SLOT_COLOR }}>■</i> Slot machine</span>
          <span><i style={{ color: PICNIC_TABLE_COLOR }}>■</i> Tic-tac-toe</span>
          <span><i style={{ color: SHOP_COLOR }}>◆</i> Tackle shop</span>
          <span><i style={{ color: PLAYER_COLOR }}>▲</i> You</span>
        </div>
        <div style={{ borderTop: '1px solid #334155', paddingTop: 9, fontSize: 12, color: '#f8fafc' }}>
          Player: X {position.x.toFixed(2)} · Y {position.y.toFixed(2)} · Z {position.z.toFixed(2)}
        </div>
        <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 5 }}>Grid: {GRID_STEP} units · Scroll or +/− to zoom · M to hide</div>
      </section>
    </div>
  )
}

export default DebugMap