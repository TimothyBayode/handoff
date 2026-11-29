import { Avatar, Style } from '@dicebear/core'
import cameo from '@dicebear/styles/cameo.json' with { type: 'json' }

const style = new Style(cameo)
const backgroundColors = ['#dbeafe', '#dcfce7', '#fef3c7', '#ede9fe', '#fce7f3', '#cffafe']
const guestId = 'preview-guest'

// Use a stable person ID in every role so name changes don't reset the avatar.
export function personAvatarUrl(personId: string) {
  return new Avatar(style, {
    seed: personId,
    size: 128,
    backgroundColor: backgroundColors,
    ...(personId === guestId ? { shapeVariant: 'round' as const } : {}),
  }).toDataUri()
}

export const guestAvatarUrl = personAvatarUrl(guestId)
