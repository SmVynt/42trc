import React, { useMemo } from 'react'
import { RigidBody } from '@react-three/rapier'
import { useGLTF } from '@react-three/drei'
import { Box3 } from 'three'
import ground from '../../assets/models/envir/ground_01.glb?url'
import { convertToUnlit } from './utils/unlitMaterial'
import TreesJSON from './spawns/trees.json?url'
import TreePalmModel from '../../assets/models/envir/tree_palm.glb?url'
import GrassModel from '../../assets/models/envir/m_grass.glb?url'
import { SpawnFromJSON } from './utils/SpawnFromJSON'
import { Water } from './utils/shaders/Water'
import SlotMachine3D, { SLOT_MACHINE_INTERACTION_RADIUS, SLOT_MACHINE_POSITION } from './SlotMachine3D'
import PicnicTable3D from './PicnicTable3D'
import FishingHut from './FishingHut'
import { SHOP_POSITION, SHOP_RADIUS } from './utils/fishingShop'
import InteractionRing from './InteractionRing'
import Boundaries from './Boundaries'
import { PICNIC_TABLE_POSITION, PICNIC_TABLE_RADIUS } from './utils/picnicTable'

const World = () => {
    const { scene } = useGLTF(ground)

    // Clone the ground model and convert it to use unlit materials with its own textures
    const clonedScene = useMemo(() => {
        if (!scene) return null
        const clone = scene.clone()
        convertToUnlit(clone, 'model')
        clone.traverse((child) => {
            child.layers.enable(1)
        })
        return clone
    }, [scene])

    // Bounding box of the ground, used for the invisible map walls
    const bounds = useMemo(() => {
        if (!clonedScene) return null
        clonedScene.updateMatrixWorld(true)
        const box = new Box3().setFromObject(clonedScene)
        console.log('ground bounds', box.min, box.max)
        return box
    }, [clonedScene])

    if (!clonedScene) return null

    return (
        <>
            <RigidBody type="fixed" colliders="trimesh" userData={{ type: 'ground' }}>
                <primitive object={clonedScene} />
            </RigidBody>
            <SpawnFromJSON
                modelUrl={TreePalmModel}
                jsonPath={TreesJSON}
                hasCollision={true}
                collisionShape="cylinder"
                collisionArgs={[3, 0.5]}
                useWind={true}
            />
            <SpawnFromJSON
                modelUrl={GrassModel}
                jsonPath={TreesJSON}
                hasCollision={false}
                useWind={false}
            />
            <Water position={[0, 0.25, 0]} width={250} height={250} />
            {bounds && <Boundaries box={bounds} />}
            <SlotMachine3D />
            <PicnicTable3D />
            <FishingHut />
            <InteractionRing ground={clonedScene} position={SHOP_POSITION} radius={SHOP_RADIUS} />
            <InteractionRing
                ground={clonedScene}
                position={PICNIC_TABLE_POSITION}
                radius={PICNIC_TABLE_RADIUS}
            />
            <InteractionRing
                ground={clonedScene}
                position={SLOT_MACHINE_POSITION}
                radius={SLOT_MACHINE_INTERACTION_RADIUS}
            />
        </>
    )
}

export default World