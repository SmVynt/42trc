import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import Game from '../components/game/Game'
import InventoryOverlay from '../components/game/InventoryOverlay'
import StoreOverlay from '../components/game/StoreOverlay'
import SlotMachineOverlay from '../components/game/SlotMachineOverlay'
import TicTacToeOverlay from '../components/game/TicTacToeOverlay'
import { PlayersProvider } from '../context/players.context'
import { useAuth } from '../hooks/useAuth'
import DebugMap from '../components/game/DebugMap'
import type { PlayerPosition } from '../components/game/Player'
import { GameConfig } from '../components/game/utils/gameConfig'
import FishingOverlay from '../components/game/fishing/FishingOverlay'
import LeaderboardOverlay from '../components/game/LeaderboardOverlay'

const GamePage = () => {
  const { user, loading } = useAuth()
  const [activeOverlay, setActiveOverlay] = useState<'store' | 'inventory' | 'slot' | 'ticTacToe' | 'fishing' | 'leaderboard' | null>(null)
  const closeTicTacToe = useCallback(() => setActiveOverlay(null), [])
  const [isSlotNearby, setIsSlotNearby] = useState(false)
  const [isFishingSpotNearby, setIsFishingSpotNearby] = useState(false)
  const [isPicnicTableNearby, setIsPicnicTableNearby] = useState(false)
  const picnicTableNearby = useRef(false)
  const handlePicnicTableNearby = useCallback((nearby: boolean) => {
    picnicTableNearby.current = nearby
    setIsPicnicTableNearby(nearby)
  }, [])
  const [isDebugMapOpen, setIsDebugMapOpen] = useState(false)
  const [playerPosition, setPlayerPosition] = useState<PlayerPosition>({ x: GameConfig.START_X, y: GameConfig.START_Y, z: GameConfig.START_Z })

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'KeyB' && !event.repeat) {
        if (activeOverlay) return
        event.preventDefault()
        setActiveOverlay((overlay) => overlay === 'store' ? null : 'store')
      }

      if (event.code === 'KeyI' && !event.repeat) {
        if (activeOverlay) return
        event.preventDefault()
        setActiveOverlay((overlay) => overlay === 'inventory' ? null : 'inventory')
      }

      if (event.code === 'KeyE' && !event.repeat && isSlotNearby && !activeOverlay) {
        event.preventDefault()
        setActiveOverlay('slot')
      }

      if (event.code === 'KeyM' && !event.repeat && !activeOverlay) {
        event.preventDefault()
        setIsDebugMapOpen((open) => !open)
      }

      if (event.code === 'KeyE' && !event.repeat && picnicTableNearby.current && !activeOverlay) {
        event.preventDefault()
        setActiveOverlay('ticTacToe')
      }
      
      if (event.code === 'KeyF' && !event.repeat) {
        if (activeOverlay === 'fishing') { setActiveOverlay(null); return } // close anywhere
        if (!activeOverlay && isFishingSpotNearby) { event.preventDefault(); setActiveOverlay('fishing') }
      }

      if (event.code === 'KeyL' && !event.repeat) {
        if (activeOverlay === 'leaderboard') { setActiveOverlay(null); return }
        if (!activeOverlay) { event.preventDefault(); setActiveOverlay('leaderboard') }
      }

      if (event.code === 'Escape' && activeOverlay !== 'ticTacToe') {
        setActiveOverlay(null)
        setIsDebugMapOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeOverlay, isSlotNearby, isFishingSpotNearby])

  useEffect(() => {
    document.body.style.overflow = activeOverlay ? 'hidden' : ''

    return () => {
      document.body.style.overflow = ''
    }
  }, [activeOverlay])

  if (loading) {
    return <main style={{ padding: 24, color: '#f8fafc' }}>Loading game session...</main>
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return (
    <PlayersProvider>
      <main>
        <section style={{ position: 'relative', width: '100%', height: '100vh', display: 'grid', placeItems: 'center' }}>
          <Game isOverlayOpen={activeOverlay !== null} onSlotNearby={setIsSlotNearby} onPicnicTableNearby={handlePicnicTableNearby} onFishingSpotNearby={setIsFishingSpotNearby} onPositionChange={setPlayerPosition} />
          {!activeOverlay && (
            <div
              style={{
                position: 'absolute',
                left: 20,
                bottom: 20,
                zIndex: 5,
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(2, 6, 23, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                color: '#e2e8f0',
                fontSize: 13,
                pointerEvents: 'none',
                display: 'grid',
                gap: 4,
              }}
            >
              <div><strong style={{ color: '#fbbf24' }}>Right-click + drag</strong> to rotate camera</div>
              <div>Press <strong style={{ color: '#fbbf24' }}>B</strong> Store · <strong style={{ color: '#fbbf24' }}>I</strong> Inventory · <strong style={{ color: '#fbbf24' }}>M</strong> Debug map</div>
              {isSlotNearby && <div>Press <strong style={{ color: '#86efac' }}>E</strong> to gamble</div>}
              {isPicnicTableNearby && <div>Press <strong style={{ color: '#86efac' }}>E</strong> to play Tic-Tac-Toe</div>}
            </div>
          )}
          {isDebugMapOpen && <DebugMap position={playerPosition} onClose={() => setIsDebugMapOpen(false)} />}
          {activeOverlay === 'store' && <StoreOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'inventory' && <InventoryOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'slot' && <SlotMachineOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'ticTacToe' && <TicTacToeOverlay onClose={closeTicTacToe} />}
          {activeOverlay === 'fishing' && <FishingOverlay equippedRodId={user.equippedRodId ?? null} onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'leaderboard' && <LeaderboardOverlay onClose={() => setActiveOverlay(null)} />}
          {isFishingSpotNearby && !activeOverlay && (
            <button
              onClick={() => setActiveOverlay('fishing')}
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
        </section>
      </main>
    </PlayersProvider>
  )
}

export default GamePage
