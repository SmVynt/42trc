import { useEffect, useState } from 'react'
import { http } from '../../api/http'
import { tokenService } from '../../storage/token.service'

// All fish icons in the folder: "carp" -> image URL
const iconModules = import.meta.glob('../../assets/icons/fish/*.png', { eager: true, import: 'default' }) as Record<string, string>
const iconByName: Record<string, string> = Object.fromEntries(
  Object.entries(iconModules).map(([path, url]) => [
    path.split('/').pop()!.replace('.png', '').replace('fish_', ''),
    url,
  ]),
)

interface JournalEntry {
  id: number
  name: string
  rarity: number
  minWeight: number
  maxWeight: number
  caught: number
  biggest: number
}

interface JournalOverlayProps {
  onClose: () => void
}

// Label + color from the catch chance (in percent)
const rarityLabel = (chance: number) => {
  if (chance >= 30) return { text: 'Common', color: '#9db6c6' }
  if (chance >= 15) return { text: 'Uncommon', color: '#4cd17a' }
  if (chance >= 6) return { text: 'Rare', color: '#5fa8f4' }
  return { text: 'Legendary', color: '#f4c430' }
}

const JournalOverlay = ({ onClose }: JournalOverlayProps) => {
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)

  useEffect(() => {
    http<{ journal: JournalEntry[] }>('/api/fishing/journal', {
      headers: { Authorization: `Bearer ${tokenService.get()}` },
    })
      .then((data) => {
        setEntries(data.journal)
        setSelectedId(data.journal[0]?.id ?? null)
      })
      .catch((e) => console.error('loading journal failed:', e))
  }, [])

  const totalRarity = entries.reduce((sum, f) => sum + f.rarity, 0)
  const chanceOf = (f: JournalEntry) => (totalRarity ? (f.rarity / totalRarity) * 100 : 0)
  const isKnown = (f: JournalEntry) => f.caught > 0
  const iconOf = (f: JournalEntry) => iconByName[f.name.toLowerCase()]
  const selected = entries.find((f) => f.id === selectedId) ?? null

  const iconStyle = (f: JournalEntry): React.CSSProperties => ({
    width: '100%', height: '100%', objectFit: 'contain',
    filter: isKnown(f) ? 'none' : 'brightness(0)',
    opacity: isKnown(f) ? 1 : 0.55,
  })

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
          width: 640, height: 460, padding: 28, borderRadius: 14, boxSizing: 'border-box',
          display: 'flex', flexDirection: 'column',
          background: '#0f2233', color: '#e6f0f6', boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Fish Journal</h2>
          <span style={{ fontSize: 13, opacity: 0.7 }}>
            {entries.filter(isKnown).length} / {entries.length} discovered
          </span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#9db6c6', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>

        <div style={{ flex: 1, display: 'flex', gap: 20, minHeight: 0 }}>
          {/* Grid of all species, most common first */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(3, 88px)', gridAutoRows: 88,
            gap: 10, alignContent: 'start', overflowY: 'auto',
          }}>
            {entries.map((f) => (
              <button
                key={f.id}
                onClick={() => setSelectedId(f.id)}
                style={{
                  background: '#0a2e44', borderRadius: 10, cursor: 'pointer', padding: 8,
                  border: f.id === selectedId ? '2px solid #4cd17a' : '2px solid transparent',
                }}
              >
                <img src={iconOf(f)} alt={isKnown(f) ? f.name : 'Unknown fish'} style={iconStyle(f)} />
              </button>
            ))}
          </div>

          {/* Details of the selected species */}
          <div style={{
            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', gap: 10, textAlign: 'center',
            background: '#0a2e44', borderRadius: 12, padding: 20,
          }}>
            {selected && (
              <>
                <div style={{ width: 180, height: 180 }}>
                  <img src={iconOf(selected)} alt={isKnown(selected) ? selected.name : 'Unknown fish'} style={iconStyle(selected)} />
                </div>

                {isKnown(selected) ? (
                  <>
                    <p style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{selected.name}</p>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: rarityLabel(chanceOf(selected)).color }}>
                      {rarityLabel(chanceOf(selected)).text} · {chanceOf(selected).toFixed(0)}% chance
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: '4px 16px', fontSize: 14, marginTop: 6 }}>
                      <span style={{ opacity: 0.7, textAlign: 'right' }}>Caught</span>
                      <span style={{ textAlign: 'left' }}>{selected.caught}×</span>
                      <span style={{ opacity: 0.7, textAlign: 'right' }}>Biggest</span>
                      <span style={{ textAlign: 'left' }}>{selected.biggest.toFixed(2)} kg</span>
                      <span style={{ opacity: 0.7, textAlign: 'right' }}>Weight</span>
                      <span style={{ textAlign: 'left' }}>{selected.minWeight}–{selected.maxWeight} kg</span>
                    </div>
                  </>
                ) : (
                  <>
                    <p style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>???</p>
                    <p style={{ margin: 0, fontSize: 14, opacity: 0.7 }}>Not caught yet</p>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default JournalOverlay