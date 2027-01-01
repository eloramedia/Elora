import type { ReactNode } from 'react'

interface AuthScreenProps {
  title: string
  /** Used in the card on computers, where the app's name is shown beside it. */
  cardTitle?: string
  subtitle?: string
  /** Shown above everything else, such as the offer to install the app. */
  top?: ReactNode
  children: ReactNode
}

function Shape({ className }: { className: string }) {
  return <div className={`absolute rounded-full ${className}`} />
}

function Shapes() {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {['left-11', 'left-1/2', 'left-[89%] lg:hidden', 'left-1/3 hidden lg:block'].map((place) => (
        <div key={place} className={`absolute inset-y-0 w-px bg-blue-100 dark:bg-blue-950 ${place}`} />
      ))}
      <Shape className="-top-30 -left-24 size-75 bg-[#ffb9bb] lg:-top-48 lg:-left-44 lg:size-140 dark:bg-brand-950" />
      <Shape className="top-31 -right-24 size-62 bg-blue-200 lg:top-auto lg:right-auto lg:-bottom-20 lg:left-[23%] lg:size-130 dark:bg-blue-900" />
      <Shape className="top-12 right-8 size-16 border-11 border-blue-600 lg:top-22 lg:right-auto lg:left-[33%] lg:size-48 lg:border-30" />
      <Shape className="top-51 left-10 size-4.5 bg-brand-600 lg:top-[52%] lg:left-[12%] lg:size-21" />
    </div>
  )
}

/** The frame for logging in, setting a password and the "no access" message. */
export default function AuthScreen({ title, cardTitle = title, subtitle, top, children }: AuthScreenProps) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden lg:grid lg:grid-cols-2">
      <Shapes />
      {top && (
        <div className="relative z-10 w-full px-4 pt-4 empty:hidden sm:mx-auto sm:max-w-md lg:absolute lg:top-5 lg:right-5 lg:mx-0 lg:p-0">
          {top}
        </div>
      )}
      <div className="relative flex w-full flex-1 flex-col gap-4 px-6 pt-11 sm:mx-auto sm:max-w-md lg:max-w-none lg:justify-between lg:p-16">
        <img
          src="/favicon.svg"
          alt="Elora Media Tracker logo"
          width="128"
          height="128"
          className="size-24 lg:size-32"
        />
        <div className={`flex-1 lg:hidden ${top ? 'min-h-4' : 'min-h-24'}`} />
        <h1 className="max-w-80 text-4xl leading-none font-bold tracking-tight lg:hidden">{title}</h1>
        {subtitle && <p className="text-muted lg:hidden dark:text-blue-200">{subtitle}</p>}
        <p aria-hidden className="hidden text-7xl leading-none font-bold tracking-tight lg:block">
          Elora Media
          <br />
          Tracker
        </p>
      </div>
      <main className="relative w-full px-4 pt-5 pb-7 sm:mx-auto sm:max-w-md lg:flex lg:max-w-none lg:items-center lg:justify-center">
        <div className="animate-rise space-y-5 rounded-4xl bg-white p-6 shadow-soft lg:w-full lg:max-w-108 lg:p-9 dark:bg-navy-dark dark:ring-1 dark:ring-blue-900">
          <div className="hidden space-y-2 lg:block">
            <h1 className="text-3xl font-bold tracking-tight">{cardTitle}</h1>
            {subtitle && <p className="text-muted dark:text-blue-200">{subtitle}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
