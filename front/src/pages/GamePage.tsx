import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import Game from '../components/game/Game'
import InventoryOverlay from '../components/game/InventoryOverlay'
import StoreOverlay from '../components/game/StoreOverlay'
import SlotMachineOverlay from '../components/game/SlotMachineOverlay'
import TicTacToeOverlay, { type TicTacToeMatch } from '../components/game/TicTacToeOverlay'
import { PlayersProvider } from '../context/players.context'
import { useAuth } from '../hooks/useAuth'
import DebugMap from '../components/game/DebugMap'
import type { PlayerPosition } from '../components/game/Player'
import { GameConfig } from '../components/game/utils/gameConfig'

import { gameSocket } from '../services/gameSocket'
import type { GameMessage } from '../components/game/utils/gameCodec'

const GamePage = () => {
  const { user, loading } = useAuth()
  const [activeOverlay, setActiveOverlay] = useState<'store' | 'inventory' | 'slot' | 'ticTacToe' | null>(null)
  const [resumedMatch, setResumedMatch] = useState<TicTacToeMatch | null>(null)
  const closeTicTacToe = useCallback(() => {
    gameSocket.getRoomState()
    setResumedMatch(null)
    setActiveOverlay(null)
  }, [])

  useEffect(() => {
    const resumeMatch = ({ action, payload }: GameMessage) => {
      if (action !== 'tictactoe:resume') return
      setResumedMatch(payload as TicTacToeMatch)
      setActiveOverlay('ticTacToe')
    }
    gameSocket.on('player:action', resumeMatch)
    return () => gameSocket.off('player:action', resumeMatch)
  }, [])
  const [isSlotNearby, setIsSlotNearby] = useState(false)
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

      if (event.code === 'Escape' && activeOverlay !== 'ticTacToe') {
        setActiveOverlay(null)
        setIsDebugMapOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeOverlay, isSlotNearby])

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
          <Game isOverlayOpen={activeOverlay !== null} onSlotNearby={setIsSlotNearby} onPicnicTableNearby={handlePicnicTableNearby} onPositionChange={setPlayerPosition} />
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
          {activeOverlay === 'ticTacToe' && <TicTacToeOverlay onClose={closeTicTacToe} resumedMatch={resumedMatch} />}
        </section>
      </main>
    </PlayersProvider>
  )
}

export default GamePage
