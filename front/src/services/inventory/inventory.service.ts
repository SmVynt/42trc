import { http } from '../../api/http'
import type { InventoryItem, InventoryTab } from '../../types/inventory'
import type { User } from '../../types/user'

export type RodOffer = {
  id: number
  name: string
  barHeight: number
  control: number
  catchRate: number
  price: number
  owned: boolean
}

type RawInventoryItem = Record<string, any>

const normalizeInventoryItem = (raw: RawInventoryItem): InventoryItem => {
  const item = raw.item ?? raw.Item ?? {}

  return {
    id: raw.id ?? raw.ID,
    itemId: raw.itemId ?? raw.ItemID ?? item.id ?? item.ID,
    quantity: raw.quantity ?? raw.Quantity ?? 1,
    isEquipped: raw.isEquipped ?? raw.IsEquipped ?? false,
    item: {
      id: item.id ?? item.ID,
      name: item.name ?? item.Name ?? 'Unknown item',
      category: item.category ?? item.Category ?? 'Misc',
      price: item.price ?? item.Price ?? 0,
      description: item.description ?? item.Description,
      image: item.image ?? item.Image,
      rarity: item.rarity ?? item.Rarity,
    },
  }
}

export const inventoryService = {
  getRods(token: string) {
    return http<RodOffer[]>('/api/fishing/shop', {
      headers: { Authorization: `Bearer ${token}` },
    })
  },

  buyRod(token: string, rodId: number) {
    return http<{ user: User }>('/api/fishing/buy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rodId }),
    })
  },

  sell(token: string, inventoryId: number, quantity: number) {
    return http<{ wallet: number; remainingQuantity: number }>('/api/v1/inventory/sell', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ inventory_id: inventoryId, quantity }),
    })
  },

  async getItems(token: string, tab: InventoryTab): Promise<InventoryItem[]> {
    const response = await http<{ inventory: RawInventoryItem[] }>(`/api/v1/inventory?tab=${tab}`, {
      headers: { Authorization: `Bearer ${token}` },
    })

    return (response.inventory ?? []).map(normalizeInventoryItem)
  },

  async equipItem(token: string, itemId: string, category: string): Promise<{ user: User; message: string }> {
    return http<{ user: User; message: string }>('/api/users/me/equip-item', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ itemId, category }),
    })
  },
}
