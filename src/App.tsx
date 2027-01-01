import { Lock } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout.tsx'
import Message from './components/Message.tsx'
import { Button, ErrorBox, Loading } from './components/ui.tsx'
import { AuthProvider, useAuth } from './lib/auth.tsx'
import { canOpen, menu } from './lib/menu.ts'
import { emailLink } from './lib/supabase.ts'
import Account from './pages/Account.tsx'
import ChartsLink from './pages/ChartsLink.tsx'
import ActivityLog from './pages/ActivityLog.tsx'
import Admin from './pages/Admin.tsx'
import Backup from './pages/Backup.tsx'
import ClientDetail from './pages/ClientDetail.tsx'
import Clients from './pages/Clients.tsx'
import CreateReport from './pages/CreateReport.tsx'
import Dashboard from './pages/Dashboard.tsx'
import Deleted from './pages/Deleted.tsx'
import Entries from './pages/Entries.tsx'
import EventDetail from './pages/EventDetail.tsx'
import ImportCsv from './pages/ImportCsv.tsx'
import GetStarted from './pages/GetStarted.tsx'
import GoogleSheet from './pages/GoogleSheet.tsx'
import Install from './pages/Install.tsx'
import Login from './pages/Login.tsx'
import More from './pages/More.tsx'
import NoAccess from './pages/NoAccess.tsx'
import NotFound from './pages/NotFound.tsx'
import Notifications from './pages/Notifications.tsx'
import Profit from './pages/Profit.tsx'
import Reports from './pages/Reports.tsx'
import SharedCharts from './pages/SharedCharts.tsx'
import SetPassword from './pages/SetPassword.tsx'
import TablePage from './pages/TablePage.tsx'
import TeamPay from './pages/TeamPay.tsx'
import WeeklyReport from './pages/WeeklyReport.tsx'
import Welcome from './pages/Welcome.tsx'

// Loaded only when opened, because most of the team never does.
const People = lazy(() => import('./pages/People.tsx'))
const PersonDetail = lazy(() => import('./pages/PersonDetail.tsx'))
const PeopleImport = lazy(() => import('./pages/PeopleImport.tsx'))
const PeopleAccess = lazy(() => import('./pages/PeopleAccess.tsx'))

/** Lets in only people who are signed in, have set a password and are switched on. */
function SignedIn() {
  const { user, profile, needsPassword, error, retry } = useAuth()
  const { pathname, search } = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />
  if (needsPassword) return <Navigate to="/set-password" replace />
  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-5">
        <ErrorBox>{error}</ErrorBox>
        <Button onClick={retry}>Try again</Button>
      </main>
    )
  }
  if (!profile?.active) return <NoAccess />
  if (!profile.full_name?.trim()) return <Welcome />
  return <Layout profile={profile} />
}

/** Keeps a page to the roles that the menu shows it to. */
function Only({ path, children }: { path: string; children: ReactNode }) {
  const { profile } = useAuth()
  const item = menu.find((entry) => entry.path === path)
  if (!profile || !item || !canOpen(item, profile)) {
    return <Message icon={Lock} title="You don't have access to this page." text="Use the menu to go somewhere else." />
  }
  return children
}

function Pages() {
  const { loading } = useAuth()
  const { pathname } = useLocation()
  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Loading />
      </main>
    )
  }
  // If Supabase does not know the address a link should return to, it uses the home page instead.
  if (emailLink && pathname !== '/set-password' && window.location.hash.includes('token_hash=')) {
    return <Navigate to={`/set-password${window.location.hash}`} replace />
  }
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/set-password" element={<SetPassword />} />
      <Route path="/charts" element={<SharedCharts />} />
      <Route element={<SignedIn />}>
        <Route index element={<Dashboard />} />
        <Route path="/entries" element={<Entries />} />
        <Route path="/entries/:table" element={<TablePage />} />
        <Route path="/get-started" element={<GetStarted />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route
          path="/deleted"
          element={
            <Only path="/deleted">
              <Deleted />
            </Only>
          }
        />
        <Route path="/admin/backup" element={<Backup />} />
        <Route path="/reports" element={<Reports />} />
        <Route
          path="/create-report"
          element={
            <Only path="/create-report">
              <CreateReport />
            </Only>
          }
        />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/team" element={<TeamPay />} />
        <Route
          path="/profit"
          element={
            <Only path="/profit">
              <Profit />
            </Only>
          }
        />
        <Route
          path="/clients"
          element={
            <Only path="/clients">
              <Clients />
            </Only>
          }
        />
        <Route
          path="/clients/:id"
          element={
            <Only path="/clients">
              <ClientDetail />
            </Only>
          }
        />
        <Route
          path="/import"
          element={
            <Only path="/import">
              <ImportCsv />
            </Only>
          }
        />
        <Route
          path="/admin"
          element={
            <Only path="/admin">
              <Admin />
            </Only>
          }
        />
        <Route
          path="/admin/activity"
          element={
            <Only path="/admin">
              <ActivityLog />
            </Only>
          }
        />
        <Route
          path="/admin/weekly-report"
          element={
            <Only path="/admin">
              <WeeklyReport />
            </Only>
          }
        />
        <Route
          path="/admin/charts-link"
          element={
            <Only path="/admin">
              <ChartsLink />
            </Only>
          }
        />
        <Route
          path="/admin/google-sheet"
          element={
            <Only path="/admin">
              <GoogleSheet kind="finance" />
            </Only>
          }
        />
        <Route
          path="/people"
          element={
            <Only path="/people">
              <Suspense fallback={<Loading />}>
                <People />
              </Suspense>
            </Only>
          }
        />
        <Route
          path="/people/import"
          element={
            <Only path="/people">
              <Suspense fallback={<Loading />}>
                <PeopleImport />
              </Suspense>
            </Only>
          }
        />
        <Route
          path="/people/access"
          element={
            <Only path="/admin">
              <Suspense fallback={<Loading />}>
                <PeopleAccess />
              </Suspense>
            </Only>
          }
        />
        <Route
          path="/people/google-sheet"
          element={
            <Only path="/admin">
              <GoogleSheet kind="people" />
            </Only>
          }
        />
        <Route
          path="/people/:id"
          element={
            <Only path="/people">
              <Suspense fallback={<Loading />}>
                <PersonDetail />
              </Suspense>
            </Only>
          }
        />
        <Route path="/account" element={<Account />} />
        <Route path="/install" element={<Install />} />
        <Route path="/more" element={<More />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Pages />
      </AuthProvider>
    </BrowserRouter>
  )
}
