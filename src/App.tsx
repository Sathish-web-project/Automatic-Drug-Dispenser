import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  CalendarCheck2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Cpu,
  ExternalLink,
  FileText,
  HeartHandshake,
  HeartPulse,
  History,
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Pill,
  Settings,
  ShieldAlert,
  User,
  Users,
  X,
} from 'lucide-react'
import { api, type AuthUser } from './api'
import { AuthPage, Logo, PublicPage } from './Platform'
import AdminDashboard from './pages/admin/AdminDashboard'
import ClientManagement from './pages/admin/ClientManagement'
import PatientManagement from './pages/admin/PatientManagement'
import MedicalReportsPage from './pages/admin/MedicalReportsPage'
import MedicineManagement from './pages/admin/MedicineManagement'
import MedicineScheduling from './pages/admin/MedicineScheduling'
import HardwareManagement from './pages/admin/HardwareManagement'
import CaregiverManagement from './pages/admin/CaregiverManagement'
import InquiriesPage from './pages/admin/InquiriesPage'
import ReportsAnalyticsPage from './pages/admin/ReportsAnalyticsPage'
import ClientDashboard from './pages/client/ClientDashboard'
import ClientHardwarePage from './pages/client/ClientHardwarePage'
import MyPatientsPage from './pages/client/MyPatientsPage'
import AdminEmergencyAlertsPage from './pages/admin/AdminEmergencyAlertsPage'
import ClientMissedAlertsPage from './pages/client/ClientMissedAlertsPage'
import PatientMonitoringPage from './pages/PatientMonitoringPage'
import CollectionHistoryPage from './pages/CollectionHistoryPage'
import NotificationsPage from './pages/NotificationsPage'
import ProfileSettingsPage from './pages/ProfileSettingsPage'
import CalendarHubPage from './pages/CalendarHubPage'
import { button } from './ui'

const ADMIN_NAV = [
  ['Dashboard', LayoutDashboard],
  ['Client Management', Building2],
  ['Patient Management', Users],
  ['Caregiver Management', HeartHandshake],
  ['Medical Reports', FileText],
  ['Medicine Management', Pill],
  ['Medicine Scheduling', CalendarDays],
  ['3D Hardware Management', Cpu],
  ['Patient Monitoring', Activity],
  ['Medicine Collection History', History],
  ['Emergency Alerts', BellRing],
  ['Notifications', Bell],
  ['Inquiries', Inbox],
  ['Reports & Analytics', BarChart3],
  ['Settings', Settings],
] as const

const CLIENT_NAV = [
  ['Dashboard', LayoutDashboard],
  ['My Patients', Users],
  ['Calendar', CalendarCheck2],
  ['3D Hardware Design', Cpu],
  ['Patient Monitoring', Activity],
  ['Medicine Collection History', History],
  ['Missed Dose Alerts', BellRing],
  ['Notifications', Bell],
  ['Reports', BarChart3],
  ['Profile', User],
] as const

const adminNames = new Set<string>(ADMIN_NAV.map(([n]) => n))
const clientNames = new Set<string>(CLIENT_NAV.map(([n]) => n))
const allProtected = new Set<string>([...adminNames, ...clientNames])
const publicPages = ['Home', 'Login']
const slug = (s: string) => s.toLowerCase().replaceAll(' ', '-').replaceAll('&', 'and')

function parseRoute(): { page: string; patientId: string | null; explicitPublic: boolean } {
  // Support both hash routes (#caregiver-management, #/admin/caregiver-management)
  // and direct path URLs (/admin/caregiver-management)
  const rawHash = location.hash.replace(/^#\/?/, '').trim()
  const rawPath = location.pathname.replace(/^\/+|\/+$/g, '').trim()
  const source = rawHash || rawPath
  if (!source) return { page: 'Home', patientId: null, explicitPublic: true }

  const parts = source
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
  // Strip optional leading "admin" or "client" prefix (e.g. /admin/caregiver-management)
  if (parts.length > 1 && (parts[0].toLowerCase() === 'admin' || parts[0].toLowerCase() === 'client')) {
    parts.shift()
  }

  const pageSlug = (parts[0] || '').toLowerCase()
  const param = parts[1]

  if (!pageSlug || pageSlug === 'home') {
    return { page: 'Home', patientId: null, explicitPublic: true }
  }
  const publicMatch = publicPages.find((p) => slug(p) === pageSlug)
  if (publicMatch) {
    return { page: publicMatch, patientId: null, explicitPublic: publicMatch === 'Home' }
  }

  const match = [...allProtected].find((p) => slug(p) === pageSlug)
  if (!match) {
    return { page: 'Home', patientId: null, explicitPublic: false }
  }
  return {
    page: match,
    patientId: match === 'Patient Monitoring' && param ? decodeURIComponent(param) : null,
    explicitPublic: false,
  }
}

export default function App() {
  const initial = parseRoute()
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [loginPortal, setLoginPortal] = useState<'ADMIN' | 'CLIENT'>('CLIENT')
  const [accessNotice, setAccessNotice] = useState('')
  const [liveToast, setLiveToast] = useState<{ message: string; kind: 'alert' | 'inquiry' } | null>(null)

  const [page, setPage] = useState(initial.page)
  const [activePatientId, setActivePatientId] = useState<string | null>(initial.patientId)
  const [refreshToken, setRefreshToken] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadInquiryCount, setUnreadInquiryCount] = useState(0)
  const [activeAlertCount, setActiveAlertCount] = useState(0)

  const [mobile, setMobile] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const panel = useRef<HTMLDialogElement>(null)
  const menuBtn = useRef<HTMLButtonElement>(null)
  const lastProgrammaticHashRef = useRef<string | null>(null)

  const isAdmin = authUser?.role === 'ADMIN'

  const go = useCallback((nextPage: string, param?: string) => {
    let targetHash = slug(nextPage)
    if (nextPage === 'Login' && (param === 'ADMIN' || param === 'CLIENT')) {
      setLoginPortal(param)
      targetHash = 'login'
    } else if (nextPage === 'Patient Monitoring' && param) {
      setActivePatientId(param)
      targetHash = `patient-monitoring/${encodeURIComponent(param)}`
    }
    lastProgrammaticHashRef.current = `#${targetHash}`
    if (location.hash !== `#${targetHash}`) {
      location.hash = targetHash
    }
    setPage(nextPage)
    setMobile(false)
    setProfileOpen(false)
    window.scrollTo({ top: 0 })
  }, [])

  const openPatient = useCallback((patientId: string) => {
    const targetHash = `patient-monitoring/${encodeURIComponent(patientId)}`
    setActivePatientId(patientId)
    lastProgrammaticHashRef.current = `#${targetHash}`
    if (location.hash !== `#${targetHash}`) {
      location.hash = targetHash
    }
    setPage('Patient Monitoring')
    setMobile(false)
    setProfileOpen(false)
    window.scrollTo({ top: 0 })
  }, [])

  // Hydrate authenticated session from secure HTTP-only cookie
  useEffect(() => {
    let mounted = true
    api
      .me()
      .then(({ user }) => {
        if (mounted) setAuthUser(user)
      })
      .catch(() => {
        if (mounted) setAuthUser(null)
      })
      .finally(() => {
        if (mounted) setAuthLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  // Hash / history navigation listener (ignores self-triggered hash writes so HMR closures never bounce pages to Home)
  useEffect(() => {
    const onHash = () => {
      if (lastProgrammaticHashRef.current && location.hash === lastProgrammaticHashRef.current) {
        lastProgrammaticHashRef.current = null
        return
      }
      lastProgrammaticHashRef.current = null
      const parsed = parseRoute()
      // Only allow bouncing to Home when explicitly requested (#home or empty root), never on unknown/unmatched hashes while authenticated
      if (!parsed.explicitPublic && parsed.page === 'Home' && authUser) {
        setPage('Dashboard')
        return
      }
      setPage(parsed.page)
      if (parsed.patientId) setActivePatientId(parsed.patientId)
      setMobile(false)
      setProfileOpen(false)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [authUser])

  // Load badge counts when authenticated
  const loadBadges = useCallback(async () => {
    if (!authUser) return
    try {
      const [nRes, aRes] = await Promise.all([api.listNotifications(), api.listAlerts()])
      setUnreadCount(nRes.notifications.filter((n) => !n.is_read).length)
      setActiveAlertCount(aRes.alerts.filter((a) => a.alert_status !== 'RESOLVED').length)
      if (authUser.role === 'ADMIN') {
        const iRes = await api.listInquiries({ page: 1, limit: 1 })
        setUnreadInquiryCount(iRes.counts.unreadCount)
      } else {
        setUnreadInquiryCount(0)
      }
    } catch {
      // ignore transient errors
    }
  }, [authUser])

  useEffect(() => {
    void loadBadges()
  }, [loadBadges, refreshToken])

  // Real-time Server-Sent Events stream scoped strictly to this user/role
  useEffect(() => {
    if (!authUser) return
    const es = new EventSource('/api/events/stream', { withCredentials: true })
    const bump = () => setRefreshToken((n) => n + 1)

    es.addEventListener('patient:state', bump)
    es.addEventListener('alert:updated', bump)
    es.addEventListener('alert:created', (e) => {
      bump()
      try {
        const data = JSON.parse((e as MessageEvent).data)
        setLiveToast({
          message: `URGENT: Missed medicine alert for ${data?.alert?.patient_name || 'a patient'}!`,
          kind: 'alert',
        })
        setTimeout(() => setLiveToast(null), 8000)
      } catch {
        // ignore
      }
    })
    es.addEventListener('notification:created', bump)
    es.addEventListener('caregiver:updated', bump)
    es.addEventListener('inquiry:updated', bump)
    es.addEventListener('inquiry:created', (e) => {
      bump()
      if (authUser.role === 'ADMIN') {
        try {
          const data = JSON.parse((e as MessageEvent).data)
          if (typeof data?.counts?.unreadCount === 'number') {
            setUnreadInquiryCount(data.counts.unreadCount)
          }
          setLiveToast({
            message: `New contact inquiry received from ${data?.inquiry?.name || 'a visitor'}.`,
            kind: 'inquiry',
          })
          setTimeout(() => setLiveToast(null), 7000)
        } catch {
          // ignore
        }
      }
    })

    return () => es.close()
  }, [authUser])

  // Route protection & strict RBAC enforcement
  useEffect(() => {
    if (authLoading) return
    if (publicPages.includes(page)) return
    if (!authUser) {
      setAccessNotice('Please sign in to access the MediMate platform.')
      location.hash = 'login'
      setPage('Login')
      return
    }
    const allowedSet = authUser.role === 'ADMIN' ? adminNames : clientNames
    if (!allowedSet.has(page)) {
      setAccessNotice('You do not have permission to access that module.')
      location.hash = 'dashboard'
      setPage('Dashboard')
    }
  }, [authLoading, authUser, page])

  // Browser tab title
  useEffect(() => {
    document.title =
      page === 'Home'
        ? 'MediMate – Smart Automatic Medicine Dispensing System'
        : `${page} · MediMate – Smart Automatic Medicine Dispensing System`
  }, [page])

  useEffect(() => {
    const dialog = panel.current
    if (mobile) dialog?.showModal()
    else if (dialog?.open) {
      dialog.close()
      menuBtn.current?.focus()
    }
  }, [mobile])

  const handleSignIn = (user: AuthUser) => {
    setAuthUser(user)
    setAccessNotice('')
    go('Dashboard')
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch {
      // ignore
    }
    setAuthUser(null)
    setActivePatientId(null)
    setUnreadCount(0)
    setActiveAlertCount(0)
    setAccessNotice('')
    go('Home')
  }

  const publicView = publicPages.includes(page)

  if (authLoading && !publicView) {
    return (
      <div className="grid min-h-screen place-items-center bg-workspace p-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand text-white shadow-md">
            <HeartPulse size={28} />
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight text-[#14213d]">
              Medi<span className="text-brand">Mate</span>
            </p>
            <p className="mt-1 flex items-center justify-center gap-2 text-xs font-medium text-muted">
              <Loader2 size={14} className="animate-spin text-brand" /> Restoring secure session…
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (page === 'Home') return <PublicPage navigate={go} user={authUser} />
  if (page === 'Login' || !authUser) {
    return <AuthPage page="Login" key={loginPortal} initialPortal={loginPortal} navigate={go} onSignIn={handleSignIn} />
  }

  const navItems = isAdmin ? ADMIN_NAV : CLIENT_NAV
  const accentBg = isAdmin ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-teal-50 text-teal-800 border-teal-100'
  const initials = authUser.name.trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase() || 'MM'

  const sidebar = (
    <>
      <div className="flex h-[68px] items-center justify-between gap-2 border-b border-line px-4">
        <Logo onClick={() => go('Home')} />
        <button type="button" aria-label="Close navigation" className="grid size-10 place-items-center rounded-lg hover:bg-slate-100 lg:hidden" onClick={() => setMobile(false)}>
          <X size={19} />
        </button>
      </div>
      <div className={`mx-3 mt-3 rounded-lg px-3 py-1.5 text-[11px] font-bold tracking-wider uppercase ${isAdmin ? 'bg-[#0f1f3d] text-blue-200' : 'bg-teal-700 text-teal-50'}`}>
        {isAdmin ? 'Main Administrator' : `Client Portal · ${authUser.client_id || ''}`}
      </div>
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-3">
        {navItems.map(([name, Icon]) => {
          const active = page === name
          const isAlerts = name === 'Emergency Alerts' || name === 'Missed Dose Alerts'
          const isNotif = name === 'Notifications'
          const isInquiries = name === 'Inquiries'
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                setAccessNotice('')
                go(name)
              }}
              aria-current={active ? 'page' : undefined}
              className={`mb-0.5 flex min-h-10 w-full items-center gap-2.5 rounded-lg border px-2.5 text-left text-[13px] font-semibold transition ${
                active ? accentBg : 'border-transparent text-muted hover:bg-slate-50 hover:text-ink'
              }`}
            >
              <Icon size={16} className="shrink-0" />
              <span className="flex-1 truncate">{name}</span>
              {isAlerts && activeAlertCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{activeAlertCount}</span>
              )}
              {isNotif && unreadCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{unreadCount}</span>
              )}
              {isInquiries && unreadInquiryCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{unreadInquiryCount}</span>
              )}
            </button>
          )
        })}
      </nav>
      <div className="border-t border-line p-3">
        <button type="button" className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-semibold text-muted hover:bg-slate-50" onClick={() => go('Home')}>
          <ExternalLink size={15} /> Public website
        </button>
        <button type="button" className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-semibold text-red-700 hover:bg-red-50" onClick={() => void handleLogout()}>
          <LogOut size={15} /> Log out
        </button>
      </div>
    </>
  )

  return (
    <div className="min-h-screen bg-workspace">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[244px] flex-col border-r border-line bg-white lg:flex">{sidebar}</aside>
      <dialog
        ref={panel}
        aria-label="Workspace navigation"
        onCancel={(e) => {
          e.preventDefault()
          setMobile(false)
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMobile(false)
        }}
        className="fixed inset-y-0 left-0 h-dvh max-h-none w-[min(86vw,280px)] max-w-none bg-white text-ink backdrop:bg-slate-950/35"
      >
        <div className="flex h-full flex-col">{sidebar}</div>
      </dialog>

      <div className="min-w-0 lg:ml-[244px]">
        <header className="sticky top-0 z-20 flex min-h-[64px] items-center justify-between gap-3 border-b border-line bg-white px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button type="button" ref={menuBtn} className="grid size-10 place-items-center rounded-lg border border-line text-muted lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">
              <Menu size={19} />
            </button>
            <span className="hidden text-xs font-bold tracking-wider text-muted uppercase sm:inline">{isAdmin ? 'MediMate Admin' : 'MediMate Client'}</span>
            <ChevronRight size={14} className="hidden text-muted sm:block" />
            <span className="truncate text-sm font-extrabold text-ink">{page}</span>
          </div>

          <div className="flex items-center gap-2">
            {activeAlertCount > 0 && (
              <button
                type="button"
                onClick={() => go(isAdmin ? 'Emergency Alerts' : 'Missed Dose Alerts')}
                className="inline-flex animate-pulse items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                <BellRing size={13} /> {activeAlertCount} Alert{activeAlertCount > 1 ? 's' : ''}
              </button>
            )}
            <button type="button" onClick={() => go('Notifications')} className="relative grid size-10 place-items-center rounded-lg text-muted hover:bg-slate-100" aria-label="Notifications">
              <Bell size={18} />
              {unreadCount > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-brand" />}
            </button>
            <div className="relative border-l border-line pl-2">
              <button type="button" onClick={() => setProfileOpen((v) => !v)} className="flex min-h-10 items-center gap-2 rounded-lg px-1.5 hover:bg-slate-50">
                <span className={`grid size-8 place-items-center rounded-full text-xs font-bold ${isAdmin ? 'bg-blue-100 text-blue-800' : 'bg-teal-100 text-teal-800'}`}>{initials}</span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-32 truncate text-xs font-bold text-ink">{authUser.name}</span>
                  <span className={`block text-[11px] font-semibold ${isAdmin ? 'text-brand' : 'text-teal-700'}`}>{authUser.role}</span>
                </span>
                <ChevronDown size={14} className="text-muted" />
              </button>
              {profileOpen && (
                <div className="absolute top-full right-0 mt-2 grid w-48 rounded-lg border border-line bg-white p-1.5 shadow-lg">
                  <div className="border-b border-line px-2.5 py-2 text-xs">
                    <p className="truncate font-bold">{authUser.name}</p>
                    <p className="truncate text-muted">{authUser.email}</p>
                  </div>
                  <button type="button" className={`${button} mt-1.5`} onClick={() => go(isAdmin ? 'Settings' : 'Profile')}>{isAdmin ? 'Settings' : 'Profile'}</button>
                  <button type="button" className={`${button} mt-1 text-red-700 hover:bg-red-50`} onClick={() => void handleLogout()}>Log out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
          {liveToast && (
            <div
              role={liveToast.kind === 'alert' ? 'alert' : 'status'}
              className={`mb-4 flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-bold text-white shadow-md ${
                liveToast.kind === 'alert' ? 'bg-red-600' : 'bg-blue-600'
              }`}
            >
              <span className="flex items-center gap-2">
                {liveToast.kind === 'alert' ? <BellRing size={17} /> : <Inbox size={17} />}
                {liveToast.message}
              </span>
              <button
                type="button"
                className="rounded bg-white/20 px-2.5 py-1 text-xs hover:bg-white/30"
                onClick={() => {
                  const target = liveToast.kind === 'alert' ? (isAdmin ? 'Emergency Alerts' : 'Missed Dose Alerts') : 'Inquiries'
                  setLiveToast(null)
                  go(target)
                }}
              >
                {liveToast.kind === 'alert' ? 'Respond' : 'View'}
              </button>
            </div>
          )}

          {accessNotice && (
            <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
              <span className="flex items-center gap-2"><ShieldAlert size={16} /> {accessNotice}</span>
              <button type="button" onClick={() => setAccessNotice('')} className="text-xs underline">Dismiss</button>
            </div>
          )}

          {/* ADMIN ROUTES */}
          {isAdmin && page === 'Dashboard' && <AdminDashboard onNavigate={go} onOpenPatient={openPatient} refreshToken={refreshToken} />}
          {isAdmin && page === 'Client Management' && <ClientManagement onOpenPatient={openPatient} />}
          {isAdmin && page === 'Patient Management' && <PatientManagement onOpenPatient={openPatient} />}
          {isAdmin && page === 'Caregiver Management' && (
            <CaregiverManagement refreshToken={refreshToken} onOpenPatient={openPatient} />
          )}
          {isAdmin && page === 'Medical Reports' && <MedicalReportsPage />}
          {isAdmin && page === 'Medicine Management' && <MedicineManagement />}
          {isAdmin && page === 'Medicine Scheduling' && <MedicineScheduling onOpenPatient={openPatient} />}
          {isAdmin && page === '3D Hardware Management' && <HardwareManagement onOpenPatient={openPatient} />}
          {isAdmin && page === 'Inquiries' && (
            <InquiriesPage refreshToken={refreshToken} onCountsChange={(c) => setUnreadInquiryCount(c.unreadCount)} />
          )}
          {isAdmin && page === 'Reports & Analytics' && <ReportsAnalyticsPage isAdmin />}
          {isAdmin && page === 'Settings' && <ProfileSettingsPage user={authUser} isAdmin />}

          {/* CLIENT ROUTES */}
          {!isAdmin && page === 'Dashboard' && <ClientDashboard refreshToken={refreshToken} onOpenPatient={openPatient} onNavigate={go} />}
          {!isAdmin && page === 'My Patients' && <MyPatientsPage refreshToken={refreshToken} onOpenPatient={openPatient} />}
          {!isAdmin && page === '3D Hardware Design' && <ClientHardwarePage refreshToken={refreshToken} onOpenPatient={openPatient} />}
          {!isAdmin && page === 'Reports' && <ReportsAnalyticsPage isAdmin={false} />}
          {!isAdmin && page === 'Profile' && <ProfileSettingsPage user={authUser} isAdmin={false} />}

          {/* SHARED RBAC-ISOLATED ROUTES */}
          {page === 'Patient Monitoring' && (
            <PatientMonitoringPage
              patientId={activePatientId}
              isAdmin={isAdmin}
              refreshToken={refreshToken}
              onSelectPatient={openPatient}
              onBack={() => go(isAdmin ? 'Patient Management' : 'My Patients')}
              onOpenAlerts={() => go(isAdmin ? 'Emergency Alerts' : 'Missed Dose Alerts')}
            />
          )}
          {page === 'Medicine Collection History' && <CollectionHistoryPage refreshToken={refreshToken} />}
          {!isAdmin && page === 'Calendar' && <CalendarHubPage refreshToken={refreshToken} onOpenPatient={openPatient} />}
          {isAdmin && page === 'Emergency Alerts' && (
            <AdminEmergencyAlertsPage refreshToken={refreshToken} onOpenPatient={openPatient} />
          )}
          {!isAdmin && page === 'Missed Dose Alerts' && (
            <ClientMissedAlertsPage refreshToken={refreshToken} onOpenPatient={openPatient} />
          )}
          {page === 'Notifications' && (
            <NotificationsPage refreshToken={refreshToken} onOpenPatient={openPatient} onUnreadChange={setUnreadCount} />
          )}
        </main>

        <footer className="border-t border-line bg-white px-6 py-4 text-center text-xs text-muted">
          © {new Date().getFullYear()} MediMate – Smart Automatic Medicine Dispensing System.
        </footer>
      </div>
    </div>
  )
}
