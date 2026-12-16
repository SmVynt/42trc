import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import FishingShop from '../components/game/FishingShop'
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
import FishingOverlay from '../components/game/fishing/FishingOverlay'
import LeaderboardOverlay from '../components/game/LeaderboardOverlay'
import JournalOverlay from '../components/game/JournalOverlay'
import { gameSocket } from '../services/gameSocket'
import type { GameMessage } from '../components/game/utils/gameCodec'

const actionButtonStyle: React.CSSProperties = {
  padding: '10px 18px', borderRadius: 8, border: 'none',
  background: '#2b7fb8', color: 'white', fontSize: 15, cursor: 'pointer',
}

const kbdStyle: React.CSSProperties = {
  marginLeft: 8, padding: '1px 6px', borderRadius: 4,
  background: 'rgba(255,255,255,0.2)', fontFamily: 'inherit', fontSize: 13,
}

const ActionButton = ({ label, keyLabel, onClick }: { label: string; keyLabel: string; onClick: () => void }) => (
  <button onClick={onClick} style={actionButtonStyle}>
    {label}
    <kbd style={kbdStyle}>{keyLabel}</kbd>
  </button>
)

const KeyHint = ({ k, label }: { k: string; label: string }) => (
  <span>
    <kbd style={{ ...kbdStyle, marginLeft: 0, marginRight: 6 }}>{k}</kbd>
    {label}
  </span>
)

const GamePage = () => {
  const { user, loading } = useAuth()
  const [activeOverlay, setActiveOverlay] = useState<'fishingShop' | 'store' | 'inventory' | 'slot' | 'ticTacToe' | 'fishing' | 'leaderboard' | 'journal' | null>(null)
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
  const [isFishingSpotNearby, setIsFishingSpotNearby] = useState(false)
  const [isPicnicTableNearby, setIsPicnicTableNearby] = useState(false)
  const picnicTableNearby = useRef(false)
  const handlePicnicTableNearby = useCallback((nearby: boolean) => {
    picnicTableNearby.current = nearby
    setIsPicnicTableNearby(nearby)
  }, [])
  const [isDebugMapOpen, setIsDebugMapOpen] = useState(false)
  const [playerPosition, setPlayerPosition] = useState<PlayerPosition>({ x: GameConfig.START_X, y: GameConfig.START_Y, z: GameConfig.START_Z })

  const [nearShop, setNearShop] = useState(false)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'KeyE' && !event.repeat && nearShop && !activeOverlay) {
        event.preventDefault()
        setActiveOverlay('fishingShop')
        return
      }

      if (event.code === 'KeyB' && !event.repeat) {
        if (activeOverlay === 'store') { setActiveOverlay(null); return }
        if (!activeOverlay) { event.preventDefault(); setActiveOverlay('store') }
      }

      if (event.code === 'KeyI' && !event.repeat) {
        if (activeOverlay === 'inventory') { setActiveOverlay(null); return }
        if (!activeOverlay) { event.preventDefault(); setActiveOverlay('inventory') }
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

      if (event.code === 'KeyJ' && !event.repeat) {
        if (activeOverlay === 'journal') { setActiveOverlay(null); return }
        if (!activeOverlay) { event.preventDefault(); setActiveOverlay('journal') }
      }

      if (event.code === 'Escape' && activeOverlay !== 'ticTacToe') {
        setActiveOverlay(null)
        setIsDebugMapOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeOverlay, nearShop, isSlotNearby, isFishingSpotNearby])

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
          <Game onShopNearby={setNearShop} isOverlayOpen={activeOverlay !== null} onSlotNearby={setIsSlotNearby} onPicnicTableNearby={handlePicnicTableNearby} onFishingSpotNearby={setIsFishingSpotNearby} onPositionChange={setPlayerPosition} />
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
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <KeyHint k="WASD" label="Move" />
                <KeyHint k="Right-click + drag" label="Camera" />
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <KeyHint k="B" label="Store" />
                <KeyHint k="I" label="Inventory" />
                <KeyHint k="L" label="Leaderboard" />
                <KeyHint k="M" label="Map" />
                <KeyHint k="J" label="Journal" />
              </div>
            </div>
          )}
          {!activeOverlay && (
            <div style={{
              position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
              zIndex: 900, display: 'flex', gap: 8,
            }}>
              {isFishingSpotNearby && <ActionButton label="Fish" keyLabel="F" onClick={() => setActiveOverlay('fishing')} />}
              {nearShop && <ActionButton label="Tackle shop" keyLabel="E" onClick={() => setActiveOverlay('fishingShop')} />}
              {isSlotNearby && <ActionButton label="Gamble" keyLabel="E" onClick={() => setActiveOverlay('slot')} />}
              {isPicnicTableNearby && <ActionButton label="Tic-Tac-Toe" keyLabel="E" onClick={() => setActiveOverlay('ticTacToe')} />}
            </div>
          )}
          {isDebugMapOpen && <DebugMap position={playerPosition} onClose={() => setIsDebugMapOpen(false)} />}
          {activeOverlay === 'fishingShop' && <FishingShop onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'store' && <StoreOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'inventory' && <InventoryOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'slot' && <SlotMachineOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'ticTacToe' && <TicTacToeOverlay onClose={closeTicTacToe} resumedMatch={resumedMatch} />}
          {activeOverlay === 'fishing' && <FishingOverlay equippedRodId={user.equippedRodId ?? null} onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'leaderboard' && <LeaderboardOverlay onClose={() => setActiveOverlay(null)} />}
          {activeOverlay === 'journal' && <JournalOverlay onClose={() => setActiveOverlay(null)} />}
        </section>
      </main>
    </PlayersProvider>
  )
}

export default GamePage