import HeroSection from './components/HeroSection'
import SocialLinks from './components/SocialLinks'
import ProductShowcase from './components/ProductShowcase'
import Footer from './components/Footer'
import AdminApp from './admin/AdminApp'
import OrderFormPage from './components/OrderFormPage'

export default function App() {
  // Pulihkan deep-link dari public/404.html (fallback SPA GitHub Pages)
  const redirect = sessionStorage.getItem('spa:redirect')
  if (redirect && redirect !== window.location.pathname) {
    sessionStorage.removeItem('spa:redirect')
    window.history.replaceState(null, '', redirect)
  }
  if (window.location.pathname.startsWith('/admin')) return <AdminApp />
  if (window.location.pathname === '/order-form') return <OrderFormPage />
  return (
    <div className="min-h-screen">
      <HeroSection />
      <SocialLinks />
      <ProductShowcase />
      <Footer />
    </div>
  )
}
