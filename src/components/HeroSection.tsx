import { useEffect, useState } from 'react'

export default function HeroSection() {
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  const closeMenu = () => setMenuOpen(false)

  return (
    <section className="hero-section relative overflow-hidden bg-gradient-to-br from-brand-50 via-brand-100/40 to-cream px-6 py-20 md:py-28">
      <header className="absolute inset-x-0 top-0 z-20 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <a href="#top" onClick={closeMenu} className="text-lg font-semibold tracking-tight text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-700">
            X<span className="text-gold-500">clusive</span>
          </a>
          <nav aria-label="Navigasi utama" className="hidden items-center gap-8 md:flex"><a href="#showcase" className="nav-link">Koleksi</a><a href="#contact" className="nav-link">Pesan khusus</a><a href="#footer" className="nav-link">Tentang kami</a></nav>
          <button type="button" aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-300/70 text-brand-800 transition hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 md:hidden"><span aria-hidden="true" className="text-xl leading-none">{menuOpen ? '×' : '☰'}</span></button>
        </div>
        {menuOpen && <nav aria-label="Menu mobile" className="mx-auto mt-3 max-w-6xl rounded-2xl border border-brand-100 bg-white/95 p-2 shadow-lg md:hidden"><a href="#showcase" onClick={closeMenu} className="mobile-nav-link">Koleksi</a><a href="#contact" onClick={closeMenu} className="mobile-nav-link">Pesan khusus</a><a href="#footer" onClick={closeMenu} className="mobile-nav-link">Tentang kami</a></nav>}
      </header>
      {/* Lingkaran dekoratif selaras logo */}
      <div className="hero-orb pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-200 opacity-30 blur-3xl" />
      <div className="hero-orb hero-orb-delay pointer-events-none absolute -bottom-12 -left-12 h-56 w-56 rounded-full bg-brand-300 opacity-20 blur-2xl" />

      <div id="top" className="relative mx-auto max-w-3xl pt-8 text-center">
        {/* Badge */}
        <p className="hero-reveal mb-4 inline-block rounded-full bg-brand-700 px-5 py-1.5 text-sm font-semibold tracking-wide text-white shadow">
          ✦ Hadiah Eksklusif untuk Momen Spesialmu
        </p>

        {/* Logo teks */}
        <h1 className="hero-reveal hero-reveal-delay-1 mb-5 text-6xl font-semibold leading-[.9] tracking-tight text-brand-800 md:text-8xl">
          X<span className="text-gold-500">clusive</span>{' '}
          <span className="text-brand-700">Gift</span>
        </h1>

        {/* Garis emas dekoratif */}
        <div className="hero-reveal hero-reveal-delay-2 mx-auto mb-6 flex items-center justify-center gap-3">
          <div className="h-px w-16 bg-gold-500 opacity-60" />
          <span className="text-gold-500 text-xs uppercase tracking-widest font-semibold">Florist & Giftshop</span>
          <div className="h-px w-16 bg-gold-500 opacity-60" />
        </div>

        <p className="hero-reveal hero-reveal-delay-2 mx-auto mb-10 max-w-xl text-lg leading-relaxed text-brand-800/80">
          Buket bunga, seserahan, dan hadiah personal yang cantik &amp; berkesan.
          Dipesan mudah, dikirim dengan kasih sayang.
        </p>
        <a
          href="#showcase"
          className="hero-reveal hero-reveal-delay-3 inline-flex min-h-12 items-center rounded-full bg-brand-700 px-9 py-3.5 text-base font-semibold text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:bg-brand-800 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-700"
        >
          Lihat Koleksi ↓
        </a>
      </div>
    </section>
  )
}
