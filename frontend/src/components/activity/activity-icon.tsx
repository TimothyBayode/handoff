import {
  Bot,
  BotMessageSquare,
  CircleCheck,
  CircleX,
  CreditCard,
  FileCheck2,
  KeyRound,
  ReceiptText,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { ActivityType } from '../../activity/data'

const icons: Record<ActivityType, LucideIcon> = {
  'Job credit added': KeyRound,
  'Transaction confirmed': CircleCheck,
  'Hosted job started': Bot,
  'Hosted job completed': CircleCheck,
  'Hosted job failed': CircleX,
  'Drafts ready': Sparkles,
  'Drafts approved': FileCheck2,
  'AI interaction': BotMessageSquare,
  'Wallet connected': Wallet,
  'Payment sent': CreditCard,
  'Payment pending': CreditCard,
  'Checkout opened': ReceiptText,
}

export default function ActivityIcon({ type }: { type: ActivityType }) {
  const Icon = icons[type] ?? Bot
  return <Icon size={18} aria-hidden="true" />
}
