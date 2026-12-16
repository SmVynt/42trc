import { useMemo, useEffect } from 'react'
import { RoundedBox } from '@react-three/drei'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { CanvasTexture, Shape, SRGBColorSpace } from 'three'

export const SLOT_MACHINE_POSITION: [number, number, number] = [30, 0.5, 35]
export const SLOT_MACHINE_INTERACTION_RADIUS = 3

const gold = '#ffbc55'
const enamel = '#ab1927'
const iron = '#312732'
type XYZ = [number, number, number]

function Panel({ at, size, color }: { at: XYZ, size: XYZ, color: string }) {
  return <RoundedBox position={at} args={size} radius={Math.min(.045, ...size.map(n => n / 3))} smoothness={2} castShadow>
    <meshMatcapMaterial color={color} />
  </RoundedBox>
}

const arch = new Shape()
arch.moveTo(-.55, 0)
arch.bezierCurveTo(-.49, .57, .49, .57, .55, 0)
arch.closePath()

function Artwork({ label, at, size }: { label: string, at: XYZ, size: [number, number] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 192
    const ctx = canvas.getContext('2d')!
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'italic 900 142px Georgia, serif'
    ctx.fillStyle = '#fff1aa'
    ctx.shadowColor = '#f5430e'
    ctx.shadowBlur = 12
    ctx.fillText(label, 256, 96, 488)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    return map
  }, [label])
  useEffect(() => () => texture.dispose(), [texture])
  return <mesh position={at}>
    <planeGeometry args={size} />
    <meshBasicMaterial transparent map={texture} depthWrite={false} />
  </mesh>
}

const SlotMachine3D = () => (
  <RigidBody type="fixed" colliders={false} position={SLOT_MACHINE_POSITION} rotation={[0, Math.PI / 2, 0]}>
    <CuboidCollider args={[.58, 1.05, .49]} position={[0, 1.05, .04]} />
    <Panel at={[0,.09,.04]} size={[1.18,.18,1]} color={iron} />
    <Panel at={[0,1,-.04]} size={[1.1,1.78,.78]} color={iron} />
    <Panel at={[0,.5,.34]} size={[1,.68,.13]} color={gold} />
    <Panel at={[0,.5,.39]} size={[.94,.61,.09]} color={enamel} />
    <Artwork at={[0,.54,.44]} size={[.78,.28]} label="★ 7 7 7 ★" />
    <Panel at={[0,.24,.45]} size={[.68,.17,.12]} color={iron} />
    <Panel at={[0,.16,.53]} size={[.75,.09,.28]} color={gold} />
    <group position={[0,1.85,-.39]}>
      <mesh castShadow>
        <extrudeGeometry args={[arch,{ depth:.76, bevelThickness:.025, bevelSize:.02, bevelSegments:3 }]} />
        <meshMatcapMaterial color={iron} />
      </mesh>
      <mesh position={[0,.02,.79]} scale={[.94,.91,1]}>
        <shapeGeometry args={[arch]} />
        <meshMatcapMaterial color={enamel} />
      </mesh>
      <Artwork label="Lucky Reels" at={[0,.16,.8]} size={[.83,.24]} />
      {Array.from({ length: 11 }, (_, i) => {
        const angle = Math.PI * (i + 1) / 12
        return <mesh key={i} position={[.5*Math.cos(angle),.37*Math.sin(angle)+.02,.8]}>
          <sphereGeometry args={[.022,8,6]} />
          <meshBasicMaterial color="#ffe599" />
        </mesh>
      })}
      <mesh position={[0,.45,.39]}>
        <capsuleGeometry args={[.07,.08,4,12]} />
        <meshMatcapMaterial color="red" />
      </mesh>
    </group>
    <group position={[0,1.39,.4]} rotation={[-.13,0,0]}>
      <Panel at={[0,0,0]} size={[1.13,.97,.15]} color={gold} />
      <Panel at={[0,0,.06]} size={[1.05,.9,.09]} color={enamel} />
      <Artwork label="🌴  🍍  🐚  🔔  💎" at={[0,.29,.11]} size={[.9,.18]} />
      <Panel at={[0,-.08,.12]} size={[.97,.55,.09]} color={iron} />
      {[-.29,0,.29].map(x => <group key={x} position={[x,-.08,.04]}>
        <mesh rotation={[0,0,Math.PI/2]}>
          <cylinderGeometry args={[.25,.25,.25,32]} />
          <meshMatcapMaterial color="#fff4d2" />
        </mesh>
        <Artwork label="💎" at={[0,0,.255]} size={[.52,.19]} />
      </group>)}
    </group>
    <group position={[0,.88,.48]} rotation={[-.24,0,0]}>
      <Panel at={[0,0,0]} size={[1.17,.16,.44]} color={iron} />
      <Panel at={[0,0,.21]} size={[1.14,.085,.045]} color={gold} />
      {[-.39,-.21,-.03,.32].map(x => <Panel key={x} at={[x,.09,.04]} size={[x > .2 ? .26 : .14,.065,.16]} color={x > .2 ? enamel : gold} />)}
    </group>
    <group position={[.68,.86,.12]}>
      <mesh rotation={[0,0,Math.PI/2]}>
        <cylinderGeometry args={[.15,.15,.29,24]} />
        <meshMatcapMaterial color={gold} />
      </mesh>
      <group rotation={[.3,0,-.1]}>
        <mesh position={[0,.39,0]}>
          <cylinderGeometry args={[.036,.05,.79,12]} />
          <meshMatcapMaterial color="#dad6cb" />
        </mesh>
        <mesh position={[0,.82,0]}>
          <sphereGeometry args={[.105,20,16]} />
          <meshMatcapMaterial color="#ed192b" />
        </mesh>
      </group>
    </group>
  </RigidBody>
)

export default SlotMachine3D
