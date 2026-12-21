import { Avatar, Style } from '@dicebear/core'
import bottts from '@dicebear/styles/bottts.json' with { type: 'json' }

const avatarStyle = new Style(bottts)
const avatarBackgrounds = [
  '#dbeafe', '#dcfce7', '#fef3c7', '#ede9fe', '#fce7f3', '#cffafe',
]
const cache = new Map<string, string>()

export function agentAvatarUrl(title: string) {
  const cached = cache.get(title)
  if (cached) return cached
  const url = new Avatar(avatarStyle, {
    seed: title,
    size: 128,
    scale: 0.9,
    backgroundColor: avatarBackgrounds,
  }).toDataUri()
  cache.set(title, url)
  return url
}
