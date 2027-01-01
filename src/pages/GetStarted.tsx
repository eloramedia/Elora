import Guide from '../components/Guide.tsx'
import { PageHeader } from '../components/ui.tsx'

export default function GetStarted() {
  return (
    <>
      <PageHeader title="Get started" subtitle="The easiest order to fill in the app" />
      <Guide />
    </>
  )
}
