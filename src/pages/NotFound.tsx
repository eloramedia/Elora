import { Search } from 'lucide-react'
import Message from '../components/Message.tsx'

export default function NotFound() {
  return <Message icon={Search} title="Page not found" text="Use the menu to go somewhere else." />
}
