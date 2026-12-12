import { CuboidCollider, RigidBody } from '@react-three/rapier'
import type { Box3 } from 'three'

const WALL_THICKNESS = 1
const WALL_EXTRA_HEIGHT = 10 // how far walls reach above the highest ground point

interface BoundariesProps {
    box: Box3
    inset?: number // pull walls this far inside the box edge
}

// Four invisible walls along the edges of the given bounding box.
const Boundaries = ({ box, inset = 0 }: BoundariesProps) => {
    const cx = (box.min.x + box.max.x) / 2
    const cz = (box.min.z + box.max.z) / 2
    const sx = (box.max.x - box.min.x) / 2 - inset
    const sz = (box.max.z - box.min.z) / 2 - inset

    const bottom = box.min.y - 1
    const top = box.max.y + WALL_EXTRA_HEIGHT
    const h = (top - bottom) / 2
    const y = (top + bottom) / 2
    const t = WALL_THICKNESS / 2

    return (
        <RigidBody type="fixed" colliders={false} userData={{ type: 'boundary' }}>
            <CuboidCollider args={[sx + t * 2, h, t]} position={[cx, y, cz - sz - t]} />
            <CuboidCollider args={[sx + t * 2, h, t]} position={[cx, y, cz + sz + t]} />
            <CuboidCollider args={[t, h, sz + t * 2]} position={[cx + sx + t, y, cz]} />
            <CuboidCollider args={[t, h, sz + t * 2]} position={[cx - sx - t, y, cz]} />
        </RigidBody>
    )
}

export default Boundaries