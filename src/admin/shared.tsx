import { signOut } from 'firebase/auth'
import { addDoc, collection } from 'firebase/firestore'
import { auth, db } from '../firebase'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'

const mainMenu: [string, string][] = [
  ['Dashboard', '/admin'], ['Draft Pesanan', '/admin/orders/drafts'],
  ['Transaksi', '/admin/orders/transactions'], ['Etalase', '/admin/showcase'],
]
const reportMenu: [string, string][] = [
  ['Rekap Transaksi', '/admin/reports'], ['Rekap Draft', '/admin/reports/drafts'],
]
const settingsMenu: [string, string][] = [
  ['Florist', '/admin/florist'], ['Kategori', '/admin/categories'],
  ['Produk', '/admin/products'], ['Pengaturan', '/admin/settings/social-links'],
]
export const modules: [string, string][] = [...mainMenu.slice(1), ...reportMenu, ...settingsMenu]

export function formatRupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`
}

export function formatNumberInput(value: string | number): string {
  const digits = String(value).replace(/\D/g, '')
  return digits ? Number(digits).toLocaleString('id-ID') : ''
}

export function parseNumberInput(value: string): string {
  return value.replace(/\D/g, '')
}

/** Parse nilai tanggal Firestore (Timestamp, string ISO, atau number) menjadi Date. */
export function parseDateValue(value: unknown): Date | null {
  if (value == null) return null
  if (typeof value === 'number') return new Date(value)
  if (typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  if (typeof value === 'object') {
    const candidate = value as { toDate?: () => Date; seconds?: number }
    if (typeof candidate.toDate === 'function') return candidate.toDate()
    if (typeof candidate.seconds === 'number') return new Date(candidate.seconds * 1000)
  }
  return null
}

export function formatDateValue(value: unknown): string {
  const date = parseDateValue(value)
  if (!date) return '-'
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Audit log best-effort: kegagalan pencatatan tidak menggagalkan aksi utama. */
export async function logAudit(action: string, collectionName: string, documentId: string, email?: string | null, detail?: string) {
  try {
    await addDoc(collection(db, 'audit_logs'), {
      action, collection: collectionName, documentId,
      createdBy: email ?? auth.currentUser?.email ?? '',
      detail: detail ?? '',
      createdAt: new Date().toISOString(),
    })
  } catch { /* abaikan */ }
}

/**
 * Kecilkan gambar (maks 600px, JPEG kualitas 0.55 — sama seperti aplikasi Flutter)
 * dan kembalikan base64 tanpa prefix `data:` agar kompatibel dengan landing & Flutter.
 */
export async function fileToResizedBase64(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('File harus berupa gambar.')
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 5 MB.')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Gambar gagal diproses.')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  let quality = 0.55
  let dataUrl = canvas.toDataURL('image/jpeg', quality)
  while (dataUrl.length > 900_000 && quality > 0.25) {
    quality -= 0.1
    dataUrl = canvas.toDataURL('image/jpeg', quality)
  }
  if (dataUrl.length > 950_000) throw new Error('Gambar terlalu besar setelah dikompresi. Gunakan gambar yang lebih kecil.')
  return dataUrl.replace(/^data:image\/\w+;base64,/, '')
}

export function imageSrc(imageBase64: string): string {
  if (!imageBase64) return ''
  return imageBase64.startsWith('data:') ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`
}

export async function handleLogout() {
  try { await signOut(auth) } catch { /* status auth akan berubah lewat onAuthStateChanged */ }
}

export function ShadcnAdminPage({ title, eyebrow, children }: { title: string; eyebrow: string; children: React.ReactNode }) {
  const go = (path: string) => { window.location.href = path }
  return (
    <SidebarProvider className="admin-shell">
      <Sidebar>
        <SidebarHeader><a href="/admin" className="admin-brand">X<span>clusive</span><small>CMS</small></a></SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Menu utama</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {mainMenu.map(([label, path]) => (
                  <SidebarMenuItem key={path}>
                    <SidebarMenuButton isActive={window.location.pathname === path} onClick={() => go(path)}>{label}</SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Rekap</SidebarGroupLabel>
            <SidebarGroupContent><SidebarMenu>
              {reportMenu.map(([label, path]) => <SidebarMenuItem key={path}><SidebarMenuButton isActive={window.location.pathname === path} onClick={() => go(path)}>{label}</SidebarMenuButton></SidebarMenuItem>)}
            </SidebarMenu></SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Settings</SidebarGroupLabel>
            <SidebarGroupContent><SidebarMenu>
              {settingsMenu.map(([label, path]) => <SidebarMenuItem key={path}><SidebarMenuButton isActive={window.location.pathname === path} onClick={() => go(path)}>{label}</SidebarMenuButton></SidebarMenuItem>)}
            </SidebarMenu></SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenuItem><SidebarMenuButton onClick={() => { void handleLogout() }}>Keluar</SidebarMenuButton></SidebarMenuItem>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="admin-topbar">
          <div className="flex items-center gap-3">
            <SidebarTrigger />
            <div><p className="admin-kicker">{eyebrow}</p>{title && <h1>{title}</h1>}</div>
          </div>
          <button type="button" className="admin-mobile-logout" onClick={() => { void handleLogout() }}>Keluar</button>
        </header>
        <main className="admin-main-content">{children}</main>
        <nav className="admin-bottom-nav" aria-label="Navigasi utama">
          <a href="/admin" aria-current={window.location.pathname === '/admin' ? 'page' : undefined}>Dashboard</a>
          <a href="/admin/orders/drafts" aria-current={window.location.pathname.startsWith('/admin/orders') ? 'page' : undefined}>Pesanan</a>
          <a href="/admin/products" aria-current={window.location.pathname === '/admin/products' ? 'page' : undefined}>Produk</a>
        </nav>
      </SidebarInset>
    </SidebarProvider>
  )
}

/** Tombol aksi ikon-saja untuk tabel: ringkas, tetap punya label aksesibel + tooltip. */
export function IconActionButton({ label, danger, onClick, href, children }: {
  label: string
  danger?: boolean
  onClick?: () => void
  href?: string
  children: React.ReactNode
}) {
  const className = `admin-icon-btn${danger ? ' danger' : ''}`
  if (href) return <a className={className} href={href} aria-label={label} title={label}>{children}</a>
  return <button type="button" className={className} aria-label={label} title={label} onClick={onClick}>{children}</button>
}
