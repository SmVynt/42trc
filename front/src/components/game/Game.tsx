import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
// import { EffectComposer, SMAA } from '@react-three/postprocessing'
import { Suspense, useState, useEffect } from 'react'
import Player from './Player'
import { OtherPlayers } from './OtherPlayers'
import { GameConfig } from './utils/gameConfig'
import World from './Environment'
import { useAuth } from '../../hooks/useAuth'
import FishingOverlay from './fishing/FishingOverlay'
import LeaderboardOverlay from './LeaderboardOverlay'
import type { PlayerPosition } from './Player'

const Game = ({ isOverlayOpen = false, onSlotNearby, onPicnicTableNearby, onPositionChange }: { isOverlayOpen?: boolean; onSlotNearby?: (nearby: boolean) => void; onPicnicTableNearby?: (nearby: boolean) => void; onPositionChange?: (position: PlayerPosition) => void }) => {
  const { user } = useAuth()
  const [canFish, setCanFish] = useState(false)
  const [fishingOpen, setFishingOpen] = useState(false)
  const [leaderboardOpen, setLeaderboardOpen] = useState(false)
  const [equippedRodId, setEquippedRodId] = useState<number | null>(null)
  useEffect(() => {
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyF') setFishingOpen((v) => (v ? false : canFish)) // open only near water, close anywhere
    if (e.code === 'KeyL') setLeaderboardOpen((v) => !v)
    if (e.code === 'Escape') { setFishingOpen(false); setLeaderboardOpen(false) }
  }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canFish])

  useEffect(() => {
    if (user?.equippedRodId != null) setEquippedRodId(user.equippedRodId)
  }, [user])

  return (
    <>
    <Canvas
      gl={{ antialias: false, alpha: false }}
      shadows={false}
      camera={{ position: [0, 2, 5], fov: GameConfig.CAMERA_FOV }}
    >
      <Suspense fallback={null}>
        {/* <Lighting /> */}
        {/* <Physics debug> */}
        <Physics>
          <Player user={user} isPaused={isOverlayOpen || leaderboardOpen} onFishingSpotNearby={setCanFish} onSlotNearby={onSlotNearby} onPicnicTableNearby={onPicnicTableNearby} onPositionChange={onPositionChange} />
          <World />
        </Physics>
        <OtherPlayers />

        {/* <EffectComposer>
          <SMAA />
        </EffectComposer> */}
      </Suspense>
    </Canvas>
  
    {canFish && (
    <button
      onClick={() => setFishingOpen(!fishingOpen)}
      style={{
        position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
        zIndex: 900, padding: '10px 18px', borderRadius: 8, border: 'none',
        background: '#2b7fb8', color: 'white', fontSize: 15, cursor: 'pointer',
      }}
    >
      Fish
      <kbd style={{
        marginLeft: 8, padding: '1px 6px', borderRadius: 4,
        background: 'rgba(255,255,255,0.2)', fontFamily: 'inherit', fontSize: 13,
      }}>F</kbd>
    </button>
    )}
    {fishingOpen && <FishingOverlay  equippedRodId={equippedRodId} onClose={() => setFishingOpen(false)} />}
    {leaderboardOpen && <LeaderboardOverlay onClose={() => setLeaderboardOpen(false)} />}
    </>
  )
}

export default Game
