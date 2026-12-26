import {
  Bot,
  BotMessageSquare,
  CircleCheck,
  CreditCard,
  KeyRound,
  ReceiptText,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { ActivityType } from '../../activity/data'

const icons: Record<ActivityType, LucideIcon> = {
  'Agent completed': CircleCheck,
  'Transaction confirmed': CircleCheck,
  'Agent hired': Bot,
  'AI interaction': BotMessageSquare,
  'Wallet connected': Wallet,
  'Agent started': Bot,
  'Payment sent': CreditCard,
  'Payment pending': CreditCard,
  'Permission changed': KeyRound,
  'Checkout opened': ReceiptText,
  'Device paired': KeyRound,
  'Device revoked': KeyRound,
}

export default function ActivityIcon({ type }: { type: ActivityType }) {
  const Icon = icons[type]
  return <Icon size={18} aria-hidden="true" />
}
