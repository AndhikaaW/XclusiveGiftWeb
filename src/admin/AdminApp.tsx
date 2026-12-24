import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, User } from 'firebase/auth'
import { auth, db } from '../firebase'
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, updateDoc, where, Timestamp } from 'firebase/firestore'
import { IconActionButton, ShadcnAdminPage, modules, formatRupiah, parseDateValue, fileToResizedBase64, handleLogout } from './shared'
import { Pencil, Power, Trash2 } from 'lucide-react'
import ShowcasePage from './pages/ShowcasePage'
import FloristPage from './pages/FloristPage'
import StockPage from './pages/StockPage'
import DraftsPage from './pages/DraftsPage'
import TransactionsPage from './pages/TransactionsPage'
import { ReportsPage, DraftRecapPage } from './pages/ReportsPage'
import StoreStructurePage from './pages/StoreStructurePage'
import SocialLinksPage from './pages/SocialLinksPage'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true)
    try { const result = await signInWithEmailAndPassword(auth, email, password); onLogin(result.user) }
    catch (error) {
      const code = (error as { code?: string }).code
      setError(code === 'auth/too-many-requests' ? 'Terlalu banyak percobaan. Coba lagi nanti.' : code === 'auth/operation-not-allowed' ? 'Login email/password belum diaktifkan di Firebase Authentication.' : 'Email atau password tidak valid.')
    }
    finally { setBusy(false) }
  }
  return <main className="admin-login"><section className="admin-login-card"><p className="admin-kicker">XCLUSIVE GIFT</p><h1>Masuk ke CMS</h1><p className="admin-muted">Kelola toko, pesanan, stok, dan etalase dari satu tempat.</p><form onSubmit={submit} className="admin-form"><label>Email<input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>Password<div className="admin-password-field"><input required type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" className="admin-password-toggle" aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'} onClick={() => setShowPassword((visible) => !visible)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d={showPassword ? 'M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7a11.6 11.6 0 01-3.1 4.5M6.2 6.2C4.4 7.5 3.2 9.3 2.5 12c1 2.5 4.5 7 9.5 7 1 0 1.9-.2 2.7-.5' : 'M2.5 12S6 5 12 5s9.5 7 9.5 7S18 19 12 19 2.5 12 2.5 12z'} /><circle cx="12" cy="12" r="2.5" /></svg></button></div></label>{error && <p className="admin-error" role="alert">{error}</p>}<button disabled={busy} className="admin-primary">{busy ? 'Memeriksa...' : 'Masuk'}</button></form><a className="admin-back" href="/">Kembali ke landing page</a></section></main>
}

function Dashboard({ user }: { user: User }) {
  const [orders, setOrders] = useState<{ budget: number; totalHarga: number; products: { quantity?: number }[]; createdAt: unknown }[]>([])
  const [florists, setFlorists] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    const stops = [
      onSnapshot(query(collection(db, 'orders'), where('createdAt', '>=', Timestamp.fromDate(startOfDay)), where('createdAt', '<=', Timestamp.fromDate(endOfDay))), (snap) => {
        setOrders(snap.docs.map((item) => ({
          budget: Number(item.data().budget ?? 0),
          totalHarga: Number(item.data().totalHarga ?? 0),
          products: Array.isArray(item.data().products) ? item.data().products : [],
          createdAt: item.data().createdAt,
        })))
        setLoading(false)
      }, () => { setLoadError('Ringkasan gagal dimuat.'); setLoading(false) }),
      onSnapshot(collection(db, 'florists'), (snap) => {
        const names = snap.docs
          .filter((item) => item.data().isActive !== false)
          .map((item) => String(item.data().nama ?? ''))
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b))
        setFlorists(names)
      }, () => undefined),
    ]
    return () => stops.forEach((stop) => stop())
  }, [])
  const now = new Date()
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
  const todays = orders.filter((order) => {
    const date = parseDateValue(order.createdAt)
    return date !== null && date >= startOfDay && date <= endOfDay
  })
  const pendapatan = todays.reduce((sum, order) => sum + (order.budget || order.totalHarga), 0)
  const produkTerjual = todays.reduce((sum, order) => sum + (order.products.length > 0 ? order.products.reduce((acc, line) => acc + Number(line.quantity ?? 1), 0) : 1), 0)
  return (
    <ShadcnAdminPage title="" eyebrow="DASHBOARD">
      {loadError && <p className="admin-error" role="alert">{loadError}</p>}
      <section className="admin-summary">
        <article>
          <span>Pendapatan hari ini</span>
          <strong>{loading ? 'Memuat...' : formatRupiah(pendapatan)}</strong>
          <small>{loading ? 'Mengambil transaksi hari ini.' : todays.length === 0 ? 'Belum ada transaksi hari ini.' : `${todays.length} transaksi hari ini (total budget pelanggan).`}</small>
        </article>
        <article>
          <span>Produk terjual hari ini</span>
          <strong>{loading ? 'Memuat...' : produkTerjual}</strong>
          <small>Total jumlah produk pada transaksi hari ini.</small>
        </article>
      </section>
      <section className="admin-section">
        <p className="admin-kicker">OPERASIONAL</p>
        <h2>Akses cepat</h2>
        <div className="admin-module-grid">
          {modules.map(([label, path]) => (
            <a className="admin-module" key={path} href={path}>
              <span aria-hidden="true">{label.slice(0, 1)}</span>
              <b>{label}</b>
              <small>Buka modul</small>
            </a>
          ))}
        </div>
      </section>
      <section className="admin-section">
        <p className="admin-kicker">STRUKTUR TOKO</p>
        <h2>Florist aktif</h2>
        {florists.length === 0 ? (
          <div className="admin-empty">Belum ada florist aktif. <a href="/admin/florist">Kelola florist</a></div>
        ) : (
          <div className="admin-chip-row">
            {florists.map((name) => <span className="admin-chip" key={name}>{name}</span>)}
          </div>
        )}
        <p className="admin-muted" style={{ marginTop: 14 }}>Masuk sebagai {user.email}</p>
      </section>
    </ShadcnAdminPage>
  )
}

function CategoriesPage() {
  const [items, setItems] = useState<{ id: string; nama: string; order: number; isActive: boolean }[]>([]); const [name, setName] = useState(''); const [orderValue, setOrderValue] = useState(''); const [catSearch, setCatSearch] = useState(''); const [catStatus, setCatStatus] = useState('Semua'); const filteredCategories = items.filter((item) => item.nama.toLowerCase().includes(catSearch.toLowerCase()) && (catStatus === 'Semua' || (catStatus === 'Aktif' ? item.isActive : !item.isActive))); const [editing, setEditing] = useState<string | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [formOpen, setFormOpen] = useState(false); const [pendingDelete, setPendingDelete] = useState<{ id: string; nama: string } | null>(null)
  useEffect(() => onSnapshot(query(collection(db, 'categories'), orderBy('nama', 'asc')), (snap) => { setItems(snap.docs.map((item) => ({ id: item.id, nama: String(item.data().nama ?? ''), order: Number(item.data().order ?? 0), isActive: item.data().isActive !== false })).sort((a, b) => a.order - b.order || a.nama.localeCompare(b.nama))); setLoading(false) }, () => { setError('Kategori gagal dimuat.'); setLoading(false) }), [])
  const save = async (event: React.FormEvent) => { event.preventDefault(); const nama = name.trim(); if (!nama) return setError('Nama kategori wajib diisi.'); if (items.some((item) => item.id !== editing && item.nama.trim().toLowerCase() === nama.toLowerCase())) return setError('Nama kategori sudah digunakan. Gunakan nama lain.'); const order = orderValue.trim() === '' ? 0 : Number(orderValue); if (!Number.isInteger(order) || order < 0) return setError('Urutan harus berupa angka bulat 0 atau lebih.'); try { if (editing) await updateDoc(doc(db, 'categories', editing), { nama, order, updatedAt: new Date().toISOString() }); else await addDoc(collection(db, 'categories'), { nama, order, isActive: true, createdAt: new Date().toISOString() }); setName(''); setEditing(null); setFormOpen(false); setMessage('Kategori tersimpan.'); setError('') } catch { setError('Kategori gagal disimpan.') } }
  const toggle = async (item: { id: string; nama: string; isActive: boolean }) => { try { await updateDoc(doc(db, 'categories', item.id), { isActive: !item.isActive, updatedAt: new Date().toISOString() }); setMessage(item.isActive ? `Kategori "${item.nama}" dinonaktifkan dan disembunyikan dari landing page.` : `Kategori "${item.nama}" diaktifkan kembali.`) } catch { setError('Status kategori gagal diubah.') } }
  const confirmRemove = async () => { if (!pendingDelete) return; try { const usedByProducts = await getDocs(query(collection(db, 'products'), where('category', '==', pendingDelete.nama))); const usedByShowcase = await getDocs(query(collection(db, 'showcase_items'), where('category', '==', pendingDelete.nama))); if (!usedByProducts.empty || !usedByShowcase.empty) { setError(`Kategori "${pendingDelete.nama}" masih dipakai produk/etalase dan tidak dapat dihapus. Nonaktifkan saja kategori ini.`); setPendingDelete(null); return } await deleteDoc(doc(db, 'categories', pendingDelete.id)); setMessage('Kategori dihapus.') } catch { setError('Kategori gagal dihapus.') } finally { setPendingDelete(null) } }
  return <ShadcnAdminPage title="Kategori" eyebrow="MASTER DATA"><div className="admin-toolbar"><div className="admin-search"><label className="sr-only" htmlFor="category-search">Cari kategori</label><input id="category-search" value={catSearch} onChange={(event) => setCatSearch(event.target.value)} placeholder="Cari kategori..." /></div><select value={catStatus} onChange={(event) => setCatStatus(event.target.value)} aria-label="Filter status kategori"><option>Semua</option><option>Aktif</option><option>Nonaktif</option></select><button className="admin-primary" onClick={() => { setEditing(null); setName(''); setOrderValue(''); setError(''); setFormOpen(true) }}>Tambah kategori</button></div>{error && <p className="admin-error" role="alert">{error}</p>}{message && <p className="admin-success" role="status">{message}</p>}<Dialog open={formOpen} onOpenChange={(next) => { if (!next) { setFormOpen(false); setEditing(null); setName(''); setOrderValue('') } }}><DialogContent><DialogHeader><DialogTitle>{editing ? 'Ubah kategori' : 'Tambah kategori'}</DialogTitle><DialogDescription>Masukkan nama kategori, lalu simpan.</DialogDescription></DialogHeader><form onSubmit={save} className="admin-dialog-form"><label>Nama kategori<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Contoh: Bunga" /></label><label>Urutan tampil<input inputMode="numeric" value={orderValue} onChange={(event) => setOrderValue(event.target.value.replace(/\D/g, ''))} placeholder="0" /></label>{error && <p className="admin-error" role="alert">{error}</p>}<DialogFooter><Button type="button" variant="outline" onClick={() => { setFormOpen(false); setEditing(null); setName(''); setOrderValue('') }}>Batal</Button><Button type="submit">{editing ? 'Simpan perubahan' : 'Tambah kategori'}</Button></DialogFooter></form></DialogContent></Dialog><div className="admin-panel" style={{ padding: '8px 22px' }}>{loading ? <p className="admin-muted">Memuat kategori...</p> : filteredCategories.length === 0 ? <div className="admin-empty">{items.length === 0 ? 'Belum ada kategori. Tambahkan kategori pertama.' : 'Tidak ada kategori yang cocok dengan filter.'}</div> : (
<div className="admin-table-wrap" style={{ marginTop: 0 }}><table className="admin-data-table"><thead><tr><th>Nama</th><th>Urutan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
{filteredCategories.map((item) => <tr key={item.id}><td data-label="Nama"><strong>{item.nama}</strong></td><td data-label="Urutan">{item.order}</td><td data-label="Status"><span className="admin-status">{item.isActive ? 'Aktif' : 'Nonaktif'}</span></td><td data-label="Aksi"><div className="admin-table-actions"><IconActionButton label="Edit" onClick={() => { setEditing(item.id); setName(item.nama); setOrderValue(String(item.order)); setError(''); setFormOpen(true) }}><Pencil size={16} /></IconActionButton><IconActionButton label={item.isActive ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => { void toggle(item) }}><Power size={16} /></IconActionButton><IconActionButton label="Hapus" danger onClick={() => setPendingDelete(item)}><Trash2 size={16} /></IconActionButton></div></td></tr>)}
</tbody></table></div>)}
</div><AlertDialog open={pendingDelete !== null} onOpenChange={(next) => { if (!next) setPendingDelete(null) }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Hapus kategori?</AlertDialogTitle><AlertDialogDescription>Kategori "{pendingDelete?.nama}" akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Batal</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => { void confirmRemove() }}>Hapus</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></ShadcnAdminPage>
}

function ProductsPage() {
  const [items, setItems] = useState<{ id: string; nama: string; description: string; category: string; price: number; isActive: boolean; unit: string; sku: string; minimumStock: number; imageBase64: string }[]>([])
  const [categories, setCategories] = useState<string[]>([]); const [search, setSearch] = useState(''); const [filter, setFilter] = useState('Semua'); const [productStatus, setProductStatus] = useState('Semua'); const [open, setOpen] = useState(false); const [editing, setEditing] = useState<string | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [message, setMessage] = useState(''); const empty = { nama: '', description: '', category: '', price: '', isActive: true, unit: 'pcs', sku: '', minimumStock: '', imageBase64: '' }; const [form, setForm] = useState(empty); const [pendingDelete, setPendingDelete] = useState<{ id: string; nama: string } | null>(null)
  useEffect(() => { const stopProducts = onSnapshot(query(collection(db, 'products'), orderBy('nama', 'asc')), (snap) => { setItems(snap.docs.map((item) => ({ id: item.id, nama: String(item.data().nama ?? item.data().title ?? ''), description: String(item.data().description ?? ''), category: String(item.data().category ?? ''), price: Number(item.data().harga ?? item.data().price ?? 0), isActive: item.data().isActive !== false, unit: String(item.data().unit ?? 'pcs'), sku: String(item.data().sku ?? ''), minimumStock: Number(item.data().minimumStock ?? 0), imageBase64: String(item.data().imageBase64 ?? '') }))); setLoading(false) }, () => { setError('Produk gagal dimuat.'); setLoading(false) }); const stopCategories = onSnapshot(query(collection(db, 'categories'), orderBy('nama', 'asc')), (snap) => setCategories(snap.docs.map((item) => String(item.data().nama ?? '')).filter(Boolean))); return () => { stopProducts(); stopCategories() } }, [])
  const save = async (event: React.FormEvent) => { event.preventDefault(); const nama = form.nama.trim(); const price = Number(form.price); if (!nama) return setError('Nama produk wajib diisi.'); if (!Number.isInteger(price) || price < 0) return setError('Harga harus berupa angka rupiah yang valid.'); try { const data = { nama, description: form.description.trim(), category: form.category, price, harga: price, unit: form.unit.trim() || 'pcs', sku: form.sku.trim(), minimumStock: Number(form.minimumStock) || 0, imageBase64: form.imageBase64, isActive: form.isActive, updatedAt: new Date().toISOString() }; if (editing) await updateDoc(doc(db, 'products', editing), data); else await addDoc(collection(db, 'products'), { ...data, createdAt: new Date().toISOString() }); setForm(empty); setEditing(null); setOpen(false); setError(''); setMessage('Produk tersimpan.') } catch { setError('Produk gagal disimpan.') } }
  const filtered = items.filter((item) => `${item.nama} ${item.description}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'Semua' || item.category === filter) && (productStatus === 'Semua' || (productStatus === 'Aktif' ? item.isActive : !item.isActive)))
  const edit = (item: typeof items[number]) => { setEditing(item.id); setForm({ nama: item.nama, description: item.description, category: item.category, price: String(item.price), isActive: item.isActive, unit: item.unit, sku: item.sku, minimumStock: String(item.minimumStock), imageBase64: item.imageBase64 }); setOpen(true) }
  const toggle = async (item: typeof items[number]) => { try { await updateDoc(doc(db, 'products', item.id), { isActive: !item.isActive, updatedAt: new Date().toISOString() }); setMessage(item.isActive ? 'Produk dinonaktifkan.' : 'Produk diaktifkan.') } catch { setError('Status produk gagal diubah.') } }
  const confirmRemove = async () => { if (!pendingDelete) return; try { await deleteDoc(doc(db, 'products', pendingDelete.id)); setMessage('Produk dihapus.') } catch { setError('Produk gagal dihapus.') } finally { setPendingDelete(null) } }
  return <ShadcnAdminPage title="Produk" eyebrow="MASTER DATA"><div className="admin-toolbar"><div className="admin-search"><label className="sr-only" htmlFor="product-search">Cari produk</label><input id="product-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari produk..." /></div><Combobox ariaLabel="Filter kategori" className="min-w-44" options={[{ value: 'Semua', label: 'Semua' }, ...categories.map((c) => ({ value: c, label: c }))]} value={filter} onValueChange={setFilter} placeholder="Semua" searchPlaceholder="Cari kategori..." /><select value={productStatus} onChange={(event) => setProductStatus(event.target.value)} aria-label="Filter status produk"><option>Semua</option><option>Aktif</option><option>Nonaktif</option></select><button className="admin-primary" onClick={() => { setEditing(null); setForm(empty); setOpen(true) }}>Tambah produk</button></div>{error && <p className="admin-error" role="alert">{error}</p>}{message && <p className="admin-success" role="status">{message}</p>}<Dialog open={open} onOpenChange={(next) => { if (!next) { setOpen(false); setEditing(null); setForm(empty) } }}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{editing ? 'Ubah produk' : 'Tambah produk'}</DialogTitle><DialogDescription>Lengkapi data produk, lalu simpan.</DialogDescription></DialogHeader><form onSubmit={save} className="admin-product-form"><label>Nama produk<input required value={form.nama} onChange={(event) => setForm({ ...form, nama: event.target.value })} /></label><label>Kategori<Combobox className="w-full" clearLabel="Pilih kategori" options={categories.map((c) => ({ value: c, label: c }))} value={form.category} onValueChange={(v) => setForm({ ...form, category: v })} placeholder="Pilih kategori" searchPlaceholder="Cari kategori..." /></label><label>Harga (Rp)<input required inputMode="numeric" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value.replace(/\D/g, '') })} /></label><label>Satuan<input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="pcs" /></label><label>SKU (opsional)<input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} /></label><label>Stok minimum<input inputMode="numeric" value={form.minimumStock} onChange={(event) => setForm({ ...form, minimumStock: event.target.value.replace(/\D/g, '') })} placeholder="0" /></label><label className="admin-span-2">Foto produk<input type="file" accept="image/*" onChange={async (event) => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; try { const base64 = await fileToResizedBase64(file); setForm((prev) => ({ ...prev, imageBase64: base64 })) } catch (err) { setError(err instanceof Error ? err.message : 'Gambar gagal diproses.') } }} />{form.imageBase64 ? <span> Gambar tersimpan <button type="button" className="admin-row-action danger" onClick={() => setForm({ ...form, imageBase64: '' })}>Hapus gambar</button></span> : null}</label><label className="admin-span-2">Deskripsi<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><label className="admin-check"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /> Tampilkan produk</label>{error && <p className="admin-error" role="alert">{error}</p>}<DialogFooter><Button type="button" variant="outline" onClick={() => { setOpen(false); setEditing(null); setForm(empty) }}>Batal</Button><Button type="submit">{editing ? 'Simpan perubahan' : 'Simpan produk'}</Button></DialogFooter></form></DialogContent></Dialog><div className="admin-panel" style={{ padding: '8px 22px' }}>{loading ? <p className="admin-muted">Memuat produk...</p> : filtered.length === 0 ? <div className="admin-empty">Tidak ada produk yang cocok.</div> : (
<div className="admin-table-wrap" style={{ marginTop: 0 }}><table className="admin-data-table"><thead><tr><th>Produk</th><th>Kategori</th><th>Harga</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
{filtered.map((item) => <tr key={item.id}><td data-label="Produk"><div className="admin-cell-thumb">{item.imageBase64 ? <img src={item.imageBase64.startsWith('data:') ? item.imageBase64 : `data:image/jpeg;base64,${item.imageBase64}`} alt={item.nama} /> : null}<div><strong>{item.nama}</strong>{item.description && <span className="admin-cell-sub">{item.description}</span>}</div></div></td><td data-label="Kategori">{item.category || 'Tanpa kategori'}</td><td data-label="Harga">Rp {item.price.toLocaleString('id-ID')}</td><td data-label="Status"><span className="admin-status">{item.isActive ? 'Aktif' : 'Nonaktif'}</span></td><td data-label="Aksi"><div className="admin-table-actions"><IconActionButton label="Edit" onClick={() => edit(item)}><Pencil size={16} /></IconActionButton><IconActionButton label={item.isActive ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => toggle(item)}><Power size={16} /></IconActionButton><IconActionButton label="Hapus" danger onClick={() => setPendingDelete(item)}><Trash2 size={16} /></IconActionButton></div></td></tr>)}
</tbody></table></div>)}
</div><AlertDialog open={pendingDelete !== null} onOpenChange={(next) => { if (!next) setPendingDelete(null) }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Hapus produk?</AlertDialogTitle><AlertDialogDescription>Produk "{pendingDelete?.nama}" akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Batal</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => { void confirmRemove() }}>Hapus</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></ShadcnAdminPage>
}


export default function AdminApp() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [roleGate, setRoleGate] = useState<'checking' | 'allowed' | 'blocked'>('checking')
  useEffect(() => onAuthStateChanged(auth, (next) => { setUser(next); setLoading(false); if (!next) setRoleGate('checking') }), [])
  // Role minimal dari users/{uid}: owner/admin/florist/staff diizinkan.
  // Akun tanpa dokumen users (admin lama) tetap diizinkan; role public/customer atau nonaktif ditolak.
  useEffect(() => {
    if (!user) return
    setRoleGate('checking')
    return onSnapshot(doc(db, 'users', user.uid), (snap) => {
      if (!snap.exists()) { setRoleGate('allowed'); return }
      const data = snap.data()
      const role = String(data.role ?? '').toLowerCase()
      const blocked = data.isActive === false || role === 'public' || role === 'customer' || role === 'pelanggan'
      setRoleGate(blocked ? 'blocked' : 'allowed')
    }, () => setRoleGate('allowed'))
  }, [user])
  if (loading || (user && roleGate === 'checking')) return (
    <ShadcnAdminPage title="Memuat CMS..." eyebrow="XCLUSIVE GIFT">
      <div className="admin-loading-content" role="status" aria-live="polite">
        <span className="admin-loading-spinner" aria-hidden="true" />
        <span>Menyiapkan panel admin...</span>
      </div>
    </ShadcnAdminPage>
  )
  if (!user) return <Login onLogin={setUser} />
  if (roleGate === 'blocked') return (
    <main className="admin-login"><section className="admin-login-card">
      <p className="admin-kicker">AKSES DITOLAK</p>
      <h1>Akun tidak memiliki akses CMS</h1>
      <p className="admin-muted">Akun {user.email} tidak berperan sebagai owner, admin, atau florist, atau sudah dinonaktifkan. Hubungi pemilik toko bila ini keliru.</p>
      <button className="admin-primary" onClick={() => { void handleLogout() }}>Keluar</button>
    </section></main>
  )
  if (window.location.pathname === '/admin/categories') return <CategoriesPage />
  if (window.location.pathname === '/admin/products') return <ProductsPage />
  if (window.location.pathname === '/admin/showcase') return <ShowcasePage user={user} />
  if (window.location.pathname === '/admin/florist') return <FloristPage user={user} />
  if (window.location.pathname === '/admin/stock') return <StockPage user={user} />
  if (window.location.pathname === '/admin/orders/drafts') return <DraftsPage user={user} />
  if (window.location.pathname === '/admin/orders/transactions') return <TransactionsPage user={user} />
  if (window.location.pathname === '/admin/reports') return <ReportsPage />
  if (window.location.pathname === '/admin/reports/drafts') return <DraftRecapPage />
  if (window.location.pathname === '/admin/store-structure') return <StoreStructurePage />
  if (window.location.pathname === '/admin/settings/social-links') return <SocialLinksPage user={user} />
  return <Dashboard user={user} />
}


