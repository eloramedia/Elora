import { Hourglass } from 'lucide-react'
import Message from '../components/Message.tsx'

/** Temporary. Each later stage replaces one of these with the real page. */
export default function ComingLater({ title, stage }: { title: string; stage: number }) {
  return <Message icon={Hourglass} title={title} text={`This page is built in stage ${stage}.`} />
}
