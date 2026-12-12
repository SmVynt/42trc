// All fish icons in the folder: "carp" -> image URL
const iconModules = import.meta.glob('../../../assets/icons/fish/*.png', { eager: true, import: 'default' }) as Record<string, string>

const iconByName: Record<string, string> = Object.fromEntries(
  Object.entries(iconModules).map(([path, url]) => [
    path.split('/').pop()!.replace('.png', '').replace('fish_', ''),
    url,
  ]),
)

// Icon URL for a fish name ("Carp") or item id ("fish_carp"); undefined if there is no icon
export const fishIconUrl = (nameOrItemId: string): string | undefined =>
  iconByName[nameOrItemId.toLowerCase().replace('fish_', '')]