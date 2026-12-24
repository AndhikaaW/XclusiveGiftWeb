import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { addDoc, collection, doc, onSnapshot, query, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { IconActionButton, ShadcnAdminPage, logAudit } from '../shared'
import { Pencil, Power } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface Florist { id: string; nama: string; isActive: boolean }

export default function FloristPage({ user }: { user?: User }) {
  const [items, setItems] = useState<Florist[]>([])
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'nonaktif'>('semua')
  const filteredItems = items.filter((item) =>
    (statusFilter === 'semua' || (statusFilter === 'aktif' ? item.isActive : !item.isActive)) &&
    item.nama.toLowerCase().includes(search.toLowerCase()))

  useEffect(() => onSnapshot(
    query(collection(db, 'florists')),
    (snap) => {
      const mapped = snap.docs.map((item) => ({ id: item.id, nama: String(item.data().nama ?? ''), isActive: item.data().isActive !== false }))
      mapped.sort((a, b) => a.nama.localeCompare(b.nama))
      setItems(mapped); setLoading(false)
    },
    () => { setError('Florist gagal dimuat.'); setLoading(false) },
  ), [])

  const openCreate = () => { setEditing(null); setName(''); setError(''); setFormOpen(true) }
  const openEdit = (item: Florist) => { setEditing(item.id); setName(item.nama); setError(''); setFormOpen(true) }
  const closeForm = () => { setFormOpen(false); setEditing(null); setName(''); setError('') }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const nama = name.trim()
    if (!nama) return setError('Nama florist wajib diisi.')
    if (items.some((item) => item.id !== editing && item.nama.trim().toLowerCase() === nama.toLowerCase())) {
      return setError(`Nama florist "${nama}" sudah digunakan. Gunakan nama lain.`)
    }
    setSaving(true)
    try {
      if (editing) {
        await updateDoc(doc(db, 'florists', editing), { nama, updatedAt: new Date().toISOString() })
        void logAudit('perbarui', 'florists', editing, user?.email, nama)
        setMessage('Florist diperbarui.')
      } else {
        const ref = await addDoc(collection(db, 'florists'), { nama, isActive: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
        void logAudit('tambah', 'florists', ref.id, user?.email, nama)
        setMessage('Florist ditambahkan.')
      }
      setError(''); closeForm()
    } catch { setError('Florist gagal disimpan.') } finally { setSaving(false) }
  }

  const toggle = async (item: Florist) => {
    try {
      await updateDoc(doc(db, 'florists', item.id), { isActive: !item.isActive, updatedAt: new Date().toISOString() })
      void logAudit(item.isActive ? 'nonaktifkan' : 'aktifkan', 'florists', item.id, user?.email, item.nama)
      setMessage(item.isActive ? `Florist "${item.nama}" dinonaktifkan. Riwayat transaksi tetap tersimpan.` : `Florist "${item.nama}" diaktifkan kembali.`)
      setError('')
    } catch { setError('Status florist gagal diubah.') }
  }

  return (
    <ShadcnAdminPage title="Florist" eyebrow="MASTER DATA">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="florist-search">Cari florist</label>
          <input id="florist-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama florist..." />
        </div>
        <button className="admin-primary" onClick={openCreate}>Tambah florist</button>
      </div>
      <div className="admin-chip-row" role="group" aria-label="Filter status florist">
        <button type="button" className="admin-chip" aria-pressed={statusFilter === 'semua'} onClick={() => setStatusFilter('semua')}>Semua ({items.length})</button>
        <button type="button" className="admin-chip" aria-pressed={statusFilter === 'aktif'} onClick={() => setStatusFilter('aktif')}>Aktif ({items.filter((i) => i.isActive).length})</button>
        <button type="button" className="admin-chip" aria-pressed={statusFilter === 'nonaktif'} onClick={() => setStatusFilter('nonaktif')}>Nonaktif ({items.filter((i) => !i.isActive).length})</button>
      </div>
      <p className="admin-muted" style={{ marginTop: 12 }}>Florist nonaktif tidak dapat dipilih untuk pesanan baru, tetapi riwayat transaksi lama tetap memakai nama yang tersimpan saat transaksi dibuat.</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}

      <Dialog open={formOpen} onOpenChange={(next) => { if (!next) closeForm() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah florist' : 'Tambah florist'}</DialogTitle>
            <DialogDescription>Masukkan nama florist, lalu simpan. Nama harus unik.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="admin-dialog-form">
            <label>Nama florist<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Sari" /></label>
            {error && <p className="admin-error" role="alert">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeForm}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : editing ? 'Simpan perubahan' : 'Tambah florist'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="admin-panel admin-list-panel">
        {loading ? <p className="admin-muted">Memuat florist...</p>
          : filteredItems.length === 0 ? <div className="admin-empty">{items.length === 0 ? 'Belum ada florist. Tambahkan florist pertama.' : 'Tidak ada florist yang cocok dengan filter.'}</div>
          : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Nama</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Nama"><strong>{item.nama}</strong></td>
                      <td data-label="Status"><span className="admin-status">{item.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                      <td data-label="Aksi"><div className="admin-table-actions">
                        <IconActionButton label="Edit" onClick={() => openEdit(item)}><Pencil size={16} /></IconActionButton>
                        <IconActionButton label={item.isActive ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => { void toggle(item) }}><Power size={16} /></IconActionButton>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </ShadcnAdminPage>
  )
}
