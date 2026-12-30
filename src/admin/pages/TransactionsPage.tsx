import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, serverTimestamp, updateDoc, type QueryDocumentSnapshot } from 'firebase/firestore'
import { db } from '../../firebase'
import { IconActionButton, ShadcnAdminPage, formatDateTimeValue, formatRupiah, logAudit, parseDateValue } from '../shared'
import { Eye, ReceiptText, Trash2 } from 'lucide-react'
import { deductReserved } from '../inventoryOps'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

interface OrderLine { id?: string; nama: string; harga: number; quantity: number; category?: string }
interface OrderItem {
  id: string; referenceNumber: string; namaPelanggan: string; budget: number; totalHarga: number
  products: OrderLine[]; floristNames: string; categoryNames: string; status: string
  linkedDraftOrderId: string | null; createdAt: unknown
}
interface ProductOption { id: string; nama: string; price: number; category: string }
interface DraftOption { id: string; customerName: string; budget: number; buketType: string; status: string; reservedInventory: Record<string, number>; assignedFlorist: string | null }

type Line = { productId: string; qty: string; harga: string }

function makeReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  bytes.forEach((b) => { out += chars[b % chars.length] })
  return out
}

export default function TransactionsPage({ user }: { user?: User }) {
  const [items, setItems] = useState<OrderItem[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [florists, setFlorists] = useState<{ id: string; nama: string }[]>([])
  const [drafts, setDrafts] = useState<DraftOption[]>([])
  const [search, setSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [detail, setDetail] = useState<OrderItem | null>(null)
  const [pendingDelete, setPendingDelete] = useState<OrderItem | null>(null)
  const [namaPelanggan, setNamaPelanggan] = useState('')
  const [budget, setBudget] = useState('')
  const [selectedFloristIds, setSelectedFloristIds] = useState<string[]>([])
  const [txStatusFilter, setTxStatusFilter] = useState('Semua')
  const [txFloristFilter, setTxFloristFilter] = useState('Semua')
  const [txCategoryFilter, setTxCategoryFilter] = useState('Semua')
  const [txSortBy, setTxSortBy] = useState('date-desc')
  const [, setLines] = useState<Line[]>([])
  const [selectedDraftId, setSelectedDraftId] = useState('')
  const [modalCost, setModalCost] = useState('')
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    const stops = [
      onSnapshot(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(30)), (snap) => {
        const mapped: OrderItem[] = snap.docs.map((item) => {
          const d = item.data()
          return {
            id: item.id,
            referenceNumber: String(d.referenceNumber ?? ''),
            namaPelanggan: String(d.namaPelanggan ?? ''),
            budget: Number(d.budget ?? 0),
            totalHarga: Number(d.totalHarga ?? 0),
            products: Array.isArray(d.products) ? (d.products as OrderLine[]) : [],
            floristNames: String(d.floristNames ?? ''),
            categoryNames: String(d.categoryNames ?? ''),
            status: String(d.status ?? 'selesai'),
            linkedDraftOrderId: (d.linkedDraftOrderId as string | null) ?? null,
            createdAt: d.createdAt,
          }
        })
        mapped.sort((a, b) => (parseDateValue(b.createdAt)?.getTime() ?? 0) - (parseDateValue(a.createdAt)?.getTime() ?? 0))
        setItems(mapped); setLastDoc(snap.docs[snap.docs.length - 1] ?? null); setHasMore(snap.docs.length === 30); setLoading(false)
      }, () => { setError('Transaksi gagal dimuat.'); setLoading(false) }),
      onSnapshot(collection(db, 'florists'), (snap) => setFlorists(snap.docs.map((i) => ({ id: i.id, nama: String(i.data().nama ?? ''), isActive: i.data().isActive !== false } as { id: string; nama: string; isActive: boolean })).filter((f) => f.isActive && f.nama)), () => undefined),
    ]
    return () => stops.forEach((s) => s())
  }, [])

  const loadMore = async () => {
    if (!lastDoc || loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const snap = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), startAfter(lastDoc), limit(30)))
      const mapped = snap.docs.map((item) => { const d = item.data(); return { id: item.id, referenceNumber: String(d.referenceNumber ?? ''), namaPelanggan: String(d.namaPelanggan ?? ''), budget: Number(d.budget ?? 0), totalHarga: Number(d.totalHarga ?? 0), products: Array.isArray(d.products) ? d.products as OrderLine[] : [], floristNames: String(d.floristNames ?? ''), categoryNames: String(d.categoryNames ?? ''), status: String(d.status ?? 'selesai'), linkedDraftOrderId: (d.linkedDraftOrderId as string | null) ?? null, createdAt: d.createdAt } })
      setItems((prev) => [...prev, ...mapped]); setLastDoc(snap.docs[snap.docs.length - 1] ?? lastDoc); setHasMore(snap.docs.length === 30)
    } finally { setLoadingMore(false) }
  }

  // Produk (berisi foto base64) & daftar draft hanya dimuat saat form dibuka,
  // agar daftar transaksi tidak menunggu belasan MB data yang belum dibutuhkan.
  const needsFormData = formOpen || new URLSearchParams(window.location.search).has('draftId')
  useEffect(() => {
    if (!needsFormData) return
    const stops = [
      onSnapshot(collection(db, 'products'), (snap) => setProducts(snap.docs.map((i) => ({ id: i.id, nama: String(i.data().nama ?? ''), price: Number(i.data().harga ?? i.data().price ?? 0), category: String(i.data().category ?? '') })).sort((a, b) => a.nama.localeCompare(b.nama))), () => undefined),
      onSnapshot(collection(db, 'draft_orders'), (snap) => setDrafts(snap.docs.map((i) => ({
        id: i.id, customerName: String(i.data().customerName ?? ''), budget: Number(i.data().budget ?? 0),
        buketType: String(i.data().buketType ?? ''), status: String(i.data().status ?? ''),
        reservedInventory: (i.data().reservedInventory ?? {}) as Record<string, number>,
        assignedFlorist: (i.data().assignedFlorist as string | null) ?? null,
      })).filter((d) => d.status === 'submitted' || d.status === 'confirmed')), () => undefined),
    ]
    return () => stops.forEach((s) => s())
  }, [needsFormData])

  // Prefill dari Draft Pesanan (?draftId=...)
  useEffect(() => {
    const draftId = new URLSearchParams(window.location.search).get('draftId')
    if (!draftId) return
    setFormOpen(true)
    setModalCost('')
    const draft = drafts.find((d) => d.id === draftId)
    if (draft) {
      setSelectedDraftId(draft.id)
      setNamaPelanggan(draft.customerName)
      setBudget(String(draft.budget))
      if (draft.assignedFlorist) setSelectedFloristIds([draft.assignedFlorist])
      return
    }
    void getDoc(doc(db, 'draft_orders', draftId)).then((snap) => {
      if (!snap.exists()) return setError('Draft pesanan tidak ditemukan.')
      const data = snap.data()
      setSelectedDraftId(snap.id)
      setNamaPelanggan(String(data.customerName ?? ''))
      setBudget(String(data.budget ?? 0))
      const assigned = data.assignedFlorist
      if (typeof assigned === 'string' && assigned) setSelectedFloristIds([assigned])
    }).catch(() => setError('Draft pesanan gagal dimuat.'))
  }, [drafts])


  const txStatusOptions = [...new Set(items.map((i) => i.status || 'selesai'))].sort()
  const txFloristOptions = [...new Set(items.flatMap((i) => i.floristNames.split(',').map((n) => n.trim()).filter(Boolean)))].sort()
  const txCategoryOptions = [...new Set(items.flatMap((i) => i.categoryNames.split(',').map((n) => n.trim()).filter(Boolean)))].sort()
  const filtered = items.filter((item) => {
    const date = parseDateValue(item.createdAt)
    if (startDate && (!date || date < new Date(`${startDate}T00:00:00`))) return false
    if (endDate && (!date || date > new Date(`${endDate}T23:59:59`))) return false
    if (txStatusFilter !== 'Semua' && (item.status || 'selesai') !== txStatusFilter) return false
    if (txFloristFilter !== 'Semua' && !item.floristNames.split(',').map((n) => n.trim()).includes(txFloristFilter)) return false
    if (txCategoryFilter !== 'Semua' && !item.categoryNames.split(',').map((n) => n.trim()).includes(txCategoryFilter)) return false
    return `${item.namaPelanggan} ${item.referenceNumber}`.toLowerCase().includes(search.toLowerCase())
  })
  const sortedFiltered = [...filtered].sort((a, b) => {
    switch (txSortBy) {
      case 'date-asc': return (parseDateValue(a.createdAt)?.getTime() ?? 0) - (parseDateValue(b.createdAt)?.getTime() ?? 0)
      case 'total-desc': return (b.budget || b.totalHarga) - (a.budget || a.totalHarga)
      case 'total-asc': return (a.budget || a.totalHarga) - (b.budget || b.totalHarga)
      default: return (parseDateValue(b.createdAt)?.getTime() ?? 0) - (parseDateValue(a.createdAt)?.getTime() ?? 0)
    }
  })
  const resetTxFilters = () => { setSearch(''); setStartDate(''); setEndDate(''); setTxStatusFilter('Semua'); setTxFloristFilter('Semua'); setTxCategoryFilter('Semua'); setTxSortBy('date-desc') }

  const closeForm = () => { setFormOpen(false); setNamaPelanggan(''); setBudget(''); setModalCost(''); setSelectedFloristIds([]); setSelectedDraftId(''); setLines([]); setError('') }
  const productNames = new Map(products.map((p) => [p.id, p.nama]))
  const openTransactionFor = (item: OrderItem) => { setNamaPelanggan(item.namaPelanggan); setBudget(String(item.budget)); setModalCost(String(item.totalHarga)); setError(''); setFormOpen(true) }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (namaPelanggan.trim().length < 1) return setError('Nama pelanggan wajib diisi.')
    const budgetValue = Number(budget)
    if (!Number.isInteger(budgetValue) || budgetValue < 0) return setError('Budget harus berupa angka rupiah yang valid.')
    const costValue = Number(modalCost)
    if (!Number.isInteger(costValue) || costValue < 0) return setError('Total modal harus berupa angka rupiah yang valid.')
    const selectedProducts: OrderLine[] = []
    const floristNames = selectedFloristIds.map((id) => florists.find((f) => f.id === id)?.nama).filter(Boolean).join(', ')
    const categoryNames = [...new Set(selectedProducts.map((p) => p.category).filter(Boolean))].join(', ')
    const draft = drafts.find((d) => d.id === selectedDraftId)
    const referenceNumber = makeReference()
    setSaving(true)
    try {
      const ref = await addDoc(collection(db, 'orders'), {
        referenceNumber,
        namaPelanggan: namaPelanggan.trim(),
        budget: budgetValue,
        products: selectedProducts,
        totalHarga: costValue,
        createdAt: serverTimestamp(),
        status: 'selesai',
        floristNames, floristIds: selectedFloristIds, categoryNames,
        linkedDraftOrderId: draft ? draft.id : null,
        createdBy: user?.email ?? '',
      })
      void logAudit('tambah', 'orders', ref.id, user?.email, `${referenceNumber} · ${namaPelanggan.trim()}`)
      let warning = ''
      if (draft && draft.status === 'submitted') {
        try {
          await deductReserved(draft.reservedInventory, productNames, { email: user?.email, label: `Transaksi ${referenceNumber}` })
          const ts = new Date().toISOString()
          await updateDoc(doc(db, 'draft_orders', draft.id), { status: 'confirmed', confirmedAt: ts, updatedAt: ts })
        } catch (err) {
          warning = ` Transaksi tersimpan, tetapi konfirmasi draft gagal: ${err instanceof Error ? err.message : 'stok tidak mencukupi'}. Periksa kembali draft terkait.`
        }
      }
      setMessage(`Transaksi ${referenceNumber} tersimpan.${warning}`)
      setError('')
      closeForm()
    } catch {
      setError('Transaksi gagal disimpan.')
    } finally { setSaving(false) }
  }

  const confirmRemove = async () => {
    const item = pendingDelete
    if (!item) return
    setPendingDelete(null)
    try {
      await deleteDoc(doc(db, 'orders', item.id))
      void logAudit('hapus', 'orders', item.id, user?.email, item.referenceNumber)
      setMessage('Transaksi dihapus. Stok yang sudah terpotong tidak dikembalikan otomatis.')
      setError('')
    } catch { setError('Transaksi gagal dihapus.') }
  }

  return (
    <ShadcnAdminPage title="Transaksi" eyebrow="OPERASIONAL">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="tx-search">Cari transaksi</label>
          <input id="tx-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama pelanggan / referensi..." />
        </div>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>Dari<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={{ minHeight: 44, border: '1px solid #c2e6e4', borderRadius: 10, padding: '6px 10px' }} /></label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>Sampai<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={{ minHeight: 44, border: '1px solid #c2e6e4', borderRadius: 10, padding: '6px 10px' }} /></label>
      </div>
      <div className="admin-filter-bar">
        <label className="admin-filter-field">Status
          <select value={txStatusFilter} onChange={(e) => setTxStatusFilter(e.target.value)} aria-label="Filter status transaksi">
            <option value="Semua">Semua status</option>
            {txStatusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="admin-filter-field">Florist
          <select value={txFloristFilter} onChange={(e) => setTxFloristFilter(e.target.value)} aria-label="Filter florist transaksi">
            <option value="Semua">Semua florist</option>
            {txFloristOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="admin-filter-field">Kategori
          <select value={txCategoryFilter} onChange={(e) => setTxCategoryFilter(e.target.value)} aria-label="Filter kategori transaksi">
            <option value="Semua">Semua kategori</option>
            {txCategoryOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="admin-filter-field">Urutkan
          <select value={txSortBy} onChange={(e) => setTxSortBy(e.target.value)} aria-label="Urutan transaksi">
            <option value="date-desc">Tanggal terbaru</option>
            <option value="date-asc">Tanggal terlama</option>
            <option value="total-desc">Total tertinggi</option>
            <option value="total-asc">Total terendah</option>
          </select>
        </label>
        <button type="button" className="admin-secondary" onClick={resetTxFilters}>Reset filter</button>
      </div>
      <p className="admin-muted" style={{ marginTop: 10 }}>Menampilkan {sortedFiltered.length} dari {items.length} transaksi.</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}

      <div className="admin-panel admin-list-panel">
        {loading ? <p className="admin-muted">Memuat transaksi...</p>
          : filtered.length === 0 ? <div className="admin-empty">{items.length === 0 ? 'Belum ada transaksi.' : 'Tidak ada transaksi pada rentang/filter ini.'}</div>
          : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Pelanggan</th><th>Status</th><th>Referensi</th><th>Tanggal</th><th>Florist</th><th>Total</th><th>Aksi</th></tr></thead>
                <tbody>
                  {sortedFiltered.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Pelanggan"><strong>{item.namaPelanggan}</strong></td>
                      <td data-label="Status"><span className="admin-status">{item.status || 'selesai'}</span></td>
                      <td data-label="Referensi">{item.referenceNumber || '-'}</td>
                       <td data-label="Tanggal">{formatDateTimeValue(item.createdAt)}</td>
                      <td data-label="Florist">{item.floristNames || 'Tanpa florist'}</td>
                      <td data-label="Total">{formatRupiah(item.budget || item.totalHarga)}</td>
                      <td data-label="Aksi"><div className="admin-table-actions">
                         <IconActionButton label="Buat transaksi dari pelanggan ini" onClick={() => openTransactionFor(item)}><ReceiptText size={16} /></IconActionButton>
                         <IconActionButton label="Detail" onClick={() => setDetail(item)}><Eye size={16} /></IconActionButton>
                        <IconActionButton label="Hapus" danger onClick={() => setPendingDelete(item)}><Trash2 size={16} /></IconActionButton>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
        </div>
           )}
       </div>
       {hasMore && <button type="button" className="admin-secondary" disabled={loadingMore} onClick={() => { void loadMore() }}>{loadingMore ? 'Memuat...' : 'Muat lebih banyak (30 transaksi berikutnya)'}</button>}

      <Dialog open={formOpen} onOpenChange={(next) => { if (!next) closeForm() }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Buat transaksi</DialogTitle>
             <DialogDescription>Informasi pelanggan mengikuti transaksi yang dipilih. Isi florist serta total modal pembuatan buket.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="admin-form-grid">
             <label>Nama pelanggan<input required value={namaPelanggan} onChange={(e) => setNamaPelanggan(e.target.value)} /></label>
             <label>Budget pelanggan (Rp)<input required readOnly inputMode="numeric" value={budget} /></label>
            <fieldset className="admin-span-2" style={{ display: 'grid', gap: 8, border: '1px solid #c2e6e4', borderRadius: 12, padding: 12 }}>
              <legend style={{ fontSize: 13, fontWeight: 600, color: '#164e4e', padding: '0 6px' }}>Florist yang menangani</legend>
              {florists.length === 0 ? <p className="admin-muted">Belum ada florist aktif.</p> : florists.map((f) => (
                <label key={f.id} className="admin-check">
                  <input type="checkbox" checked={selectedFloristIds.includes(f.id)} onChange={(e) => setSelectedFloristIds(e.target.checked ? [...selectedFloristIds, f.id] : selectedFloristIds.filter((id) => id !== f.id))} />
                  {f.nama}
                </label>
              ))}
            </fieldset>

             <label className="admin-span-2">Total modal pembuatan buket (Rp)<input required inputMode="numeric" value={modalCost} onChange={(e) => setModalCost(e.target.value.replace(/\D/g, ''))} /></label>
             <p className="admin-muted admin-span-2">Hasil bersih: <strong>{formatRupiah(Math.max(0, Number(budget || 0) - Number(modalCost || 0)))}</strong></p>

            {error && <p className="admin-error admin-span-2" role="alert">{error}</p>}
            <DialogFooter className="admin-span-2">
              <Button type="button" variant="outline" onClick={closeForm}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan transaksi'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={detail !== null} onOpenChange={(next) => { if (!next) setDetail(null) }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detail transaksi {detail?.referenceNumber || ''}</DialogTitle>
            <DialogDescription>{detail ? `${detail.namaPelanggan} · ${detail.status || 'selesai'}` : ''}</DialogDescription>
          </DialogHeader>
          {detail && (
            <>
              <dl className="admin-detail-list">
                 <div><dt>Tanggal</dt><dd>{formatDateTimeValue(detail.createdAt)}</dd></div>
                <div><dt>Pelanggan</dt><dd>{detail.namaPelanggan}</dd></div>
                <div><dt>Budget</dt><dd>{formatRupiah(detail.budget)}</dd></div>
                <div><dt>Total harga produk</dt><dd>{formatRupiah(detail.totalHarga)}</dd></div>
                <div><dt>Selisih (budget − produk)</dt><dd>{formatRupiah(detail.budget - detail.totalHarga)}</dd></div>
                <div><dt>Florist</dt><dd>{detail.floristNames || '-'}</dd></div>
                <div><dt>Kategori</dt><dd>{detail.categoryNames || '-'}</dd></div>
                <div><dt>Status</dt><dd>{detail.status || 'selesai'}</dd></div>
                {detail.linkedDraftOrderId && <div><dt>Draft terkait</dt><dd>{detail.linkedDraftOrderId.slice(0, 8).toUpperCase()}</dd></div>}
              </dl>
              <h3 style={{ margin: '14px 0 6px', color: '#164e4e' }}>Produk</h3>
              {detail.products.length === 0 ? <p className="admin-muted">Tidak ada rincian produk pada transaksi ini.</p> : (
                <div className="admin-table-wrap" style={{ marginTop: 0 }}>
                  <table className="admin-data-table">
                    <thead><tr><th>Produk</th><th>Jumlah</th><th>Harga satuan</th><th>Subtotal</th></tr></thead>
                    <tbody>
                      {detail.products.map((line, i) => (
                        <tr key={i}><td data-label="Produk">{line.nama}</td><td data-label="Jumlah">{line.quantity}</td><td data-label="Harga Satuan">{formatRupiah(Number(line.harga ?? 0))}</td><td data-label="Subtotal">{formatRupiah(Number(line.harga ?? 0) * Number(line.quantity ?? 1))}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <DialogFooter><Button variant="outline" onClick={() => setDetail(null)}>Tutup</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(next) => { if (!next) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus transaksi?</AlertDialogTitle>
            <AlertDialogDescription>Transaksi &quot;{pendingDelete?.namaPelanggan}&quot; ({pendingDelete?.referenceNumber}) akan dihapus permanen dan ikut hilang dari rekap. Stok yang sudah terpotong tidak dikembalikan otomatis. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription>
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
