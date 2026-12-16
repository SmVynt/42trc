import { SHOP_POSITION, SHOP_RADIUS } from './utils/fishingShop'
import { isInsidePicnicTableRadius } from './utils/picnicTable'
import React, { useEffect, useRef, useMemo } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useAnimations, useGLTF } from '@react-three/drei'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { RigidBody, CapsuleCollider, useRapier, RapierRigidBody, RapierCollider } from '@react-three/rapier'
import { CharacterControls } from './utils/characterControls'
import { attachAccessoriesToBone, cloneAccessories, getPlayerAppearanceFromIDs, HEAD_BONE_NAME } from './utils/playerAppearance'
import type { GameMessage } from './utils/gameCodec'
import { gameSocket } from '../../services/gameSocket'
import { usePlayers, type OtherPlayer } from '../../context/players.context'
import bodyModelUrl from '../../assets/models/hero/blob_anim.glb?url'
import { GameConfig } from './utils/gameConfig'
import { convertToUnlit } from './utils/unlitMaterial'
import { fishingActive, inventoryActive } from './fishing/FishingState'
import { SLOT_MACHINE_INTERACTION_RADIUS, SLOT_MACHINE_POSITION } from './SlotMachine3D'

const WATER_LEVEL = 0.25          // same height as <Water> in Environment.tsx
const FISHING_RAY_DISTANCE = 2.5  // how far in front of the player water is checked
const FISHING_RAY_ANGLES = [0] // can also be an array for a range [-Math.PI / 12, 0, Math.PI / 12] = [-15°,15°]
const FISHING_CHECK_INTERVAL = 0.2 // seconds between checks

// No ground at all, or ground below the water line, counts as water
const isWater = (height: number | null) => height === null || height < WATER_LEVEL

interface PlayerModelProps {
  user: any
  controlsRef: React.MutableRefObject<CharacterControls | null>
  controllerRef: React.MutableRefObject<any>
}

export interface PlayerPosition {
  x: number
  y: number
  z: number
  rotY?: number
}

const PlayerModel = ({ user, controlsRef, controllerRef }: PlayerModelProps) => {
  const groupRef = useRef<THREE.Group>(null)
  const rigidBodyRef = useRef<RapierRigidBody>(null)
  const colliderRef = useRef<RapierCollider>(null)
  const cosmeticSelection = useMemo(() => {
    return getPlayerAppearanceFromIDs(user?.equippedHat, user?.equippedGlasses, user?.equippedFace)
  }, [user?.equippedHat, user?.equippedGlasses, user?.equippedFace])

  const { scene, animations } = useGLTF(bodyModelUrl)
  const { scene: hatScene } = useGLTF(cosmeticSelection.hatUrl)
  const { scene: glassesScene } = useGLTF(cosmeticSelection.glassesUrl)
  const { scene: faceScene } = useGLTF(cosmeticSelection.faceUrl)
  const { camera } = useThree()
  const { actions } = useAnimations(animations, groupRef)

  // Initialize CharacterControls
  useEffect(() => {
    if (!groupRef.current) {
      return
    }

    const shouldReinitialize = !controlsRef.current || controlsRef.current.model !== groupRef.current
    if (shouldReinitialize) {
      controlsRef.current = new CharacterControls(
        groupRef.current,
        rigidBodyRef,
        colliderRef,
        camera,
        actions
      )
      // Set controller if already available
      if (controllerRef.current) {
        controlsRef.current.setController(controllerRef.current)
      }
      console.log('✅ CharacterControls initialized')
    }
  }, [actions, camera, controlsRef, controllerRef])

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.setAnimations(actions)
    }
  }, [actions, controlsRef])

  // Clone the scene for rendering
  const clonedScene = useMemo(() => {
    return skeletonClone(scene)
  }, [scene])

  const accessories = useMemo(
    () =>
      cloneAccessories([
        { kind: 'hat', scene: hatScene, enabled: Boolean(user?.equippedHat) },
        { kind: 'glasses', scene: glassesScene, enabled: Boolean(user?.equippedGlasses) },
        { kind: 'face', scene: faceScene, enabled: true },
      ]),
    [faceScene, glassesScene, hatScene, user?.equippedFace, user?.equippedGlasses, user?.equippedHat]
  )

  useEffect(() => {
    if (!clonedScene) {
      return
    }

    const detach = attachAccessoriesToBone(clonedScene, HEAD_BONE_NAME, accessories)
    convertToUnlit(clonedScene)
    return detach
  }, [accessories, clonedScene])

  return (
    <RigidBody
      ref={rigidBodyRef}
      colliders={false}
      enabledRotations={[false, false, false]}
      position={[GameConfig.START_X, GameConfig.START_Y, GameConfig.START_Z]}
      type="kinematicPosition"
    >
      <CapsuleCollider ref={colliderRef} args={[0.6, 0.6]} position={[0, 1.2, 0]} />
      <group ref={groupRef}>
        <primitive object={clonedScene} />
      </group>
    </RigidBody>
  )
}

const Player = ({ user, isPaused = false, onShopNearby, onSlotNearby, onFishingSpotNearby, onPicnicTableNearby, onPositionChange }: { user: any; isPaused?: boolean; onShopNearby?: (nearby: boolean) => void; onSlotNearby?: (nearby: boolean) => void; onFishingSpotNearby?: (nearby: boolean) => void; onPicnicTableNearby?: (nearby: boolean) => void; onPositionChange?: (position: PlayerPosition) => void }) => {
  const keysPressed = useRef<Record<string, boolean>>({})
  const lastMovementSendTime = useRef<number>(0)
  const movementUpdateInterval = 50 // ms (20 updates per second)
  const controlsRef = useRef<CharacterControls | null>(null)
  const { world, rapier } = useRapier()
  const { gl } = useThree()
  const isRotatingCamera = useRef(false)

  const controllerRef = useRef<any>(null)
  const wasNearShop = useRef(false)
  const wasNearSlot = useRef(false)
  const wasNearPicnicTable = useRef(false)
  const lastPositionUpdateTime = useRef(0)

  const wasNearWater = useRef(false)
  const lastWaterCheckTime = useRef(0)

  // Height of the ground at (x, z); only the ground counts, trees/players are ignored
  const groundHeightAt = (x: number, z: number): number | null => {
    const ray = new rapier.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 })
    const hit = world.castRay(
      ray, 100, true, undefined, undefined, undefined, undefined,
      (collider) => (collider.parent()?.userData as { type?: string } | undefined)?.type === 'ground',
    )
    return hit ? 50 - hit.timeOfImpact : null
  }
  // Create the KinematicCharacterController after mount (WASM must be ready)
  useEffect(() => {
    const ctrl = world.createCharacterController(GameConfig.CHARACTER_OFFSET)
    controllerRef.current = ctrl
    if (controlsRef.current) {
      controlsRef.current.setController(ctrl)
    }
    return () => {
      controlsRef.current = null
      controllerRef.current = null
      world.removeCharacterController(ctrl)
    }
  }, [world])

  // Send heartbeat every 1 second to prevent being marked as inactive
  useEffect(() => {
    const heartbeatInterval = setInterval(() => {
      if (controlsRef.current && gameSocket.playerId) {
        const pos = controlsRef.current.getPosition()
        gameSocket.sendMovement(
          { x: pos.x, y: pos.y, z: pos.z },
          { y: controlsRef.current.currentRotationY },
          controlsRef.current.getState()
        )
        console.log('Heartbeat sent')
      }
    }, 1000) // Send every second

    return () => clearInterval(heartbeatInterval)
  }, [])

  // Keyboard input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (fishingActive.current || inventoryActive.current) return   // overlay open → ignore all game keys

      const code = e.code

      if (isPaused) {
        return
      }

      // Prevent default for game keys
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyC'].includes(code)) {
        e.preventDefault()
      }

      if (!keysPressed.current[code]) {
        keysPressed.current[code] = true

        // Jump on space key press
        if (code === 'Space' && controlsRef.current) {
          controlsRef.current.jump()
        }

        console.log('🔴 Key DOWN:', code)
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if (fishingActive.current || inventoryActive.current) return   // overlay open → ignore all game keys

      const code = e.code
      if (keysPressed.current[code]) {
        keysPressed.current[code] = false
        console.log('🟢 Key UP:', code)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [isPaused])

  useEffect(() => {
    if (isPaused) {
      keysPressed.current = {}
      isRotatingCamera.current = false
    }
  }, [isPaused])

  // Right-button drag rotates the camera around the player. Keep the browser
  // context menu disabled only on the game canvas.
  useEffect(() => {
    const canvas = gl.domElement
    const preventContextMenu = (event: MouseEvent) => event.preventDefault()
    const handleMouseDown = (event: MouseEvent) => {
      if (event.button !== 2 || isPaused) return
      event.preventDefault()
      isRotatingCamera.current = true
    }
    const handleMouseMove = (event: MouseEvent) => {
      if (!isRotatingCamera.current || isPaused) return
      controlsRef.current?.rotateCameraBy(event.movementX)
    }
    const stopRotating = () => {
      isRotatingCamera.current = false
    }

    canvas.addEventListener('contextmenu', preventContextMenu)
    canvas.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', stopRotating)

    return () => {
      canvas.removeEventListener('contextmenu', preventContextMenu)
      canvas.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', stopRotating)
    }
  }, [gl, isPaused])

  const joinedRef = useRef(false)
  const { addPlayer, updatePlayerPosition, setPlayersInRoom, removePlayer } = usePlayers()

  // Room membership comes from the server. Players can stop sending movement
  // while an overlay is open and still remain in the room.
  useEffect(() => {
    const syncPlayers = (data: GameMessage) => {
      const players: OtherPlayer[] = data.players ?? []
      setPlayersInRoom(players.filter((player) => player.id !== gameSocket.playerId))
    }

    const playerJoined = (data: GameMessage) => {
      if (data.playerId === gameSocket.playerId) return
      const players: OtherPlayer[] = data.playersInRoom ?? []
      const player = players.find(({ id }) => id === data.playerId)
      if (player) addPlayer(player)
    }

    const playerMoved = (data: GameMessage) => {
      if (data.playerId !== gameSocket.playerId) {
        updatePlayerPosition(data.playerId, data.position, data.rotation, data.state)
      }
    }

    const playerLeft = (data: GameMessage) => removePlayer(data.playerId)

    gameSocket.on('room:players', syncPlayers)
    gameSocket.on('room:state', syncPlayers)
    gameSocket.on('player:joined', playerJoined)
    gameSocket.on('player:moved', playerMoved)
    gameSocket.on('player:left', playerLeft)

    return () => {
      gameSocket.off('room:players', syncPlayers)
      gameSocket.off('room:state', syncPlayers)
      gameSocket.off('player:joined', playerJoined)
      gameSocket.off('player:moved', playerMoved)
      gameSocket.off('player:left', playerLeft)
    }
  }, [addPlayer, removePlayer, setPlayersInRoom, updatePlayerPosition])

  // Initialize socket connection
  useEffect(() => {
    const initSocket = async () => {
      try {
        await gameSocket.connect()
        // Join room 1 with username (only once, prevent StrictMode double-call)
        if (!joinedRef.current) {
          joinedRef.current = true
          const username = user?.intra || user?.username || `player_${gameSocket.playerId?.slice(0, 8)}`
          await gameSocket.joinRoom(1, username, user?.id)
          gameSocket.getRoomState()
        }
      } catch (error) {
        console.error('Failed to connect to game server:', error)
      }
    }

    initSocket()

    return () => {
      // Don't disconnect on unmount, keep connection alive
    }
  }, [])

  // Game loop - send updates to server
  useFrame((state, delta) => {
    if (controlsRef.current) {
      if (!isPaused) controlsRef.current.update(delta, keysPressed.current)

      // Keep broadcasting the player's position while an overlay pauses movement.
      const now = Date.now()
      const updateInterval = isPaused ? 1000 : movementUpdateInterval
      if (now - lastMovementSendTime.current >= updateInterval) {
        lastMovementSendTime.current = now

        const pos = controlsRef.current.getPosition()
        gameSocket.sendMovement(
          { x: pos.x, y: pos.y, z: pos.z },
          { y: controlsRef.current.currentRotationY },
          isPaused ? 'idle' : controlsRef.current.getState()
        )
      }
    }

    // Fishing: allowed when standing on land and any of the 3 rays in front hits water
    if (controlsRef.current && onFishingSpotNearby && state.clock.elapsedTime - lastWaterCheckTime.current >= FISHING_CHECK_INTERVAL) {
      lastWaterCheckTime.current = state.clock.elapsedTime
      const pos = controlsRef.current.getPosition()
      const rotY = controlsRef.current.currentRotationY

      const standingInWater = isWater(groundHeightAt(pos.x, pos.z))
      const waterInFront = FISHING_RAY_ANGLES.some((angle) =>
        isWater(groundHeightAt(
          pos.x + Math.sin(rotY + angle) * FISHING_RAY_DISTANCE,
          pos.z + Math.cos(rotY + angle) * FISHING_RAY_DISTANCE,
        )),
      )

      const nearWater = !standingInWater && waterInFront
      if (nearWater !== wasNearWater.current) {
        wasNearWater.current = nearWater
        onFishingSpotNearby(nearWater)
      }
    }

    if (controlsRef.current && onShopNearby) {
      const { x, z } = controlsRef.current.getPosition()
      const nearby = Math.hypot(x - SHOP_POSITION[0], z - SHOP_POSITION[2]) <= SHOP_RADIUS
      if (nearby !== wasNearShop.current) {
        wasNearShop.current = nearby
        onShopNearby(nearby)
      }
    }

    if (controlsRef.current && onSlotNearby) {
      const position = controlsRef.current.getPosition()
      const dx = position.x - SLOT_MACHINE_POSITION[0]
      const dz = position.z - SLOT_MACHINE_POSITION[2]
      const nearby = Math.hypot(dx, dz) <= SLOT_MACHINE_INTERACTION_RADIUS
      if (nearby !== wasNearSlot.current) {
        wasNearSlot.current = nearby
        onSlotNearby(nearby)
      }
    }

    if (controlsRef.current && onPicnicTableNearby) {
      const nearby = isInsidePicnicTableRadius(controlsRef.current.getPosition())
      if (nearby !== wasNearPicnicTable.current) {
        wasNearPicnicTable.current = nearby
        onPicnicTableNearby(nearby)
      }
    }

    if (controlsRef.current && onPositionChange && state.clock.elapsedTime - lastPositionUpdateTime.current >= 0.1) {
      lastPositionUpdateTime.current = state.clock.elapsedTime
      const position = controlsRef.current.getPosition()
      onPositionChange({ x: position.x, y: position.y, z: position.z, rotY: controlsRef.current.currentRotationY })
    }
  })

  // Late game loop - camera updates (priority -1 runs after physics simulation step)
  useFrame(() => {
    if (controlsRef.current) {
      controlsRef.current.updateCamera()
    }
  }, -1)

  return <PlayerModel user={user} controlsRef={controlsRef} controllerRef={controllerRef} />
}

export default Player
