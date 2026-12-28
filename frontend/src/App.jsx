import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { load } from '@cashfreepayments/cashfree-js'
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google'
import { io } from 'socket.io-client'
import { FiMenu, FiUser, FiX } from 'react-icons/fi'
import wowLogo from './assets/wow-mens-parlour-logo.jpeg'
import { normalizeApiBaseUrl } from './apiConfig.js'
import './App.css'

const apiBaseUrl = normalizeApiBaseUrl(import.meta.env.VITE_API_URL, import.meta.env.PROD)
const apiOrigin = apiBaseUrl.replace(/\/api$/, '')

const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true
})

api.interceptors.request.use((config) => {
  const token = window.sessionStorage.getItem('accessToken')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

function Header() {
  const [open, setOpen] = useState(false)
  return (
    <header className="header">
      <Link className="brand" to="/" aria-label="WOW Men's Beauty Parlour home">
        <img src={wowLogo} alt="WOW Men's Beauty Parlour" />
        <span>WOW Men's Beauty Parlour</span>
      </Link>
      <button className="menu-btn" onClick={() => setOpen(!open)} aria-label="Toggle navigation">{open ? <FiX /> : <FiMenu />}</button>
      <nav className={open ? 'nav open' : 'nav'}>
        <Link to="/" onClick={() => setOpen(false)}>Home</Link>
        <Link to="/services" onClick={() => setOpen(false)}>Services</Link>
        <Link to="/providers" onClick={() => setOpen(false)}>Providers</Link>
        <Link to="/memberships" onClick={() => setOpen(false)}>Memberships</Link>
        <Link to="/about" onClick={() => setOpen(false)}>About</Link>
        <Link to="/login" className="login-link" onClick={() => setOpen(false)}><FiUser /> Login</Link>
      </nav>
    </header>
  )
}

function Footer() {
  return (
    <footer>
      <div className="brand footer-brand">
        <img src={wowLogo} alt="WOW Men's Beauty Parlour" />
        <span>WOW Men's Beauty Parlour</span>
      </div>
      <div className="footer-contact">
        <a href="tel:+919440831237">+91-9440831237</a>
        <a href="mailto:jithendark420@gmail.com">jithendark420@gmail.com</a>
        <a href="https://instagram.com/wow_mens_parlour_warangal" target="_blank" rel="noreferrer">@wow_mens_parlour_warangal</a>
      </div>
      <p>© {new Date().getFullYear()} WOW Men's Beauty Parlour</p>
    </footer>
  )
}

function useCollection(path) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api.get(path).then(({ data: result }) => {
      if (active) setData(Array.isArray(result) ? result : result.items || [])
    }).catch((err) => {
      if (active) setError(err.response?.data?.message || 'Unable to load data')
    }).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [path])
  return { data, loading, error }
}

function Home() {
  const services = useCollection('/services?limit=6')
  const providers = useCollection('/providers?limit=4')
  return (
    <>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">PREMIUM BEAUTY & WELLNESS</p>
            <h1>Discover your<br/><em>perfect look</em></h1>
            <p>Find trusted salons and professional beauty services in your area.</p>
            <div className="hero-actions">
              <Link className="primary" to="/services">Explore Services</Link>
              <Link className="secondary" to="/providers">Find a Provider</Link>
            </div>
          </div>
          <div className="hero-card">
            <img src={wowLogo} alt="WOW Men's Beauty Parlour logo" />
          </div>
        </section>
        <section className="section">
          <div className="section-heading"><div><p className="eyebrow">SERVICES</p><h2>Popular services</h2></div><Link to="/services">View all</Link></div>
          {services.loading && <p className="state">Loading services...</p>}
          {services.error && <p className="state error">{services.error}</p>}
          {!services.loading && !services.data.length && <p className="state">No active services are available yet.</p>}
          <div className="card-grid">
            {services.data.map((service) => (
              <article className="service-card" key={service._id}>
                <div className="card-art">{service.category?.[0] || 'S'}</div>
                <p className="category">{service.category}</p><h3>{service.name}</h3>
                <p>{service.description || 'View this service for complete details.'}</p>
                <div className="card-bottom"><strong>₹{service.discountPrice ?? service.originalPrice}</strong><span>{service.duration} min</span></div>
              </article>
            ))}
          </div>
        </section>
        <section className="section provider-section">
          <div className="section-heading"><div><p className="eyebrow">TRUSTED PROFESSIONALS</p><h2>Approved providers</h2></div><Link to="/providers">View all</Link></div>
          {providers.loading && <p className="state">Loading providers...</p>}
          {providers.error && <p className="state error">{providers.error}</p>}
          {!providers.loading && !providers.data.length && <p className="state">No approved providers are listed yet.</p>}
          <div className="provider-grid">
            {providers.data.map((provider) => (
              <article className="provider-card" key={provider._id}><div className="avatar">{provider.fullName?.[0] || 'P'}</div><h3>{provider.businessName}</h3><p>{provider.city}</p></article>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}

function CollectionPage({ type }) {
  const path = type === 'services' ? '/services' : type === 'providers' ? '/providers' : '/memberships'
  const { data, loading, error } = useCollection(path)
  const titles = { services: 'All services', providers: 'Approved providers', memberships: 'Membership plans' }
  const [purchaseMessage, setPurchaseMessage] = useState('')

  const purchaseMembership = async (item) => {
    setPurchaseMessage('')
    try {
      const { data } = await api.post('/memberships/purchase', { planId: item._id })
      const cashfree = await load({
        mode: (import.meta.env.VITE_CASHFREE_ENVIRONMENT || 'sandbox').toLowerCase()
      })
      if (!cashfree) throw new Error('Cashfree checkout could not be loaded')
      cashfree.checkout({
        paymentSessionId: data.paymentSessionId,
        redirectTarget: '_self'
      })
    } catch (error) {
      setPurchaseMessage(error.response?.data?.message || error.message || 'Unable to start payment')
    }
  }
  return (
    <main className="inner-page">
      <div className="page-title"><p className="eyebrow">DISCOVER</p><h1>{titles[type]}</h1></div>
      {loading && <p className="state">Loading...</p>}
      {error && <p className="state error">{error}</p>}
      {!loading && !data.length && <p className="state">No records are available yet.</p>}
      {purchaseMessage && <p className="state error">{purchaseMessage}</p>}
      <div className={type === 'memberships' ? 'membership-grid' : 'card-grid'}>
        {data.map((item) => type === 'services' ? (
          <article className="service-card" key={item._id}><div className="card-art">{item.category?.[0]}</div><p className="category">{item.category}</p><h3>{item.name}</h3><p>{item.description}</p><div className="card-bottom"><strong>₹{item.discountPrice ?? item.originalPrice}</strong><span>{item.duration} min</span></div></article>
        ) : type === 'providers' ? (
          <article className="provider-card" key={item._id}><div className="avatar">{item.fullName?.[0]}</div><h3>{item.businessName}</h3><p>{item.city}</p><a className="call-link" href={`tel:+91${item.phone}`}>Call Now</a></article>
        ) : (
          <article className="membership-card" key={item._id}><h3>{item.name}</h3><strong>₹{item.price}</strong><p>{item.validityDays} days validity</p><p>{item.eligibleDiscountPercent}% eligible discount</p><ul>{item.benefits?.map((benefit, i) => <li key={i}>{benefit}</li>)}</ul><button className="primary" type="button" onClick={() => purchaseMembership(item)}>Buy / Renew Membership</button></article>
        ))}
      </div>
    </main>
  )
}

function About() {
  return (
    <>
      <main className="about-page">
        <section className="about-hero">
          <div className="about-logo">
            <img src={wowLogo} alt="WOW Men's Beauty Parlour" />
          </div>
          <div className="about-copy">
            <p className="eyebrow">ABOUT WOW MEN'S BEAUTY PARLOUR</p>
            <h1>Your Style, Your Confidence, Your Personality!</h1>
            <p>
              Welcome to WOW Men's Beauty Parlour, the perfect destination for men who want to look stylish,
              smart, confident and well-groomed. We believe that every man deserves a perfect look that
              reflects his personality and lifestyle.
            </p>
            <p>
              Our beauty parlour offers a wide range of professional men's grooming, hair care, skin care and
              styling services designed to give you a fresh and attractive appearance. From modern haircuts
              and trendy hairstyles to professional beard trimming, beard shaping, clean shaving and premium
              hair styling, we focus on delivering the best results according to your preferences.
            </p>
          </div>
        </section>

        <section className="about-details">
          <div className="about-card">
            <p className="eyebrow">OUR SERVICES</p>
            <h2>Complete Grooming Solutions</h2>
            <p>
              Our services include refreshing facials, skin treatments, face clean-ups, hair spa, head
              massages and complete grooming solutions to help you maintain healthy hair and glowing skin.
            </p>
          </div>
          <div className="about-card">
            <p className="eyebrow">OUR COMMITMENT</p>
            <h2>Style with Care and Precision</h2>
            <p>
              Our professional team gives personal attention to every customer, understands their style
              requirements and provides suitable grooming services with care and precision. We maintain
              cleanliness, hygiene and a comfortable atmosphere to ensure a pleasant experience for every visitor.
            </p>
          </div>
          <div className="about-card">
            <p className="eyebrow">FOR EVERY OCCASION</p>
            <h2>Look Your Best, Every Day</h2>
            <p>
              Whether you are preparing for a special occasion, wedding, birthday party, office meeting,
              festival or simply want to upgrade your everyday look, WOW Men's Beauty Parlour is here to
              make you look your best.
            </p>
          </div>
        </section>

        <section className="about-callout">
          <p>
            We are committed to quality service, customer satisfaction, modern styling and affordable
            grooming experiences. Step into WOW Men's Beauty Parlour and discover a new level of style,
            freshness and confidence. Visit us today and let your personality shine with a WOW look!
          </p>
          <div className="hero-actions">
            <Link className="primary" to="/services">Explore Services</Link>
            <a className="secondary" href="tel:+919440831237">Call Now</a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}

function Login() {
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [stage, setStage] = useState('phone')
  const [message, setMessage] = useState('')
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
  const navigate = useNavigate()
  const location = useLocation()
  const completeLogin = (data) => {
    if (!data.token || !data.user) throw new Error('Authentication response did not include a session.')
    window.sessionStorage.setItem('accessToken', data.token)
    const returnTo = location.state?.from?.pathname
    const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(data.user.role)
    navigate(returnTo || (isAdmin ? '/admin' : '/account'), { replace: true })
  }
  const sendOtp = async (event) => {
    event.preventDefault()
    setMessage('')
    try {
      await api.post('/auth/send-otp', { phone })
      setStage('otp')
      setMessage('OTP sent. Check the configured SMS provider.')
    } catch (err) { setMessage(err.response?.data?.message || 'Unable to send OTP') }
  }
  const verify = async (event) => {
    event.preventDefault()
    setMessage('')
    try {
      const { data } = await api.post('/auth/verify-otp', { phone, otp })
      completeLogin(data)
    } catch (err) { setMessage(err.response?.data?.message || 'Unable to verify OTP') }
  }
  const signInWithGoogle = async (response) => {
    setMessage('')
    if (!response?.credential) {
      setMessage('Google did not return a sign-in credential. Please try again.')
      return
    }
    try {
      const { data } = await api.post('/auth/google', { credential: response.credential })
      completeLogin(data)
    } catch (err) {
      setMessage(err.response?.data?.message || err.message || 'Unable to sign in with Google')
    }
  }
  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={stage === 'phone' ? sendOtp : verify}>
        <p className="eyebrow">WELCOME</p><h1>Login or register</h1>
        {stage === 'phone'
          ? <label>Mobile number<input value={phone} onChange={(e) => setPhone(e.target.value)} pattern="[6-9][0-9]{9}" required placeholder="9876543210" /></label>
          : <label>One-time password<input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} pattern="[0-9]{6}" required placeholder="6-digit OTP" /></label>}
        {message && <p className="form-message">{message}</p>}
        <button className="primary" type="submit">{stage === 'phone' ? 'Send OTP' : 'Verify & Continue'}</button>
        {googleClientId
          ? <div className="google-login">
              <GoogleOAuthProvider clientId={googleClientId}>
                <GoogleLogin
                  onSuccess={signInWithGoogle}
                  onError={() => setMessage('Google sign-in was cancelled or could not be completed.')}
                  text="continue_with"
                  shape="pill"
                  theme="outline"
                  width="318"
                />
              </GoogleOAuthProvider>
            </div>
          : <>
              <button type="button" className="google-btn" disabled>Continue with Google</button>
              <p className="form-message">Google sign-in is not configured for this site.</p>
            </>}
      </form>
    </main>
  )
}

function Account() {
  const [user, setUser] = useState(null)
  const [error, setError] = useState('')
  const [membershipStatus, setMembershipStatus] = useState(null)
  useEffect(() => {
    api.get('/auth/me').then(({ data }) => setUser(data)).catch((err) => setError(err.response?.data?.message || 'Please login'))
    api.get('/memberships/customer/status').then(({ data }) => setMembershipStatus(data)).catch(() => {})
  }, [])
  if (error) return <main className="inner-page"><p className="state error">{error}</p><Link className="primary" to="/login">Login</Link></main>
  if (!user) return <main className="inner-page"><p className="state">Loading account...</p></main>
  const membership = membershipStatus?.membership
  return (
    <main className="inner-page">
      <div className="account-card">
        <div className="avatar">{user.name?.[0]}</div><h1>{user.name}</h1><p>{user.phone}</p><p>{user.role}</p>
        {membership ? (
          <div className="membership-status">
            <p className="eyebrow">MEMBERSHIP</p>
            <h2>{membership.planName || membership.plan?.name}</h2>
            <p>Status: <strong>{membership.status}</strong></p>
            <p>Expires: {new Date(membership.expiresAt).toLocaleDateString('en-IN')}</p>
            {membership.status === 'EXPIRED' && <Link className="primary" to="/memberships">Renew Membership</Link>}
          </div>
        ) : <p>No membership purchased.</p>}
      </div>
    </main>
  )
}

function RequireAdmin() {
  const location = useLocation()
  const [state, setState] = useState({ status: 'loading', user: null, error: null })

  useEffect(() => {
    let active = true
    api.get('/auth/me').then(({ data }) => {
      if (!active) return
      if (!['ADMIN', 'SUPER_ADMIN'].includes(data.role)) {
        setState({ status: 'forbidden', user: data, error: 'This account does not have admin access.' })
        return
      }
      setState({ status: 'ready', user: data, error: null })
    }).catch((error) => {
      if (!active) return
      if (error.response?.status === 401) window.sessionStorage.removeItem('accessToken')
      setState({
        status: error.response?.status === 401 ? 'unauthenticated' : 'error',
        user: null,
        error: error.response?.data?.message || 'Unable to verify your admin session.'
      })
    })
    return () => { active = false }
  }, [])

  if (state.status === 'loading') return <main className="inner-page"><p className="state">Verifying admin access...</p></main>
  if (state.status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (state.status === 'forbidden') {
    return <main className="inner-page"><p className="state error">{state.error}</p><Link className="secondary" to="/">Return home</Link></main>
  }
  if (state.status === 'error') {
    return <main className="inner-page"><p className="state error">{state.error}</p></main>
  }
  return <Outlet />
}

function AdminDashboard() {
  const [dashboard, setDashboard] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.get('/admin/dashboard').then(({ data }) => {
      if (active) setDashboard(data)
    }).catch((err) => {
      if (active) setError(err.response?.data?.message || 'Unable to load dashboard data from the backend.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  const metrics = [
    ['Customers', dashboard?.totalCustomers],
    ['Service providers', dashboard?.totalProviders],
    ['Shops', dashboard?.totalShops],
    ['Services', dashboard?.totalServices],
    ['Total bookings', dashboard?.totalBookings],
    ['Pending bookings', dashboard?.pendingBookings],
    ['Completed bookings', dashboard?.completedBookings],
    ['Cancelled bookings', dashboard?.cancelledBookings],
    ['Membership registrations', dashboard?.membershipRegistrations]
  ]

  return (
    <>
      <main className="inner-page admin-dashboard">
        <div className="page-title">
          <p className="eyebrow">WOW MEN'S BEAUTY PARLOUR</p>
          <h1>Admin Dashboard</h1>
          <p>Live totals from the connected business database.</p>
        </div>
        {loading && <p className="state">Loading dashboard data...</p>}
        {error && <p className="state error">{error}</p>}
        {dashboard && (
          <>
            <div className="admin-stat-grid">
              {metrics.map(([label, value]) => (
                <article key={label}><p>{label}</p><strong>{value ?? 0}</strong></article>
              ))}
              <article><p>Completed booking revenue</p><strong>₹{Number(dashboard.totalRevenue || 0).toLocaleString('en-IN')}</strong></article>
            </div>
            <div className="admin-shortcuts">
              <Link className="primary" to="/admin/memberships">Memberships, payments & notifications</Link>
              <Link className="secondary" to="/admin">Refresh dashboard</Link>
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}

function AdminMemberships() {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [transactions, setTransactions] = useState([])
  const [revenue, setRevenue] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const socket = io(apiOrigin)
    socket.on('connect', () => socket.emit('join:admin'))
    socket.on('admin:notification', (notification) => {
      setNotifications((current) => [notification, ...current])
      setUnreadCount((count) => count + 1)
    })

    Promise.all([
      api.get('/memberships/admin/notifications'),
      api.get('/memberships/admin/transactions'),
      api.get('/memberships/admin/revenue')
    ]).then(([noticeResponse, transactionResponse, revenueResponse]) => {
      setNotifications(noticeResponse.data.items)
      setUnreadCount(noticeResponse.data.unreadCount)
      setTransactions(transactionResponse.data.items)
      setRevenue(revenueResponse.data)
    }).catch((err) => setError(err.response?.data?.message || 'Unable to load admin membership data'))

    return () => socket.disconnect()
  }, [])

  const markRead = async (id) => {
    await api.patch(`/memberships/admin/notifications/${id}/read`)
    setNotifications((current) => current.map((item) => item._id === id ? { ...item, read: true } : item))
    setUnreadCount((count) => Math.max(count - 1, 0))
  }

  return (
    <main className="inner-page admin-memberships">
      <div className="page-title"><p className="eyebrow">ADMIN</p><h1>Membership Payments</h1></div>
      {error && <p className="state error">{error}</p>}
      <div className="admin-stat-grid">
        <article><p>Unread notifications</p><strong>{unreadCount}</strong></article>
        <article><p>Total membership revenue</p><strong>₹{revenue?.totalRevenue || 0}</strong></article>
        <article><p>Successful payments</p><strong>{revenue?.transactions || 0}</strong></article>
        <article><p>Renewals</p><strong>{revenue?.renewals || 0}</strong></article>
      </div>
      <section className="admin-section">
        <h2>Notifications</h2>
        {notifications.map((item) => (
          <article className={item.read ? 'notification-card read' : 'notification-card'} key={item._id}>
            <h3>{item.title}</h3>
            <p>{item.message}</p>
            {!item.read && <button type="button" onClick={() => markRead(item._id)}>Mark as read</button>}
          </article>
        ))}
      </section>
      <section className="admin-section">
        <h2>Payment history</h2>
        <div className="transaction-list">
          {transactions.map((item) => (
            <article key={item._id}>
              <div><strong>{item.customerName}</strong><span>{item.mobileNumber}</span></div>
              <div><strong>{item.planName}</strong><span>₹{item.planPrice}</span></div>
              <div><strong>{item.paymentStatus}</strong><span>{item.cashfreePaymentId || item.cashfreeOrderId}</span></div>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/services" element={<CollectionPage type="services" />} />
        <Route path="/providers" element={<CollectionPage type="providers" />} />
        <Route path="/memberships" element={<CollectionPage type="memberships" />} />
        <Route path="/about" element={<About />} />
        <Route path="/login" element={<Login />} />
        <Route path="/account" element={<Account />} />
        <Route path="/admin" element={<RequireAdmin />}>
          <Route index element={<AdminDashboard />} />
          <Route path="memberships" element={<AdminMemberships />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default App
