import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { IconActionButton, ShadcnAdminPage, fileToResizedBase64, imageSrc, logAudit } from '../shared'
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

interface ShowcaseItem {
  id: string
  title: string
  description: string
  imageBase64: string
  category: string
  order: number
  isActive: boolean
  sourceUrl: string
}

const emptyForm = { title: '', description: '', category: '', order: '', isActive: true, imageBase64: '', sourceUrl: '' }

function validateSourceUrl(value: string): string | null {
  if (!value.trim()) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:') return 'Link harus menggunakan HTTPS.'
    const host = url.hostname.toLowerCase()
    if (!['instagram.com', 'www.instagram.com', 'tiktok.com', 'www.tiktok.com'].includes(host)) return 'Link hanya boleh dari Instagram atau TikTok.'
    return null
  } catch { return 'Link Instagram/TikTok tidak valid.' }
}

export default function ShowcasePage({ user }: { user?: User }) {
  const [items, setItems] = useState<ShowcaseItem[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('Semua')
  const [showcaseStatusFilter, setShowcaseStatusFilter] = useState('Semua')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [imageBusy, setImageBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ShowcaseItem | null>(null)

  useEffect(() => {
    const stopItems = onSnapshot(
      collection(db, 'showcase_items'),
      (snap) => {
        const mapped = snap.docs.map((item) => ({
          id: item.id,
          title: String(item.data().title ?? ''),
          description: String(item.data().description ?? ''),
          imageBase64: String(item.data().imageBase64 ?? ''),
          category: String(item.data().category ?? ''),
          order: typeof item.data().order === 'number' ? item.data().order : Number(item.data().order ?? 0) || 0,
          isActive: item.data().isActive === true,
          sourceUrl: String(item.data().sourceUrl ?? ''),
        }))
        mapped.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
        setItems(mapped)
        setLoading(false)
      },
      () => { setError('Item etalase gagal dimuat.'); setLoading(false) },
    )
    const stopCategories = onSnapshot(
      query(collection(db, 'categories'), orderBy('nama', 'asc')),
      (snap) => setCategories(snap.docs.map((item) => String(item.data().nama ?? '')).filter(Boolean)),
      () => undefined,
    )
    return () => { stopItems(); stopCategories() }
  }, [])

  const nextOrder = items.reduce((max, item) => Math.max(max, item.order), 0) + 1
  const categoryOptions = [...new Set([...categories, ...items.map((i) => i.category).filter(Boolean)])]
  const filtered = items.filter((item) =>
    `${item.title} ${item.description} ${item.category}`.toLowerCase().includes(search.toLowerCase()) &&
    (filter === 'Semua' || item.category === filter) &&
    (showcaseStatusFilter === 'Semua' || (showcaseStatusFilter === 'Aktif' ? item.isActive : !item.isActive)))
  const activeCount = items.filter((item) => item.isActive).length

  const openCreate = () => {
    setEditing(null)
    setForm({ ...emptyForm, order: String(nextOrder) })
    setError('')
    setFormOpen(true)
  }

  const openEdit = (item: ShowcaseItem) => {
    setEditing(item.id)
    setForm({
      title: item.title, description: item.description, category: item.category,
      order: String(item.order), isActive: item.isActive, imageBase64: item.imageBase64,
      sourceUrl: item.sourceUrl,
    })
    setError('')
    setFormOpen(true)
  }

  const closeForm = () => { setFormOpen(false); setEditing(null); setForm(emptyForm); setError('') }

  const onPickImage = async (file: File | undefined) => {
    if (!file) return
    setImageBusy(true)
    setError('')
    try {
      const base64 = await fileToResizedBase64(file)
      setForm((prev) => ({ ...prev, imageBase64: base64 }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gambar gagal diproses.')
    } finally { setImageBusy(false) }
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const title = form.title.trim()
    if (!title) return setError('Judul item wajib diisi.')
    const sourceUrl = form.sourceUrl.trim()
    const sourceError = validateSourceUrl(sourceUrl)
    if (sourceError) return setError(sourceError)
    const orderValue = form.order.trim() === '' ? nextOrder : Number(form.order)
    if (!Number.isInteger(orderValue) || orderValue < 0) return setError('Urutan harus berupa angka bulat 0 atau lebih.')
    setSaving(true)
    try {
      const data = {
        title,
        description: form.description.trim(),
        category: form.category.trim(),
        order: orderValue,
        isActive: form.isActive,
        imageBase64: form.imageBase64.replace(/^data:image\/\w+;base64,/, ''),
        sourceUrl,
        updatedAt: new Date().toISOString(),
      }
      if (editing) {
        await updateDoc(doc(db, 'showcase_items', editing), data)
        void logAudit('perbarui', 'showcase_items', editing, user?.email, title)
        setMessage('Item etalase diperbarui.')
      } else {
        const ref = await addDoc(collection(db, 'showcase_items'), { ...data, createdAt: new Date().toISOString() })
        void logAudit('tambah', 'showcase_items', ref.id, user?.email, title)
        setMessage(form.isActive ? 'Item etalase ditambahkan dan tampil di landing page.' : 'Item etalase ditambahkan sebagai nonaktif.')
      }
      setError('')
      closeForm()
    } catch {
      setError('Item etalase gagal disimpan.')
    } finally { setSaving(false) }
  }

  const toggle = async (item: ShowcaseItem) => {
    try {
      await updateDoc(doc(db, 'showcase_items', item.id), { isActive: !item.isActive, updatedAt: new Date().toISOString() })
      void logAudit(item.isActive ? 'nonaktifkan' : 'aktifkan', 'showcase_items', item.id, user?.email, item.title)
      setMessage(item.isActive ? `Item "${item.title}" dinonaktifkan dan disembunyikan dari landing page.` : `Item "${item.title}" diaktifkan dan tampil di landing page.`)
      setError('')
    } catch { setError('Status item gagal diubah.') }
  }

  const confirmRemove = async () => {
    if (!pendingDelete) return
    try {
      await deleteDoc(doc(db, 'showcase_items', pendingDelete.id))
      void logAudit('hapus', 'showcase_items', pendingDelete.id, user?.email, pendingDelete.title)
      setMessage('Item etalase dihapus.')
      setError('')
    } catch { setError('Item etalase gagal dihapus.') } finally { setPendingDelete(null) }
  }

  return (
    <ShadcnAdminPage title="Etalase" eyebrow="PUBLIKASI LANDING">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="showcase-search">Cari item etalase</label>
          <input id="showcase-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari judul, deskripsi, kategori..." />
        </div>
        <Combobox ariaLabel="Filter kategori etalase" className="min-w-44" options={[{ value: 'Semua', label: 'Semua' }, ...categoryOptions.map((c) => ({ value: c, label: c }))]} value={filter} onValueChange={setFilter} placeholder="Semua" searchPlaceholder="Cari kategori..." />
        <select value={showcaseStatusFilter} onChange={(e) => setShowcaseStatusFilter(e.target.value)} aria-label="Filter status etalase">
          <option value="Semua">Semua status</option>
          <option value="Aktif">Aktif</option>
          <option value="Nonaktif">Nonaktif</option>
        </select>
        <button className="admin-primary" onClick={openCreate}>Tambah item</button>
      </div>
      <p className="admin-muted" style={{ marginTop: 12 }}>
        {loading ? 'Memuat item etalase...' : `${activeCount} dari ${items.length} item aktif tampil di landing page. Item nonaktif disembunyikan dari pengunjung.`}
      </p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}

      <div className="admin-panel" style={{ padding: '8px 22px' }}>
        {loading ? <p className="admin-muted">Memuat item etalase...</p>
          : filtered.length === 0 ? <div className="admin-empty">{items.length === 0 ? 'Belum ada item etalase. Tambahkan item pertama agar tampil di landing page.' : 'Tidak ada item yang cocok dengan pencarian/filter.'}</div>
          : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Item</th><th>Kategori</th><th>Urutan</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Item"><div className="admin-cell-thumb">
                        {item.imageBase64 ? <img src={imageSrc(item.imageBase64)} alt={item.title} /> : <span className="admin-thumb-placeholder" aria-hidden="true">Tanpa gambar</span>}
                        <div><strong>{item.title}</strong>{item.description && <span className="admin-cell-sub">{item.description}</span>}</div>
                      </div></td>
                      <td data-label="Kategori">{item.category || 'Tanpa kategori'}</td>
                      <td data-label="Urutan">{item.order}</td>
                      <td data-label="Status"><span className="admin-status">{item.isActive ? 'Aktif · tampil di landing' : 'Nonaktif · tersembunyi'}</span></td>
                      <td data-label="Aksi"><div className="admin-table-actions">
                        <IconActionButton label="Edit" onClick={() => openEdit(item)}><Pencil size={16} /></IconActionButton>
                        <IconActionButton label={item.isActive ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => { void toggle(item) }}>{item.isActive ? <EyeOff size={16} /> : <Eye size={16} />}</IconActionButton>
                        <IconActionButton label="Hapus" danger onClick={() => setPendingDelete(item)}><Trash2 size={16} /></IconActionButton>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>

      <Dialog open={formOpen} onOpenChange={(next) => { if (!next) closeForm() }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah item etalase' : 'Tambah item etalase'}</DialogTitle>
            <DialogDescription>Item aktif langsung tampil di landing page.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="admin-product-form">
            <label>Judul<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Buket Mawar Merah" /></label>
            <label>Kategori
              <Combobox className="w-full" allowCustom options={categoryOptions.map((c) => ({ value: c, label: c }))} value={form.category} onValueChange={(v) => setForm({ ...form, category: v })} placeholder="Pilih atau tulis kategori" searchPlaceholder="Cari atau tulis kategori..." />
            </label>
             <label className="admin-span-2">Deskripsi<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
             <label className="admin-span-2">Link Instagram/TikTok (opsional)<input type="url" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="https://www.instagram.com/p/..." /></label>
            <label>Urutan tampil<input inputMode="numeric" value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value.replace(/\D/g, '') })} placeholder={String(nextOrder)} /></label>
            <label className="admin-check"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Aktif (tampil di landing page)</label>
            <label className="admin-span-2">Gambar
              <input type="file" accept="image/*" disabled={imageBusy} onChange={(e) => { void onPickImage(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            {imageBusy && <p className="admin-muted admin-span-2">Memproses gambar...</p>}
            {form.imageBase64 && (
              <div className="admin-span-2 admin-showcase-previewbox">
                <img src={imageSrc(form.imageBase64)} alt="Pratinjau gambar item" className="admin-showcase-previewimg" />
                <button type="button" className="admin-row-action danger" onClick={() => setForm({ ...form, imageBase64: '' })}>Hapus gambar</button>
              </div>
            )}
            {error && <p className="admin-error admin-span-2" role="alert">{error}</p>}
            <DialogFooter className="admin-span-2">
              <Button type="button" variant="outline" onClick={closeForm}>Batal</Button>
              <Button type="submit" disabled={saving || imageBusy}>{saving ? 'Menyimpan...' : editing ? 'Simpan perubahan' : 'Tambah item'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(next) => { if (!next) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus item etalase?</AlertDialogTitle>
            <AlertDialogDescription>Item &quot;{pendingDelete?.title}&quot; akan dihapus permanen dari etalase dan landing page. Tindakan ini tidak bisa dibatalkan. Untuk menyembunyikan sementara, gunakan Nonaktifkan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => { void confirmRemove() }}>Hapus</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ShadcnAdminPage>
  )
}
