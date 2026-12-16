import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import { AnimationMixer, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import hero from '../../assets/models/hero/blob_anim.glb?url'
import { SHOP_POSITION } from './utils/fishingShop'
import { hutGeometry } from './utils/hutGeometry'

export default function FishingHut() {
  const { scene, animations } = useGLTF(hero)
  const geometry = useMemo(hutGeometry, [])
  const seller = useMemo(() => {
    const body = clone(scene)
    const idle = animations.find(clip => /idle/i.test(clip.name))
    if (idle) {
      const mixer = new AnimationMixer(body)
      mixer.clipAction(idle).play()
      mixer.update(0)
    }
    // Bend the original arms toward the counter.
    body.updateMatrixWorld(true)
    for (const side of ['L', 'R']) {
      const elbow = body.getObjectByName('forearm' + side)
      if (!elbow) continue
      const axis = new Vector3(-1, 0, 0).applyQuaternion(elbow.getWorldQuaternion(new Quaternion()).invert())
      elbow.rotateOnAxis(axis, 1.13)
    }

    // Recolor the hero's own palette regions so the shirt follows the exact skinning.
    const shirt = new Color('#fff1cd')
    const shorts = new Color('#264c68')
    const skin = new Color('#f4ad76')
    body.traverse(child => {
      if (!(child instanceof Mesh)) return
      child.geometry = child.geometry.clone()
      const uv = child.geometry.attributes.uv
      const colors = new Float32Array(uv.count * 3)
      for (let i = 0; i < uv.count; i++) {
        const color = uv.getY(i) > 0.7 ? shirt : uv.getX(i) < 0.4 ? shorts : skin
        color.toArray(colors, i * 3)
      }
      child.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
      child.material = new MeshBasicMaterial({ vertexColors: true })
    })
    return body
  }, [scene, animations])

  return (
    <RigidBody type="fixed" colliders={false} position={SHOP_POSITION}>
      <CylinderCollider args={[1.75, 1.87]} position={[-0.65, 1.6, 0]} />
      <CuboidCollider args={[0.93, 1.65, 0.46]} position={[2.27, 1.5, 0.34]} />
      <group position-x={-0.65}>
        <mesh geometry={geometry}>
          <meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} />
        </mesh>
        <primitive object={seller} position={[0, 0.645, 0.64]} />
      </group>
    </RigidBody>
  )
}
