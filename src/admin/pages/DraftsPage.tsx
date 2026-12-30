import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, startAfter, type QueryConstraint, type QueryDocumentSnapshot, updateDoc, where } from 'firebase/firestore'
import { db } from '../../firebase'
import { IconActionButton, ShadcnAdminPage, fileToResizedBase64, formatDateTimeValue, formatScheduledDateTime, formatRupiah, formatNumberInput, parseNumberInput, imageSrc, logAudit } from '../shared'
import { CheckCircle2, Eye, Pencil, ReceiptText, Send, Trash2, X } from 'lucide-react'
import { applyReservationDelta } from '../inventoryOps'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

export type DraftStatus = 'draft' | 'submitted' | 'confirmed' | 'completed' | 'rejected'
const statusLabels: Record<DraftStatus, string> = { draft: 'Draft', submitted: 'Submitted', confirmed: 'Dikonfirmasi', completed: 'Selesai', rejected: 'Ditolak' }
const statusKeys = Object.keys(statusLabels) as DraftStatus[]

interface DraftItem {
  id: string; customerName: string; whatsappNumber: string; buketType: string; budget: number; quantity: number
  warnaWrap: string; deliveryType: string; scheduledDate: string; scheduledTime: string; specialNote: string
  status: DraftStatus; reservedInventory: Record<string, number>; assignedFlorist: string | null
  adminNote: string; rejectionReason: string; createdAt: string; updatedAt: string; referencePhotos: string[]
}
interface ProductOption { id: string; nama: string; price: number }

const PAGE_SIZE = 30

function mapDraftItem(id: string, d: Record<string, unknown>): DraftItem {
  return {
    id,
    customerName: String(d.customerName ?? ''), whatsappNumber: String(d.whatsappNumber ?? ''),
    buketType: String(d.buketType ?? ''), budget: Number(d.budget ?? 0), quantity: Number(d.quantity ?? 1),
    warnaWrap: String(d.warnaWrap ?? ''), deliveryType: String(d.deliveryType ?? 'ambil'),
    scheduledDate: String(d.scheduledDate ?? ''), scheduledTime: String(d.scheduledTime ?? ''),
    specialNote: String(d.specialNote ?? ''),
    status: (statusKeys.includes(d.status as DraftStatus) ? d.status : 'draft') as DraftStatus,
    reservedInventory: (d.reservedInventory ?? {}) as Record<string, number>,
    assignedFlorist: (d.assignedFlorist as string | null) ?? null,
    adminNote: String(d.adminNote ?? ''), rejectionReason: String(d.rejectionReason ?? ''),
    createdAt: String(d.createdAt ?? ''), updatedAt: String(d.updatedAt ?? ''),
    referencePhotos: Array.isArray(d.referencePhotos) ? (d.referencePhotos as unknown[]).map((v) => String(v)).filter(Boolean) : [],
  }
}

const emptyForm = {
  customerName: '', whatsappNumber: '', buketType: '', budget: '', quantity: '1', warnaWrap: '',
  deliveryType: 'ambil', scheduledDate: '', scheduledTime: '', specialNote: '', assignedFlorist: '', adminNote: '',
}

function todayKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
function waLink(number: string) {
  let digits = number.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = digits.substring(1)
  if (!digits.startsWith('62')) digits = `62${digits}`
  return `https://wa.me/${digits}`
}
function validateDraftForm(form: typeof emptyForm): string | null {
  if (form.customerName.trim().length < 3) return 'Nama pelanggan minimal 3 karakter.'
  const digits = form.whatsappNumber.replace(/\D/g, '')
  if (!/^(08|62)\d{8,13}$/.test(digits)) return 'Format WhatsApp tidak valid (gunakan 08xx atau 62xx).'
  if (!form.buketType.trim()) return 'Jenis buket wajib dipilih/diisi.'
  const budget = Number(form.budget)
  if (!Number.isInteger(budget) || budget < 10000) return 'Budget minimal Rp10.000.'
  const qty = Number(form.quantity)
  if (!Number.isInteger(qty) || qty < 1 || qty > 100) return 'Jumlah harus antara 1 sampai 100.'
  if (!form.warnaWrap.trim()) return 'Warna wrap wajib diisi.'
  if (!['ambil', 'antar', 'cod'].includes(form.deliveryType)) return 'Jenis pengiriman tidak valid.'
  if (!form.scheduledDate) return 'Tanggal wajib dipilih.'
  if (form.scheduledDate < todayKey()) return 'Tanggal tidak boleh sebelum hari ini.'
  if (!form.scheduledTime) return 'Jam wajib dipilih.'
  if (form.deliveryType !== 'ambil') {
    const [hour, minute] = form.scheduledTime.split(':').map(Number)
    if (hour < 8 || hour > 21 || (hour === 21 && minute > 0)) return 'Antar/COD tersedia pukul 08:00–21:00.'
  }
  if (form.specialNote.length > 500) return 'Catatan maksimal 500 karakter.'
  return null
}

export default function DraftsPage({ user }: { user?: User }) {
  const [items, setItems] = useState<DraftItem[]>([])
  const [florists, setFlorists] = useState<{ id: string; nama: string }[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [products, setProducts] = useState<ProductOption[]>([])
  const [linkedOrderIds, setLinkedOrderIds] = useState<Set<string>>(new Set())
  const [statusFilter, setStatusFilter] = useState<'semua' | DraftStatus>('semua')
  const [buketFilter, setBuketFilter] = useState('Semua')
  const [deliveryFilter, setDeliveryFilter] = useState('Semua')
  const [floristFilter, setFloristFilter] = useState('Semua')
  const [jadwalFrom, setJadwalFrom] = useState('')
  const [jadwalTo, setJadwalTo] = useState('')
  const [sortBy, setSortBy] = useState('created-desc')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<DraftItem | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [photos, setPhotos] = useState<string[]>([])
  const [photoBusy, setPhotoBusy] = useState(false)
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null)
  const [transactionTarget, setTransactionTarget] = useState<DraftItem | null>(null)
  const [transactionCost, setTransactionCost] = useState('')
  const [transactionFlorists, setTransactionFlorists] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [detail, setDetail] = useState<DraftItem | null>(null)
  const [pendingDelete, setPendingDelete] = useState<DraftItem | null>(null)
  const [rejectTarget, setRejectTarget] = useState<DraftItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [busyId, setBusyId] = useState('')
  const [slowNotice, setSlowNotice] = useState('')
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const fetchDraftPage = async (cursor: QueryDocumentSnapshot | null, pageLimit: number, append: boolean) => {
    const constraints: QueryConstraint[] = []
    if (statusFilter !== 'semua') constraints.push(where('status', '==', statusFilter))
    if (buketFilter !== 'Semua') constraints.push(where('buketType', '==', buketFilter))
    if (deliveryFilter !== 'Semua') constraints.push(where('deliveryType', '==', deliveryFilter))
    if (floristFilter !== 'Semua') constraints.push(where('assignedFlorist', '==', floristFilter === '__none__' ? null : floristFilter))
    if (jadwalFrom) constraints.push(where('scheduledDate', '>=', jadwalFrom))
    if (jadwalTo) constraints.push(where('scheduledDate', '<=', jadwalTo))
    constraints.push(orderBy('createdAt', 'desc'), limit(pageLimit))
    if (cursor) constraints.push(startAfter(cursor))
    const snap = await getDocs(query(collection(db, 'draft_orders'), ...constraints))
    const mapped = snap.docs.map((item) => mapDraftItem(item.id, item.data() as Record<string, unknown>))
    if (append) {
      setItems((prev) => {
        const byId = new Map(prev.map((i) => [i.id, i]))
        mapped.forEach((m) => byId.set(m.id, m))
        return [...byId.values()]
      })
    } else {
      setItems(mapped)
    }
    setLastDoc(snap.docs[snap.docs.length - 1] ?? null)
    setHasMore(snap.docs.length === pageLimit)
  }

  const reloadDrafts = async (keepCount?: number, silent = false) => {
    if (!silent) { setLoading(true); setSlowNotice('') }
    const timer = window.setTimeout(() => setSlowNotice('Pemuatan masih menunggu data dari Firestore. Bila koneksi WebSocket terblokir, SDK beralih ke long-polling yang jauh lebih lambat � periksa VPN/adblocker/antivirus, atau coba jaringan lain.'), 15000)
    try {
      await fetchDraftPage(null, Math.max(PAGE_SIZE, keepCount ?? PAGE_SIZE), false)
      if (!silent) setLoading(false)
      setError(''); setSlowNotice('')
    } catch (err) {
      console.error('Draft fetch error:', err)
      setError(`Draft pesanan gagal dimuat: ${err instanceof Error ? err.message : String(err)}`)
      if (!silent) setLoading(false)
    } finally { window.clearTimeout(timer) }
  }

  const loadMoreDrafts = async () => {
    if (!lastDoc || loadingMore || !hasMore) return
    setLoadingMore(true); setError('')
    try { await fetchDraftPage(lastDoc, PAGE_SIZE, true) }
    catch (err) { console.error('Draft load more error:', err); setError(`Draft berikutnya gagal dimuat: ${err instanceof Error ? err.message : String(err)}`) }
    finally { setLoadingMore(false) }
  }

  useEffect(() => { void reloadDrafts() }, [])

  // Filter yang didukung Firestore mengulang pagination dari halaman pertama.
  // Tombol Muat lebih banyak kini merepresentasikan hasil filter server, bukan
  // seluruh koleksi draft.
  const serverFilterSignature = [statusFilter, buketFilter, deliveryFilter, floristFilter, jadwalFrom, jadwalTo].join('|')
  useEffect(() => {
    void reloadDrafts()
  }, [serverFilterSignature])

  useEffect(() => {
    const stops = [
      onSnapshot(collection(db, 'florists'), (snap) => setFlorists(snap.docs.map((i) => ({ id: i.id, nama: String(i.data().nama ?? '') })).filter((f) => f.nama)), () => undefined),
      onSnapshot(query(collection(db, 'categories'), orderBy('nama', 'asc')), (snap) => setCategories(snap.docs.map((i) => String(i.data().nama ?? '')).filter(Boolean)), () => undefined),
    ]
    return () => stops.forEach((s) => s())
  }, [])

  // Relasi transaksi ringan wajib dimuat untuk menentukan ikon aksi di tabel.
  useEffect(() => {
    void getDocs(query(collection(db, 'orders'), where('linkedDraftOrderId', '!=', null))).then((snap) => {
      const linked = new Set<string>()
      snap.docs.forEach((item) => {
        const linkedDraftId = item.data().linkedDraftOrderId
        if (typeof linkedDraftId === 'string' && linkedDraftId) linked.add(linkedDraftId)
      })
      setLinkedOrderIds(linked)
    }).catch(() => undefined)
  }, [])

  // Subscription berat (products berisi foto base64, orders berisi array produk)
  // sengaja ditunda sampai form/detail dibuka agar snapshot draft tidak antre
  // di belakang belasan MB data yang belum dibutuhkan.
  const needsHeavyData = formOpen || detail !== null
  useEffect(() => {
    if (!needsHeavyData) return
    const stops = [
      onSnapshot(query(collection(db, 'products'), orderBy('nama', 'asc')), (snap) => setProducts(snap.docs.map((i) => ({ id: i.id, nama: String(i.data().nama ?? ''), price: Number(i.data().harga ?? i.data().price ?? 0) }))), () => undefined),
    ]
    void getDocs(query(collection(db, 'orders'), where('linkedDraftOrderId', '!=', null))).then((snap) => {
        const linked = new Set<string>()
        snap.docs.forEach((i) => { const v = i.data().linkedDraftOrderId; if (typeof v === 'string' && v) linked.add(v) })
        setLinkedOrderIds(linked)
      }).catch(() => undefined)
    return () => stops.forEach((s) => s())
  }, [needsHeavyData])

  const productNames = useMemo(() => new Map(products.map((p) => [p.id, p.nama])), [products])
  const floristName = (id: string | null) => florists.find((f) => f.id === id)?.nama ?? id ?? '-'
  const counts = useMemo(() => {
    const map = new Map<DraftStatus, number>()
    items.forEach((i) => map.set(i.status, (map.get(i.status) ?? 0) + 1))
    return map
  }, [items])
  const buketOptions = [...new Set(items.map((i) => i.buketType).filter(Boolean))].sort()
  const filtered = items.filter((i) =>
    (statusFilter === 'semua' || i.status === statusFilter) &&
    (buketFilter === 'Semua' || i.buketType === buketFilter) &&
    (deliveryFilter === 'Semua' || i.deliveryType === deliveryFilter) &&
    (floristFilter === 'Semua' || (floristFilter === '__none__' ? !i.assignedFlorist : i.assignedFlorist === floristFilter)) &&
    (!jadwalFrom || i.scheduledDate >= jadwalFrom) &&
    (!jadwalTo || i.scheduledDate <= jadwalTo) &&
    `${i.customerName} ${i.whatsappNumber} ${i.buketType} ${i.warnaWrap} ${i.specialNote}`.toLowerCase().includes(search.toLowerCase()))
  const sortedFiltered = [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'jadwal-asc': return `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)
      case 'jadwal-desc': return `${b.scheduledDate} ${b.scheduledTime}`.localeCompare(`${a.scheduledDate} ${a.scheduledTime}`)
      case 'budget-desc': return b.budget - a.budget
      case 'budget-asc': return a.budget - b.budget
      case 'nama-asc': return a.customerName.localeCompare(b.customerName)
      default: return (b.createdAt || '').localeCompare(a.createdAt || '')
    }
  })
  const resetDraftFilters = () => {
    setStatusFilter('semua'); setBuketFilter('Semua'); setDeliveryFilter('Semua'); setFloristFilter('Semua')
    setJadwalFrom(''); setJadwalTo(''); setSortBy('created-desc'); setSearch('')
  }

  const closeForm = () => { setFormOpen(false); setEditing(null); setForm(emptyForm); setPhotos([]); setError('') }
  const openCreate = () => { setEditing(null); setForm({ ...emptyForm, scheduledDate: todayKey() }); setPhotos([]); setError(''); setFormOpen(true) }
  const openEdit = (item: DraftItem) => {
    setEditing(item)
    setForm({
      customerName: item.customerName, whatsappNumber: item.whatsappNumber, buketType: item.buketType,
      budget: String(item.budget), quantity: String(item.quantity), warnaWrap: item.warnaWrap,
      deliveryType: item.deliveryType, scheduledDate: item.scheduledDate, scheduledTime: item.scheduledTime,
      specialNote: item.specialNote, assignedFlorist: item.assignedFlorist ?? '', adminNote: item.adminNote,
    })
    setPhotos(item.referencePhotos)
    setError(''); setFormOpen(true)
  }

  const onPickPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setPhotoBusy(true); setError('')
    try {
      const encoded: string[] = []
      for (const file of Array.from(files)) {
        if (photos.length + encoded.length >= 3) break
        encoded.push(await fileToResizedBase64(file))
      }
      if (encoded.length > 0) setPhotos([...photos, ...encoded])
      if (photos.length + encoded.length >= 3 && files.length > encoded.length && encoded.length < files.length) {
        setError('Maksimal 3 foto referensi.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Foto gagal diproses.')
    } finally { setPhotoBusy(false) }
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const validationError = validateDraftForm(form)
    if (validationError) return setError(validationError)
    const ts = new Date().toISOString()
    const data = {
      customerName: form.customerName.trim(),
      whatsappNumber: form.whatsappNumber.replace(/\D/g, ''),
      buketType: form.buketType.trim(), budget: Number(form.budget), quantity: Number(form.quantity),
      warnaWrap: form.warnaWrap.trim(), deliveryType: form.deliveryType,
      scheduledDate: form.scheduledDate, scheduledTime: form.scheduledTime,
      specialNote: form.specialNote.trim(),
      assignedFlorist: form.assignedFlorist || null, adminNote: form.adminNote.trim(),
      updatedAt: ts, updatedBy: user?.email ?? '', referencePhotos: photos,
    }
    setSaving(true)
    try {
      if (editing) {
        if (editing.status !== 'draft') throw new Error('Hanya draft berstatus Draft yang dapat diedit.')
        await updateDoc(doc(db, 'draft_orders', editing.id), data)
        void logAudit('perbarui', 'draft_orders', editing.id, user?.email, data.customerName)
        setMessage('Draft pesanan diperbarui.')
      } else {
        const ref = await addDoc(collection(db, 'draft_orders'), { ...data, status: 'draft', reservedInventory: {}, createdAt: ts, createdBy: user?.email ?? '', submittedAt: null, confirmedAt: null, completedAt: null, rejectedAt: null, rejectionReason: null })
        void logAudit('tambah', 'draft_orders', ref.id, user?.email, data.customerName)
        setMessage('Draft pesanan dibuat.')
      }
      setError(''); closeForm(); void reloadDrafts(items.length, true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Draft pesanan gagal disimpan.')
    } finally { setSaving(false) }
  }

  const runStatusAction = async (item: DraftItem, action: () => Promise<void>, success: string) => {
    setBusyId(item.id); setError(''); setMessage('')
    try {
      await action()
      await reloadDrafts(items.length, true)
      setMessage(success)
      if (detail?.id === item.id) setDetail(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aksi gagal dijalankan.')
    } finally { setBusyId('') }
  }

  const submitDraft = (item: DraftItem) => runStatusAction(item, async () => {
    const ts = new Date().toISOString()
    await updateDoc(doc(db, 'draft_orders', item.id), { status: 'submitted', submittedAt: ts, updatedAt: ts })
    void logAudit('submit', 'draft_orders', item.id, user?.email, item.customerName)
  }, 'Draft diajukan (submitted).')

  const confirmReject = async () => {
    const item = rejectTarget
    if (!item) return
    setRejectTarget(null)
    await runStatusAction(item, async () => {
      await applyReservationDelta(item.reservedInventory, {}, productNames, { email: user?.email, label: `Tolak draft ${item.id.slice(0, 8).toUpperCase()}` })
      const ts = new Date().toISOString()
      await updateDoc(doc(db, 'draft_orders', item.id), { status: 'rejected', rejectedAt: ts, rejectionReason: rejectReason.trim(), updatedAt: ts })
      void logAudit('tolak', 'draft_orders', item.id, user?.email, rejectReason.trim())
    }, 'Draft ditolak.')
    setRejectReason('')
  }

  const confirmRemove = async () => {
    const item = pendingDelete
    if (!item) return
    setPendingDelete(null)
    await runStatusAction(item, async () => {
      if (item.status === 'draft' || item.status === 'submitted') {
        await applyReservationDelta(item.reservedInventory, {}, productNames, { email: user?.email, label: `Hapus draft ${item.id.slice(0, 8).toUpperCase()}` })
      }
      await deleteDoc(doc(db, 'draft_orders', item.id))
      void logAudit('hapus', 'draft_orders', item.id, user?.email, item.customerName)
    }, 'Draft pesanan dihapus.')
  }

  const assignFlorist = async (item: DraftItem, floristId: string) => {
    try {
      await updateDoc(doc(db, 'draft_orders', item.id), { assignedFlorist: floristId || null, updatedAt: new Date().toISOString() })
      setMessage('Florist berhasil ditugaskan.')
      setDetail((prev) => (prev?.id === item.id ? { ...prev, assignedFlorist: floristId || null } : prev))
    } catch { setError('Gagal menugaskan florist.') }
  }

  const openTransaction = (item: DraftItem) => { setTransactionTarget(item); setTransactionCost(''); setTransactionFlorists(item.assignedFlorist ? [item.assignedFlorist] : []) }
  const saveTransaction = async () => {
    if (!transactionTarget) return
    const cost = Number(transactionCost)
    if (!Number.isInteger(cost) || cost < 0) return setError('Total modal harus berupa angka rupiah yang valid.')
    try {
      const referenceNumber = `TRX-${Date.now()}`
      await addDoc(collection(db, 'orders'), { referenceNumber, namaPelanggan: transactionTarget.customerName, budget: transactionTarget.budget, products: [], totalHarga: cost, createdAt: serverTimestamp(), status: 'selesai', floristIds: transactionFlorists, floristNames: transactionFlorists.map((id) => floristName(id)).join(', '), categoryNames: '', linkedDraftOrderId: transactionTarget.id, createdBy: user?.email ?? '' })
      await updateDoc(doc(db, 'draft_orders', transactionTarget.id), { status: 'completed', completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      setMessage(`Transaksi ${referenceNumber} tersimpan. Draft selesai.`); setTransactionTarget(null); setError(''); void reloadDrafts(items.length, true)
    } catch { setError('Transaksi gagal disimpan.') }
  }
  const confirmProcessedDraft = async (item: DraftItem) => {
    setBusyId(item.id); setError('')
    try {
      const ts = new Date().toISOString()
      await updateDoc(doc(db, 'draft_orders', item.id), { status: 'confirmed', confirmedAt: ts, updatedAt: ts })
      await reloadDrafts(items.length, true)
      setMessage('Draft dikonfirmasi.'); setDetail(null)
    } catch { setError('Draft gagal dikonfirmasi.') }
    finally { setBusyId('') }
  }
  const referenceOf = (item: DraftItem) => (item.id.length <= 8 ? item.id : item.id.substring(0, 8)).toUpperCase()

  return (
    <ShadcnAdminPage title="Draft Pesanan" eyebrow="OPERASIONAL">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="draft-search">Cari draft pesanan</label>
          <input id="draft-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, WhatsApp, jenis buket..." />
        </div>
        <button type="button" className="admin-secondary" disabled={loading} onClick={() => { void reloadDrafts(items.length) }}>Muat ulang</button><button className="admin-primary" onClick={openCreate}>Buat draft</button>
      </div>
      <div className="admin-chip-row" role="group" aria-label="Filter status draft">
        <button type="button" className="admin-chip" aria-pressed={statusFilter === 'semua'} onClick={() => setStatusFilter('semua')}>Semua ({items.length}{hasMore ? '+' : ''})</button>
        {statusKeys.map((status) => (
          <button type="button" key={status} className="admin-chip" aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>{statusLabels[status]} ({counts.get(status) ?? 0})</button>
        ))}
      </div>
      <div className="admin-filter-bar">
        <label className="admin-filter-field">Jenis Buket
          <Combobox ariaLabel="Filter jenis buket" className="min-w-44" options={[{ value: 'Semua', label: 'Semua jenis' }, ...buketOptions.map((b) => ({ value: b, label: b }))]} value={buketFilter} onValueChange={setBuketFilter} placeholder="Semua jenis" searchPlaceholder="Cari jenis buket..." />
        </label>
        <label className="admin-filter-field">Pengiriman
          <Combobox ariaLabel="Filter pengiriman" className="min-w-44" options={[{ value: 'Semua', label: 'Semua' }, { value: 'ambil', label: 'Ambil' }, { value: 'antar', label: 'Antar' }, { value: 'cod', label: 'COD' }]} value={deliveryFilter} onValueChange={setDeliveryFilter} placeholder="Semua" searchPlaceholder="Cari pengiriman..." />
        </label>
        <label className="admin-filter-field">Florist
          <Combobox ariaLabel="Filter florist" className="min-w-44" options={[{ value: 'Semua', label: 'Semua florist' }, { value: '__none__', label: 'Belum ditugaskan' }, ...florists.map((f) => ({ value: f.id, label: f.nama }))]} value={floristFilter} onValueChange={setFloristFilter} placeholder="Semua florist" searchPlaceholder="Cari florist..." />
        </label>
        <label className="admin-filter-field">Jadwal dari<input type="date" value={jadwalFrom} onChange={(e) => setJadwalFrom(e.target.value)} /></label>
        <label className="admin-filter-field">Jadwal sampai<input type="date" value={jadwalTo} onChange={(e) => setJadwalTo(e.target.value)} /></label>
        <label className="admin-filter-field">Urutkan
          <Combobox ariaLabel="Urutan draft" className="min-w-44" options={[{ value: 'created-desc', label: 'Dibuat terbaru' }, { value: 'jadwal-asc', label: 'Jadwal terdekat' }, { value: 'jadwal-desc', label: 'Jadwal terjauh' }, { value: 'budget-desc', label: 'Budget tertinggi' }, { value: 'budget-asc', label: 'Budget terendah' }, { value: 'nama-asc', label: 'Nama A-Z' }]} value={sortBy} onValueChange={setSortBy} searchPlaceholder="Cari urutan..." />
        </label>
        <button type="button" className="admin-secondary" onClick={resetDraftFilters}>Reset filter</button>
      </div>
      <p className="admin-muted" style={{ marginTop: 10 }}>Menampilkan {sortedFiltered.length} dari {items.length} draft yang sudah dimuat{hasMore ? ' — filter berlaku pada data yang dimuat; klik Muat lebih banyak untuk memeriksa data lama' : ''}.</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}

      <div className="admin-panel admin-list-panel">
        {loading ? <div><p className="admin-muted">Memuat draft pesanan...</p>{slowNotice && <p className="admin-error" role="alert">{slowNotice}</p>}</div>
          : sortedFiltered.length === 0 ? <div className="admin-empty">{items.length === 0 ? 'Belum ada draft pesanan. Buat draft pertama untuk memulai.' : 'Tidak ada draft yang cocok dengan filter. Coba longgarkan filter atau muat lebih banyak data.'}</div>
          : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Pelanggan</th><th>Foto</th><th>Status</th><th>Jenis Buket</th><th>Budget</th><th>Jumlah</th><th>Jadwal</th><th>Pengiriman</th><th>Aksi</th></tr></thead>
                <tbody>
                  {sortedFiltered.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Pelanggan"><strong>{item.customerName}</strong></td>
                      <td data-label="Foto">{item.referencePhotos.length > 0 ? <div className="admin-cell-thumb"><img src={imageSrc(item.referencePhotos[0])} alt="Foto referensi" /><span className="admin-cell-sub">{item.referencePhotos.length} foto</span></div> : <span className="admin-muted">-</span>}</td>
                      <td data-label="Status"><span className="admin-status">{statusLabels[item.status]}</span></td>
                      <td data-label="Jenis Buket">{item.buketType}</td>
                      <td data-label="Budget">{formatRupiah(item.budget)}</td>
                      <td data-label="Jumlah">{item.quantity}x</td>
                      <td data-label="Jadwal">{formatScheduledDateTime(item.scheduledDate, item.scheduledTime)}</td>
                      <td data-label="Pengiriman">{item.deliveryType}</td>
                      <td data-label="Aksi"><div className="admin-table-actions">
                        <IconActionButton label="Detail" onClick={() => setDetail(item)}><Eye size={16} /></IconActionButton>
                        {item.status === 'draft' && <IconActionButton label="Edit" onClick={() => openEdit(item)}><Pencil size={16} /></IconActionButton>}
                        {item.status === 'draft' && <IconActionButton label="Ajukan draft" onClick={() => { void submitDraft(item) }}><Send size={16} /></IconActionButton>}
                        {item.status === 'submitted' && <IconActionButton label="Konfirmasi draft" onClick={() => { void confirmProcessedDraft(item) }}><CheckCircle2 size={16} /></IconActionButton>}
                        {item.status === 'confirmed' && !linkedOrderIds.has(item.id) && <IconActionButton label="Buat transaksi" onClick={() => openTransaction(item)}><ReceiptText size={16} /></IconActionButton>}
                        <IconActionButton label="Hapus" danger onClick={() => setPendingDelete(item)}><Trash2 size={16} /></IconActionButton>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
      {!loading && hasMore && (
        <div style={{ marginTop: 16, display: 'grid', gap: 8, justifyItems: 'start' }}>
          <button type="button" className="admin-secondary" disabled={loadingMore} onClick={() => { void loadMoreDrafts() }}>{loadingMore ? 'Memuat...' : `Muat lebih banyak (${PAGE_SIZE} draft berikutnya)`}</button>
          <p className="admin-muted">Tombol ini hanya tampil selama masih ada draft lama di server yang belum dimuat, dan hilang otomatis setelah halaman terakhir termuat. Saat ini filter menampilkan {sortedFiltered.length} dari {items.length} draft yang dimuat.</p>
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={(next) => { if (!next) closeForm() }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah draft pesanan' : 'Buat draft pesanan'}</DialogTitle>
            <DialogDescription>Lengkapi data pesanan, lalu simpan sebagai draft.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="admin-form-grid">
            <label>Nama pelanggan<input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></label>
            <label>Nomor WhatsApp<input required inputMode="tel" value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} placeholder="08xx atau 62xx" /></label>
            <label>Jenis buket
              <Combobox className="w-full" allowCustom options={categories.map((c) => ({ value: c, label: c }))} value={form.buketType} onValueChange={(v) => setForm({ ...form, buketType: v })} placeholder="Pilih atau tulis jenis buket" searchPlaceholder="Cari atau tulis jenis buket..." />
            </label>
             <label>Budget (Rp)<input required inputMode="numeric" value={formatNumberInput(form.budget)} onChange={(e) => setForm({ ...form, budget: parseNumberInput(e.target.value) })} /></label>
             <label>Jumlah<input required inputMode="numeric" value={formatNumberInput(form.quantity)} onChange={(e) => setForm({ ...form, quantity: parseNumberInput(e.target.value) })} /></label>
            <label>Warna wrap<input required value={form.warnaWrap} onChange={(e) => setForm({ ...form, warnaWrap: e.target.value })} /></label>
            <label>Jenis pengiriman
              <Combobox className="w-full" options={[{ value: 'ambil', label: 'Ambil' }, { value: 'antar', label: 'Antar' }, { value: 'cod', label: 'COD' }]} value={form.deliveryType} onValueChange={(v) => setForm({ ...form, deliveryType: v })} />
            </label>
            <label>Tanggal<input required type="date" min={todayKey()} value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} /></label>
            <label>Jam<input required type="time" value={form.scheduledTime} onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })} /></label>
            <label>Florist
              <Combobox className="w-full" clearLabel="Belum ditugaskan" options={florists.map((f) => ({ value: f.id, label: f.nama }))} value={form.assignedFlorist} onValueChange={(v) => setForm({ ...form, assignedFlorist: v })} placeholder="Belum ditugaskan" searchPlaceholder="Cari florist..." />
            </label>
            <label className="admin-span-2">Catatan pelanggan<textarea rows={2} maxLength={500} value={form.specialNote} onChange={(e) => setForm({ ...form, specialNote: e.target.value })} /></label>
            <label className="admin-span-2">Catatan admin<input value={form.adminNote} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} /></label>

            <section className="admin-span-2" aria-label="Foto referensi">
              <p className="admin-kicker">FOTO REFERENSI (MAKS. 3)</p>
              <div className="admin-photo-edit">
                {photos.map((photo, i) => (
                  <div className="admin-photo-edit-item" key={i}>
                    <img src={imageSrc(photo)} alt={`Foto referensi ${i + 1}`} />
                    <span className="admin-photo-remove"><IconActionButton label="Hapus foto" danger onClick={() => setPhotos(photos.filter((_, idx) => idx !== i))}><X size={14} /></IconActionButton></span>
                  </div>
                ))}
              </div>
              {photos.length < 3 && (
                <label style={{ marginTop: 10 }}>Tambah foto<input type="file" accept="image/*" multiple disabled={photoBusy} onChange={(e) => { void onPickPhotos(e.target.files); e.target.value = '' }} /></label>
              )}
              {photoBusy && <p className="admin-muted">Memproses foto...</p>}
            </section>

            {error && <p className="admin-error admin-span-2" role="alert">{error}</p>}
            <DialogFooter className="admin-span-2">
              <Button type="button" variant="outline" onClick={closeForm}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : editing ? 'Simpan perubahan' : 'Simpan draft'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={detail !== null} onOpenChange={(next) => { if (!next) setDetail(null) }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detail draft {detail ? referenceOf(detail) : ''}</DialogTitle>
            <DialogDescription>{detail ? `${detail.customerName} · ${statusLabels[detail.status]}` : ''}</DialogDescription>
          </DialogHeader>
          {detail && (
            <>
              <dl className="admin-detail-list">
                <div><dt>Pelanggan</dt><dd>{detail.customerName}</dd></div>
                <div><dt>WhatsApp</dt><dd><a href={waLink(detail.whatsappNumber)} target="_blank" rel="noopener noreferrer">{detail.whatsappNumber}</a></dd></div>
                <div><dt>Jenis buket</dt><dd>{detail.buketType}</dd></div>
                <div><dt>Budget</dt><dd>{formatRupiah(detail.budget)}</dd></div>
                <div><dt>Jumlah</dt><dd>{detail.quantity}</dd></div>
                <div><dt>Warna wrap</dt><dd>{detail.warnaWrap || '-'}</dd></div>
                 <div><dt>Pengiriman</dt><dd>{detail.deliveryType} · {formatScheduledDateTime(detail.scheduledDate, detail.scheduledTime)}</dd></div>
                <div><dt>Catatan</dt><dd>{detail.specialNote || '-'}</dd></div>
                <div><dt>Status</dt><dd>{statusLabels[detail.status]}</dd></div>
                 <div><dt>Dibuat</dt><dd>{formatDateTimeValue(detail.createdAt)}</dd></div>
                {detail.rejectionReason && <div><dt>Alasan ditolak</dt><dd>{detail.rejectionReason}</dd></div>}
                {linkedOrderIds.has(detail.id) && <div><dt>Transaksi terkait</dt><dd>Sudah dibuat</dd></div>}
              </dl>
              {detail.referencePhotos.length > 0 && (
                <section aria-label="Foto referensi">
                  <p className="admin-kicker">FOTO REFERENSI ({detail.referencePhotos.length})</p>
                  <div className="admin-photo-grid">
                    {detail.referencePhotos.map((photo, i) => (
                      <button type="button" key={i} className="admin-photo-thumb" onClick={() => setSelectedPhoto(photo)} aria-label={`Perbesar foto referensi ${i + 1}`}>
                        <img src={imageSrc(photo)} alt={`Foto referensi ${i + 1}`} />
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: '#164e4e' }}>Florist yang ditugaskan
                <Combobox ariaLabel="Florist yang ditugaskan" className="w-full" clearLabel="Belum ditugaskan" options={florists.map((f) => ({ value: f.id, label: f.nama }))} value={detail.assignedFlorist ?? ''} onValueChange={(v) => { void assignFlorist(detail, v) }} placeholder="Belum ditugaskan" searchPlaceholder="Cari florist..." />
                <small className="admin-muted">Saat ini: {floristName(detail.assignedFlorist)}</small>
              </label>
              <DialogFooter>
                <div className="admin-card-actions" style={{ flexWrap: 'wrap' }}>
                  {detail.status === 'draft' && <button disabled={busyId === detail.id} onClick={() => { void submitDraft(detail) }}>Ajukan (submitted)</button>}
                  {detail.status === 'submitted' && <button className="admin-row-action" onClick={() => { void confirmProcessedDraft(detail) }}><CheckCircle2 size={16} /> Konfirmasi</button>}
                  {detail.status === 'confirmed' && !linkedOrderIds.has(detail.id) && <button className="admin-row-action" onClick={() => openTransaction(detail)}>Buat transaksi</button>}
                  {(detail.status === 'draft' || detail.status === 'submitted') && <button className="admin-row-action danger" onClick={() => setRejectTarget(detail)}>Tolak</button>}
                  <button onClick={() => setDetail(null)}>Tutup</button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={selectedPhoto !== null} onOpenChange={(next) => { if (!next) setSelectedPhoto(null) }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle>Foto referensi</DialogTitle></DialogHeader>
          {selectedPhoto && <img src={imageSrc(selectedPhoto)} alt="Foto referensi diperbesar" className="admin-photo-full" />}
          <DialogFooter><Button variant="outline" onClick={() => setSelectedPhoto(null)}>Tutup</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={transactionTarget !== null} onOpenChange={(next) => { if (!next) setTransactionTarget(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Buat transaksi</DialogTitle><DialogDescription>Data pelanggan dan budget mengikuti draft yang dipilih.</DialogDescription></DialogHeader>
          {transactionTarget && <div className="admin-form-grid">
            <label>Nama pelanggan<input readOnly value={transactionTarget.customerName} /></label>
            <label>Budget pelanggan (Rp)<input readOnly value={transactionTarget.budget.toLocaleString('id-ID')} /></label>
            <fieldset className="admin-span-2 admin-transaction-florists"><legend>Florist</legend>{florists.map((f) => <label key={f.id} className="admin-check"><input type="checkbox" checked={transactionFlorists.includes(f.id)} onChange={(e) => setTransactionFlorists(e.target.checked ? [...transactionFlorists, f.id] : transactionFlorists.filter((id) => id !== f.id))} /><span>{f.nama}</span></label>)}</fieldset>
            <label className="admin-span-2">Total modal pembuatan buket (Rp)<input inputMode="numeric" value={transactionCost ? Number(transactionCost).toLocaleString('id-ID') : ''} onChange={(e) => setTransactionCost(e.target.value.replace(/\D/g, ''))} /></label>
            <p className="admin-muted admin-span-2">Hasil bersih: <strong>{formatRupiah(Math.max(0, transactionTarget.budget - Number(transactionCost || 0)))}</strong></p>
            <DialogFooter className="admin-span-2"><Button type="button" onClick={() => { void saveTransaction() }}>Simpan transaksi</Button></DialogFooter>
          </div>}
        </DialogContent>
      </Dialog>

      <AlertDialog open={rejectTarget !== null} onOpenChange={(next) => { if (!next) setRejectTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tolak draft pesanan?</AlertDialogTitle>
            <AlertDialogDescription>Draft &quot;{rejectTarget?.customerName}&quot; akan ditolak. Alasan penolakan bersifat opsional.</AlertDialogDescription>
          </AlertDialogHeader>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>Alasan penolakan (opsional)
            <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Contoh: Stok tidak mencukupi" style={{ minHeight: 44, border: '1px solid #c2e6e4', borderRadius: 10, padding: '8px 10px' }} />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => { void confirmReject() }}>Tolak draft</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(next) => { if (!next) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus draft pesanan?</AlertDialogTitle>
            <AlertDialogDescription>Draft &quot;{pendingDelete?.customerName}&quot; akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription>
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
