import { useEffect, useRef, useState } from 'react'
import { fishingActive } from './FishingState'
import { http } from '../../../api/http'
import { tokenService } from '../../../storage/token.service'
import { fishIconUrl } from '../utils/fishIcons'

interface FishingOverlayProps {
  equippedRodId: number | null
  onClose: () => void
}

interface CaughtFish {
  id: number
  name: string
  speed: number
  escapeRate: number
  rarity: number
}

interface Rod {
  id: number
  name: string
  barHeight: number
  control: number
  catchRate: number
}

// Base handling — rod.control scales lift/gravity
const BASE_GRAVITY = 0.00012
const BASE_LIFT = 0.0002
const BITE_WINDOW_MS = 900
const RECAST_DELAY_MS = 800 // Space ignored this long after the result shows
 
const castAgainStyle: React.CSSProperties = {
  marginTop: 12, padding: '8px 18px', borderRadius: 8, border: 'none',
  background: '#4cd17a', color: '#0f2233', fontWeight: 700, cursor: 'pointer',
}

const centerStyle: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center', gap: 8, textAlign: 'center',
}

type Status = 'loading' | 'no-rod' | 'casting' | 'bite' | 'playing' | 'caught' | 'lost'

const FishingOverlay = ({ equippedRodId, onClose }: FishingOverlayProps) => {
  const token = tokenService.get()
  const [status, setStatus] = useState<Status>('loading')
  const [fish, setFish] = useState<CaughtFish | null>(null)
  const [weight, setWeight] = useState<number | null>(null)

  // Game state (refs — change every frame, no re-render)
  const barPos = useRef(0.5)
  const barVel = useRef(0)
  const fishPos = useRef(0.5)
  const fishTarget = useRef(0.5)
  const progress = useRef(0.4)
  const holding = useRef(false)
  const spaceConsumed = useRef(false)
  const raf = useRef<number>(0)

  // Values pulled from the chosen rod + cast fish
  const fishSpeed = useRef(0.4)
  const escapeRate = useRef(0.45)
  const barHeight = useRef(20)
  const gravity = useRef(BASE_GRAVITY)
  const lift = useRef(BASE_LIFT)
  const catchRate = useRef(0.35)

  const [render, setRender] = useState({ bar: 0.5, fish: 0.5, prog: 0.4 })
  const [biteLeft, setBiteLeft] = useState(1)
  const [record, setRecord] = useState<{ firstCatch: boolean; personalBest: boolean; previousBest?: number } | null>(null)

  // Each cast gets a number; responses from older casts are ignored
  const castSeq = useRef(0)

  const cast = () => {
    const seq = ++castSeq.current
    setFish(null); setWeight(null); setRecord(null); setBiteLeft(1)
    setStatus('loading')
    http<CaughtFish>('/api/fishing/cast', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((data) => {
        if (seq !== castSeq.current) return
        setFish(data)
        fishSpeed.current = data.speed
        escapeRate.current = data.escapeRate
        barPos.current = 0.5; barVel.current = 0
        fishPos.current = 0.5; progress.current = 0.4
        setStatus('casting')
      })
      .catch((e) => {
        if (seq !== castSeq.current) return
        console.error('cast failed:', e)
        setStatus('lost')
      })
  }

  useEffect(() => {
    fishingActive.current = true
    return () => { fishingActive.current = false }
  }, [])

  // On open: no rod -> stop; otherwise load rods, apply the equipped one, then cast
  useEffect(() => {
    if (equippedRodId == null) { setStatus('no-rod'); return }
 
    let cancelled = false
    fetch('/api/fishing/rods')
      .then((r) => r.json())
      .then((rods: Rod[]) => {
        if (cancelled) return
        const rod = rods.find((r) => r.id === equippedRodId)
        if (!rod) { setStatus('no-rod'); return }
 
        barHeight.current = rod.barHeight
        catchRate.current = rod.catchRate
        lift.current = BASE_LIFT * rod.control
        gravity.current = BASE_GRAVITY / rod.control
 
        cast()
      })
      .catch((e) => { if (!cancelled) { console.error('fishing failed:', e); setStatus('lost') } })
    return () => { cancelled = true; castSeq.current++ }
  }, [equippedRodId, token])

  // Casting: wait a random time, then the fish bites
  useEffect(() => {
    if (status !== 'casting') return
    const delay = 1500 + Math.random() * 2500 // 1.5–4s
    const t = setTimeout(() => setStatus('bite'), delay)
    return () => clearTimeout(t)
  }, [status])
 
  // Bite: player must press Space within the window, else it gets away
  // Bite: a countdown bar shrinks over the window; hit Space before it empties
  useEffect(() => {
    if (status !== 'bite') return

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        spaceConsumed.current = true
        holding.current = false
        barPos.current = 0.5; barVel.current = 0
        fishPos.current = 0.5; progress.current = 0.4
        setStatus('playing')
      }
    }
    window.addEventListener('keydown', onKey)

    const start = performance.now()
    let id = 0
    const tick = (now: number) => {
      const left = 1 - (now - start) / BITE_WINDOW_MS
      if (left <= 0) { setBiteLeft(0); setStatus('lost'); return }
      setBiteLeft(left)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)

    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(id) }
  }, [status])

  // Hold input: space or mouse
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (spaceConsumed.current) return // ignore pressed space from the bite window
        e.preventDefault(); holding.current = true
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') { holding.current = false; spaceConsumed.current = false }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  // Game loop — only while playing
  useEffect(() => {
    if (status !== 'playing') return

    let last = performance.now()
    let fishTimer = 0

    const loop = (now: number) => {
      const dt = now - last
      last = now

      // Bar: gravity down, holding up
      barVel.current += holding.current ? lift.current * dt : -gravity.current * dt
      barVel.current *= 0.92
      barPos.current += barVel.current
      if (barPos.current < 0) { barPos.current = 0; barVel.current = 0 }
      const maxPos = 1 - barHeight.current / 100
      if (barPos.current > maxPos) { barPos.current = maxPos; barVel.current = 0 }

      // Fish: new random target every ~1.2s
      fishTimer -= dt
      if (fishTimer <= 0) { fishTarget.current = Math.random(); fishTimer = 800 + Math.random() * 1200 }
      fishPos.current += (fishTarget.current - fishPos.current) * fishSpeed.current * (dt / 1000)

      // In zone?
      const barTop = barPos.current + barHeight.current / 100
      const inZone = fishPos.current >= barPos.current && fishPos.current <= barTop

      // Progress
      progress.current += (inZone ? catchRate.current : -escapeRate.current) * (dt / 1000)
      if (progress.current >= 1) { setStatus('caught'); return }
      if (progress.current <= 0) { setStatus('lost'); return }

      setRender({ bar: barPos.current, fish: fishPos.current, prog: progress.current })
      raf.current = requestAnimationFrame(loop)
    }

    raf.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf.current)
  }, [status])

  // Caught: tell the server to save the fish rolled on cast
  useEffect(() => {
    if (status !== 'caught' || !token) return
    
    http<{ catch: { weight: number }; firstCatch: boolean; personalBest: boolean; previousBest?: number }>('/api/fishing/catch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    .then((data) => {
      setRecord({ firstCatch: data.firstCatch, personalBest: data.personalBest, previousBest: data.previousBest })
      setWeight(data.catch.weight)
    })
    .catch((e) => { console.error('saving catch failed:', e); setStatus('lost') })
  }, [status, token])
  
  // Result screen: Space casts again (once the catch is saved)
  useEffect(() => {
    const ready = status === 'lost' || (status === 'caught' && weight != null)
    if (!ready) return

    const readyAt = performance.now() + RECAST_DELAY_MS
    
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      if (performance.now() < readyAt) return
      e.preventDefault()
      cast()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [status, weight])

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, display: 'flex',
        alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.55)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 380, height: 460, padding: 28, borderRadius: 14, boxSizing: 'border-box',
          display: 'flex', flexDirection: 'column',
          background: '#0f2233', color: '#e6f0f6', boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>🎣 Fishing</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#9db6c6', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>

        {status === 'loading' && (
          <div style={{ ...centerStyle, opacity: 0.7 }}>Loading…</div>
        )}

        {status === 'no-rod' && (
          <div style={{ ...centerStyle, opacity: 0.85 }}>
            Equip a rod in your inventory (I) first.
          </div>
        )}

        {status === 'casting' && (
          <div style={centerStyle}>
            <div style={{ fontSize: 48 }}>🎣</div>
            <p style={{ fontSize: 16, margin: 0, opacity: 0.8 }}>Waiting for a bite…</p>
          </div>
        )}
 
        {status === 'bite' && (
          <div style={{ ...centerStyle, gap: 16 }}>
            <p style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Press SPACE!</p>
            <div style={{ position: 'relative', width: '100%', height: 18, background: '#0a2e44', borderRadius: 9, overflow: 'hidden' }}>
              <div style={{
                position: 'absolute', top: 0, bottom: 0, left: 0,
                width: `${biteLeft * 100}%`,
                background: biteLeft > 0.35 ? '#4cd17a' : '#f45b5b',
              }} />
            </div>
          </div>
        )}

        {status === 'playing' && (
          <div style={centerStyle}>
            <div style={{ display: 'flex', gap: 12, height: 280 }}>
              <div
                onMouseDown={() => (holding.current = true)}
                onMouseUp={() => (holding.current = false)}
                onMouseLeave={() => (holding.current = false)}
                style={{
                  position: 'relative', width: 56, height: '100%',
                  background: '#0a2e44', borderRadius: 8, overflow: 'hidden', cursor: 'pointer',
                }}
              >
                <div style={{
                  position: 'absolute', left: 0, right: 0,
                  bottom: `${render.bar * 100}%`, height: `${barHeight.current}%`,
                  background: 'rgba(76, 209, 122, 0.35)', borderRadius: 6,
                  border: '2px solid #4cd17a',
                }} />
                <div style={{
                  position: 'absolute', left: '50%', transform: 'translate(-50%, 50%)',
                  bottom: `${render.fish * 100}%`, fontSize: 24, lineHeight: 1,
                }}>🐟</div>
              </div>

              <div style={{ position: 'relative', width: 14, height: '100%', background: '#0a2e44', borderRadius: 7, overflow: 'hidden' }}>
                <div style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0,
                  height: `${render.prog * 100}%`,
                  background: 'linear-gradient(to top, #f4c430, #4cd17a)',
                }} />
              </div>
            </div>
            <p style={{ marginTop: 14, fontSize: 13, opacity: 0.75, textAlign: 'center' }}>
              Hold <b>Space</b> (or the mouse) to keep the fish in the green zone
            </p>
          </div>
        )}

        {status === 'caught' && (
          <div style={centerStyle}>
            {fish && fishIconUrl(fish.name) && (
              <img src={fishIconUrl(fish.name)} alt={fish.name} style={{ width: 160, height: 160, objectFit: 'contain' }} />
            )}
            <p style={{ fontSize: 18, margin: 0 }}>
              Caught a {fish?.name}{weight != null && ` — ${weight.toFixed(2)} kg`}!
            </p>
            {record?.personalBest && (
              <p style={{ margin: 0, color: '#f4c430', fontWeight: 700 }}>
                New personal best!{' '}
                <span style={{ opacity: 0.7, fontWeight: 400 }}>(previous {record.previousBest?.toFixed(2)} kg)</span>
              </p>
            )}
            {record?.firstCatch && (
              <p style={{ margin: 0, color: '#4cd17a', fontWeight: 700 }}>First {fish?.name}!</p>
            )}
            <button
              onClick={cast}
              disabled={weight == null}
              style={{ ...castAgainStyle, opacity: weight == null ? 0.5 : 1, cursor: weight == null ? 'default' : 'pointer' }}
            >
              {weight == null ? 'Saving…' : 'Cast again'}
            </button>
          </div>
        )}
        {status === 'lost' && (
          <div style={centerStyle}>
            <div style={{ fontSize: 48, opacity: 0.4 }}>🎣</div>
            <p style={{ fontSize: 18, margin: 0 }}>Got away…</p>
            <button onClick={cast} style={castAgainStyle}>Cast again</button>
          </div>
        )}
      </div>
    </div>
  )
}

export default FishingOverlay