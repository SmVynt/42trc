import { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { authService } from '../../services/auth/auth.service'
import { inventoryService, type RodOffer } from '../../services/inventory/inventory.service'
import { tokenService } from '../../storage/token.service'
import type { InventoryItem } from '../../types/inventory'
import './FishingShop.css'

export default function FishingShop({ onClose }: { onClose: () => void }) {
  const { user, updateUser } = useAuth()
  const token = tokenService.get()
  const [selling, setSelling] = useState(false)
  const [rods, setRods] = useState<RodOffer[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    if (!token) return
    Promise.all([inventoryService.getRods(token), inventoryService.getItems(token, 'sellable')])
      .then(([offers, inventory]) => {
        if (!active) return
        setRods(offers)
        setItems(inventory)
      })
      .catch(error => { if (active) setMessage(error.message) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [token])

  if (!user || !token) return null
  const wallet = user.wallet ?? 0

  async function trade(action: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      setMessage(await action())
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Trade failed.')
    } finally {
      setBusy(false)
    }
  }

  const selectRod = (rod: RodOffer) => trade(async () => {
    const result = rod.owned
      ? await authService.equipRod(token, rod.id)
      : await inventoryService.buyRod(token, rod.id)
    updateUser(result.user)
    setRods(rods.map(r => r.id === rod.id ? { ...r, owned: true } : r))
    return `${rod.name} ${rod.owned ? 'equipped' : 'purchased and equipped'}.`
  })

  const sell = (row: InventoryItem, quantity: number) => trade(async () => {
    const result = await inventoryService.sell(token, row.id, quantity)
    updateUser({ ...user, wallet: result.wallet })
    setItems(items.map(i => i.id === row.id ? { ...i, quantity: result.remainingQuantity } : i)
      .filter(i => i.quantity > 0))
    return `Sold ${quantity} × ${row.item.name} for ${quantity * row.item.price} coins.`
  })

  return (
    <div className="tackle-backdrop">
      <section className="tackle" role="dialog" aria-modal="true" aria-label="Tackle shop">
        <header>
          <h2>Tackle shop</h2>
          <strong>{wallet} coins</strong>
          <button onClick={onClose} aria-label="Close shop">×</button>
        </header>
        <div className="tackle-tabs">
          <button aria-pressed={!selling} onClick={() => setSelling(false)}>Buy rods</button>
          <button aria-pressed={selling} onClick={() => setSelling(true)}>Sell items</button>
        </div>
        {!selling && rods.map(rod => {
          const equipped = user.equippedRodId === rod.id
          const expensive = !rod.owned && wallet < rod.price
          return (
            <article key={rod.id}>
              <div><b>{rod.name}</b>
                <small>Zone {rod.barHeight}% · Control {rod.control} · Catch {Math.round(rod.catchRate * 100)}%/s</small>
              </div>
              <button disabled={busy || equipped || expensive} onClick={() => selectRod(rod)}>
                {equipped ? 'Equipped' : rod.owned ? 'Equip' : expensive ? `${rod.price} coins · short ${rod.price - wallet}` : `Buy · ${rod.price}`}
              </button>
            </article>
          )
        })}
        {selling && items.map(row => (
          <article key={row.id}>
            <div><b>{row.item.name} × {row.quantity}</b><small>{row.item.price} coins each</small></div>
            <button disabled={busy} onClick={() => sell(row, 1)}>Sell 1</button>
            {row.quantity > 1 && <button disabled={busy} onClick={() => sell(row, row.quantity)}>
              Sell all · {row.quantity * row.item.price}
            </button>}
          </article>
        ))}
        <p role="status">{busy ? 'Please wait…' : message || (selling
          ? items.length ? 'Only tradable items are shown.' : 'No items to sell. Try fishing!'
          : 'New rods are equipped automatically.')}</p>
      </section>
    </div>
  )
}
