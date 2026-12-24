import { useEffect, useState } from 'react'
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../../firebase'
import { ShadcnAdminPage } from '../shared'

interface Florist { id: string; nama: string; isActive: boolean }

export default function StoreStructurePage() {
  const [florists, setFlorists] = useState<Florist[]>([])
  const [draftTasks, setDraftTasks] = useState<Map<string, number>>(new Map())
  const [orderCounts, setOrderCounts] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const stops = [
      onSnapshot(collection(db, 'florists'), (snap) => {
        const mapped = snap.docs.map((i) => ({ id: i.id, nama: String(i.data().nama ?? ''), isActive: i.data().isActive !== false }))
        mapped.sort((a, b) => a.nama.localeCompare(b.nama))
        setFlorists(mapped); setLoading(false)
      }, () => { setError('Struktur toko gagal dimuat.'); setLoading(false) }),
      onSnapshot(query(collection(db, 'draft_orders'), where('status', 'in', ['draft', 'submitted'])), (snap) => {
        const map = new Map<string, number>()
        snap.docs.forEach((i) => {
          const fid = i.data().assignedFlorist
          const status = String(i.data().status ?? '')
          if (typeof fid === 'string' && fid && (status === 'draft' || status === 'submitted')) map.set(fid, (map.get(fid) ?? 0) + 1)
        })
        setDraftTasks(map)
      }, () => undefined),
    ]
    void getDocs(collection(db, 'orders')).then((snap) => {
        const byId = new Map<string, number>()
        const byName = new Map<string, number>()
        snap.docs.forEach((i) => {
          const ids = Array.isArray(i.data().floristIds) ? (i.data().floristIds as string[]) : []
          ids.forEach((id) => byId.set(id, (byId.get(id) ?? 0) + 1))
          if (ids.length === 0 && typeof i.data().floristNames === 'string') {
            (i.data().floristNames as string).split(',').map((n: string) => n.trim()).filter(Boolean).forEach((n: string) => byName.set(n, (byName.get(n) ?? 0) + 1))
          }
        })
        const merged = new Map(byId)
        byName.forEach((count, name) => merged.set(`name:${name}`, count))
        setOrderCounts(merged)
      }).catch(() => undefined)
    return () => stops.forEach((s) => s())
  }, [])

  const active = florists.filter((f) => f.isActive && f.nama.toLowerCase().includes(search.toLowerCase()))
  const inactive = florists.filter((f) => !f.isActive && f.nama.toLowerCase().includes(search.toLowerCase()))
  const transactionsOf = (florist: Florist) => orderCounts.get(florist.id) ?? orderCounts.get(`name:${florist.nama}`) ?? 0



  return (
    <ShadcnAdminPage title="Struktur Toko" eyebrow="ORGANISASI">
      <p className="admin-muted" style={{ marginTop: 16 }}>
        Daftar florist dan beban kerjanya. Nama florist pada transaksi lama tetap memakai snapshot saat transaksi dibuat, sehingga mengedit florist tidak mengubah histori.
      </p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="store-search">Cari florist</label>
          <input id="store-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama florist..." />
        </div>
      </div>
      <div className="admin-panel admin-list-panel">
        {loading ? <p className="admin-muted">Memuat struktur toko...</p>
          : florists.length === 0 ? <div className="admin-empty">Belum ada florist. Tambahkan florist dari menu Florist.</div>
: (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Florist</th><th>Status</th><th>Tugas Draft Aktif</th><th>Transaksi Ditangani</th></tr></thead>
                <tbody>
                  {[...active, ...inactive].map((florist) => (
                    <tr key={florist.id}>
                      <td data-label="Florist"><strong>{florist.nama}</strong></td>
                      <td data-label="Status"><span className="admin-status">{florist.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                      <td data-label="Tugas Draft Aktif">{draftTasks.get(florist.id) ?? 0}</td>
                      <td data-label="Transaksi Ditangani">{transactionsOf(florist)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
      <div className="admin-toolbar">
        <a className="admin-secondary" href="/admin/florist" style={{ display: 'inline-flex', alignItems: 'center' }}>Kelola florist</a>
        <a className="admin-secondary" href="/admin/orders/drafts" style={{ display: 'inline-flex', alignItems: 'center' }}>Lihat draft pesanan</a>
      </div>
    </ShadcnAdminPage>
  )
}
