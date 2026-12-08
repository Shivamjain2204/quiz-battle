import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useSession, isRealUser } from './useSession'
import ThemeToggle from './components/ThemeToggle'
import Home from './pages/Home'
import HostLogin from './pages/HostLogin'
import Dashboard from './pages/Dashboard'
import QuizEditor from './pages/QuizEditor'
import HostGame from './pages/HostGame'
import PlayGame from './pages/PlayGame'
import History from './pages/History'
import HistoryDetail from './pages/HistoryDetail'

// Host pages need an email login. If not logged in, show the login page.
function HostOnly({ session, children }) {
  if (session === undefined) return <div className="center muted">Loading…</div>
  if (!isRealUser(session)) return <HostLogin />
  return children
}

export default function App() {
  const session = useSession()
  const location = useLocation()

  return (
    <>
      {/* soft moving color blobs behind every page */}
      <div className="bg-blobs" aria-hidden="true"><span /><span /><span /></div>
      <ThemeToggle />

      {/* key = path, so every page plays its enter animation */}
      <div key={location.pathname} className="route">
        <Routes location={location}>
          <Route path="/" element={<Home session={session} />} />
          <Route path="/play/:gameId" element={<PlayGame session={session} />} />

          <Route path="/host" element={<HostOnly session={session}><Dashboard session={session} /></HostOnly>} />
          <Route path="/host/quiz/:quizId" element={<HostOnly session={session}><QuizEditor /></HostOnly>} />
          <Route path="/host/game/:gameId" element={<HostOnly session={session}><HostGame /></HostOnly>} />
          <Route path="/host/history" element={<HostOnly session={session}><History session={session} /></HostOnly>} />
          <Route path="/host/history/:gameId" element={<HostOnly session={session}><HistoryDetail /></HostOnly>} />

          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </div>
    </>
  )
}
