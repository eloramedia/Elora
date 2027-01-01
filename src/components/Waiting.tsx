import { Button, ErrorBox, Loading } from './ui.tsx'

/** What a page shows until its data is there. */
export default function Waiting({ error, retry }: { error: string | null; retry: () => void }) {
  if (!error) return <Loading />
  return (
    <div className="space-y-4">
      <ErrorBox>{error}</ErrorBox>
      <Button variant="secondary" onClick={retry}>
        Try again
      </Button>
    </div>
  )
}
