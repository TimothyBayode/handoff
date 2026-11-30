import { Avatar, Style } from '@dicebear/core'
import bottts from '@dicebear/styles/bottts.json' with { type: 'json' }

const avatarStyle = new Style(bottts)
const avatarBackgrounds = [
  '#dbeafe', '#dcfce7', '#fef3c7', '#ede9fe', '#fce7f3', '#cffafe',
]

export function agentAvatarUrl(title: string) {
  return new Avatar(avatarStyle, {
    seed: title,
    size: 128,
    scale: 0.9,
    backgroundColor: avatarBackgrounds,
  }).toDataUri()
}
