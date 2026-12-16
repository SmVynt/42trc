import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { gamblingService } from '../../services/gambling/gambling.service'
import type { SlotMachineResponse } from '../../types/gambling'
import './SlotMachineOverlay.css'

const icons = ['🌴', '🍍', '🐚', '🔔', '💎']
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function Reels({ round, busy }: { round: SlotMachineResponse | null, busy: boolean }) {
  const symbols = round?.symbols ?? ['🌴', '🍍', '💎']
  return <div className="reels" aria-hidden>
    {symbols.map((symbol, i) => {
      const start = icons.indexOf(symbol)
      const match = !busy && symbols.some((s, j) => j !== i && symbol === s)
      return <div className={match ? 'drum match' : 'drum'} key={i}>
        <div className={busy ? (round ? 'landing' : 'rolling') : ''}>
          {Array.from({ length: 10 }, (_, j) => (
            <span key={j} style={{ transform: `rotateX(${j * 36}deg) translateZ(var(--radius))` }}>
              {icons[(start + j) % icons.length]}
            </span>
          ))}
        </div>
      </div>
    })}
  </div>
}

export default function SlotMachineOverlay({ onClose }: { onClose: () => void }) {
  const { user, updateUser } = useAuth()
  const wallet = user?.wallet ?? 0
  const [bet, setBet] = useState(Math.min(10, wallet) || 1)
  const [round, setRound] = useState<SlotMachineResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const result = busy ? null : round
  const won = result && result.multiplier > 1
  const invalid = !Number.isSafeInteger(bet) || bet < 1 || bet > wallet

  const spinButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable ||
          target.closest('input, textarea, select, [role="textbox"]'))) return
      event.preventDefault()
      if (!event.repeat) spinButton.current?.click()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  async function play() {
    if (!user || busy || invalid) return
    setBusy(true)
    setRound(null)
    setError('')
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = performance.now()
      const response = await gamblingService.playSlotMachine(bet)
      updateUser({ ...user, wallet: response.wallet })
      if (!reduced) await wait(Math.max(0, 850 - (performance.now() - start)))
      setRound(response)
      if (!reduced) await wait(1400)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Round failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="arcade-overlay" role="dialog" aria-modal="true" aria-label="Lucky Reels">
      <section className={won ? 'arcade won' : 'arcade'}>
        <button className="arcade-close" aria-label="Close slot machine" onClick={onClose}>×</button>
        <header><h2>Lucky Reels</h2></header>
        <div className="odds">
          {icons.map((icon, i) =>
            <span key={icon}>{icon} {[2,3,4,8,20][i]}×</span>)}
        </div>
        <Reels busy={busy} round={round} />
        <div className="payout" role="status">
          {result && <span className="arcade-sr">{result.symbols.join(' ')}</span>}
          {error || (busy ? 'Spinning…' :
            !result ? 'Triple pays above · Pair returns bet' :
            won ? <strong>WIN · {result.winAmount} coins</strong> :
            result.winAmount ? 'Pair · Bet returned' : 'No match')}
        </div>
        {won && <div aria-hidden className="shower">{Array.from({ length: 18 }, (_, i) =>
          <i key={i} style={{ left: (i * 37 % 97) + '%', animationDelay: (i % 7) * .09 + 's' }} />)}</div>}
        <div className="arcade-deck">
          <div>Wallet<b>{busy ? "…" : wallet}</b></div>
          <div>Bet
            <div className="stake">
              <button aria-label="Decrease bet" disabled={busy || bet <= 1} onClick={() => setBet(bet - 1)}>−</button>
              <input aria-label="Bet per round" type="number" disabled={busy} min={1} max={wallet} value={bet || ''}
                onChange={e => setBet(Number(e.target.value))} />
              <button aria-label="Increase bet" disabled={busy || bet >= wallet} onClick={() => setBet(bet + 1)}>+</button>
            </div>
          </div>
          <button ref={spinButton} className="play" disabled={busy || invalid} onClick={play}
            aria-keyshortcuts="Space">
            Spin <kbd>Space</kbd>
          </button>
        </div>
        {invalid && !busy && <small>{wallet ? 'Enter a whole bet from 1 to ' + wallet : 'No coins left'}</small>}
      </section>
    </div>
  )
}
