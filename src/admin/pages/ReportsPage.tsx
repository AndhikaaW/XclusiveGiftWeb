import { useEffect, useMemo, useState } from 'react'
import { Timestamp, collection, getDocs, orderBy, query, where } from 'firebase/firestore'
import { db } from '../../firebase'
import { ShadcnAdminPage, formatDateValue, formatScheduledDateTime, formatRupiah, parseDateValue } from '../shared'
import { Button } from '@/components/ui/button'
import * as XLSX from 'xlsx'

interface OrderItem {
  id: string; referenceNumber: string; namaPelanggan: string; budget: number; totalHarga: number
  products: { id?: string; nama: string; harga: number; quantity: number; category?: string }[]
  floristNames: string; categoryNames: string; createdAt: unknown
}
interface DraftItem {
  id: string; customerName: string; buketType: string; budget: number; quantity: number
  deliveryType: string; scheduledDate: string; scheduledTime: string; status: string; createdAt: string
}

function downloadExcel(filename: string, sheetName: string, rows: (string | number)[][]) {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = rows[0].map((_, index) => ({ wch: Math.min(28, Math.max(12, ...rows.slice(0, 30).map((row) => String(row[index] ?? '').length + 2))) }))
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName)
  XLSX.writeFile(workbook, filename)
}

function useOrdersInRange(startDate: string, endDate: string): { items: OrderItem[]; loading: boolean; error: string } {
  const [items, setItems] = useState<OrderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    setLoading(true); setError('')
    const constraints = []
    if (startDate) constraints.push(where('createdAt', '>=', Timestamp.fromDate(new Date(`${startDate}T00:00:00`))))
    if (endDate) constraints.push(where('createdAt', '<=', Timestamp.fromDate(new Date(`${endDate}T23:59:59`))))
    constraints.push(orderBy('createdAt', 'desc'))
    getDocs(query(collection(db, 'orders'), ...constraints))
      .then((snap) => {
        if (cancelled) return
        setItems(snap.docs.map((item) => {
          const d = item.data()
          return {
            id: item.id, referenceNumber: String(d.referenceNumber ?? ''), namaPelanggan: String(d.namaPelanggan ?? ''),
            budget: Number(d.budget ?? 0), totalHarga: Number(d.totalHarga ?? 0),
            products: Array.isArray(d.products) ? d.products : [],
            floristNames: String(d.floristNames ?? ''), categoryNames: String(d.categoryNames ?? ''),
            createdAt: d.createdAt,
          }
        })); setLoading(false)
      })
      .catch((err) => { if (!cancelled) { console.error('Rekap fetch error:', err); setError(`Transaksi gagal dimuat: ${err instanceof Error ? err.message : String(err)}`); setLoading(false) } })
    return () => { cancelled = true }
  }, [startDate, endDate])
  return { items, loading, error }
}
function monthStartKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}
function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function ReportsPage() {
  const [startDate, setStartDate] = useState(monthStartKey())
  const [endDate, setEndDate] = useState(todayKey())
  const { items, loading, error } = useOrdersInRange(startDate, endDate)

  const rangeItems = useMemo(() => items.filter((item) => {
    const date = parseDateValue(item.createdAt)
    if (!date) return false
    if (startDate && date < new Date(`${startDate}T00:00:00`)) return false
    if (endDate && date > new Date(`${endDate}T23:59:59`)) return false
    return true
  }), [items, startDate, endDate])

  const stats = useMemo(() => {
    const pendapatan = rangeItems.reduce((sum, i) => sum + (i.budget || i.totalHarga), 0)
    const modal = rangeItems.reduce((sum, i) => sum + i.totalHarga, 0)
    const produkTerjual = rangeItems.reduce((sum, i) => sum + (i.products.length ? i.products.reduce((s, p) => s + Number(p.quantity ?? 1), 0) : 1), 0)
    const perProduct = new Map<string, { nama: string; qty: number; revenue: number }>()
    const perCategory = new Map<string, number>()
    const perDay = new Map<string, { count: number; pendapatan: number }>()
    rangeItems.forEach((item) => {
      item.products.forEach((line) => {
        const key = line.id ?? line.nama
        const current = perProduct.get(key) ?? { nama: line.nama, qty: 0, revenue: 0 }
        current.qty += Number(line.quantity ?? 1)
        current.revenue += Number(line.harga ?? 0) * Number(line.quantity ?? 1)
        perProduct.set(key, current)
        if (line.category) perCategory.set(line.category, (perCategory.get(line.category) ?? 0) + Number(line.quantity ?? 1))
      })
      if (!item.products.some((p) => p.category) && item.categoryNames) {
        item.categoryNames.split(',').map((c) => c.trim()).filter(Boolean).forEach((c) => perCategory.set(c, (perCategory.get(c) ?? 0) + 1))
      }
      const date = parseDateValue(item.createdAt)
      if (date) {
        const key = todayKey(date)
        const current = perDay.get(key) ?? { count: 0, pendapatan: 0 }
        current.count += 1; current.pendapatan += item.budget || item.totalHarga
        perDay.set(key, current)
      }
    })
    return {
      pendapatan, modal, keuntungan: pendapatan - modal, produkTerjual,
      totalTransaksi: rangeItems.length,
      rataRata: rangeItems.length ? pendapatan / rangeItems.length : 0,
      topProducts: [...perProduct.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
      topCategories: [...perCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
      perDay: [...perDay.entries()].sort((a, b) => b[0].localeCompare(a[0])),
    }
  }, [rangeItems])

  const exportExcel = () => {
    downloadExcel(`rekap-transaksi-${startDate}__${endDate}.xlsx`, 'Rekap Transaksi', [
      ['Referensi', 'Tanggal', 'Pelanggan', 'Florist', 'Kategori', 'Budget', 'Total Harga Produk', 'Selisih'],
      ...rangeItems.map((i) => [i.referenceNumber, formatDateValue(i.createdAt), i.namaPelanggan, i.floristNames, i.categoryNames, i.budget, i.totalHarga, i.budget - i.totalHarga]),
    ])
  }

  return (
    <ShadcnAdminPage title="Rekap" eyebrow="LAPORAN">
      <div className="admin-report-filter">
        <div><span>Periode laporan</span><strong>{startDate} — {endDate}</strong></div>
        <label>Dari<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        <label>Sampai<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
        <Button variant="outline" disabled={rangeItems.length === 0} onClick={exportExcel}>Export Excel</Button>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {loading ? <p className="admin-muted" style={{ marginTop: 16 }}>Memuat rekap...</p> : rangeItems.length === 0 ? (
        <div className="admin-empty">Belum ada transaksi pada rentang ini. Rekap akan terisi dari transaksi nyata.</div>
      ) : (
        <>
          <div className="admin-stat-grid">
            <article><span>Jumlah transaksi</span><strong>{stats.totalTransaksi}</strong><small>pada rentang terpilih</small></article>
            <article><span>Pendapatan (budget pelanggan)</span><strong>{formatRupiah(stats.pendapatan)}</strong><small>total budget semua transaksi</small></article>
            <article><span>Total harga produk</span><strong>{formatRupiah(stats.modal)}</strong><small>modal produk terjual</small></article>
            <article><span>Keuntungan</span><strong>{formatRupiah(stats.keuntungan)}</strong><small>budget − total harga produk</small></article>
            <article><span>Produk terjual</span><strong>{stats.produkTerjual}</strong><small>total jumlah pada rincian produk</small></article>
            <article><span>Rata-rata per transaksi</span><strong>{formatRupiah(stats.rataRata)}</strong><small>pendapatan dibagi jumlah transaksi</small></article>
          </div>

          <section className="admin-section">
            <p className="admin-kicker">PRODUK TERLARIS</p>
            <h2>Produk terlaris</h2>
            <div className="admin-panel admin-list-panel">
              {stats.topProducts.length === 0 ? <div className="admin-empty">Tidak ada rincian produk pada transaksi periode ini.</div>
                : (
                  <div className="admin-table-wrap" style={{ marginTop: 0 }}>
                    <table className="admin-data-table">
                      <thead><tr><th>Peringkat</th><th>Produk</th><th>Terjual</th><th>Pendapatan</th></tr></thead>
                      <tbody>
                        {stats.topProducts.map((prod, i) => (
                          <tr key={i}>
                            <td data-label="Peringkat">{i + 1}</td>
                            <td data-label="Produk"><strong>{prod.nama}</strong></td>
                            <td data-label="Terjual">{prod.qty}</td>
                            <td data-label="Pendapatan">{formatRupiah(prod.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
          </section>

          <section className="admin-section">
            <p className="admin-kicker">KATEGORI</p>
            <h2>Kategori teratas</h2>
            <div className="admin-panel admin-list-panel">
              {stats.topCategories.length === 0 ? <div className="admin-empty">Data kategori tidak tersedia pada transaksi periode ini.</div>
                : (
                  <div className="admin-table-wrap" style={{ marginTop: 0 }}>
                    <table className="admin-data-table">
                      <thead><tr><th>Peringkat</th><th>Kategori</th><th>Terjual</th></tr></thead>
                      <tbody>
                        {stats.topCategories.map(([category, qty], i) => (
                          <tr key={category}>
                            <td data-label="Peringkat">{i + 1}</td>
                            <td data-label="Kategori"><strong>{category}</strong></td>
                            <td data-label="Terjual">{qty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
          </section>

          <section className="admin-section">
            <p className="admin-kicker">TREN HARIAN</p>
            <h2>Pendapatan per hari</h2>
            <div className="admin-panel admin-table-wrap" style={{ padding: '8px 22px' }}>
              <table className="admin-data-table">
                <thead><tr><th>Tanggal</th><th>Transaksi</th><th>Pendapatan</th></tr></thead>
                <tbody>
                  {stats.perDay.map(([day, value]) => (
                    <tr key={day}><td data-label="Tanggal">{formatDateValue(day)}</td><td data-label="Transaksi">{value.count}</td><td data-label="Pendapatan">{formatRupiah(value.pendapatan)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </ShadcnAdminPage>
  )
}

const draftStatusLabels: Record<string, string> = { draft: 'Draft', submitted: 'Submitted', confirmed: 'Dikonfirmasi', completed: 'Selesai', rejected: 'Ditolak' }
const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function DraftRecapPage() {
  const [items, setItems] = useState<DraftItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [monthOffset, setMonthOffset] = useState(0)
  const [recapStatusFilter, setRecapStatusFilter] = useState('Semua')
  const base = new Date()
  const viewedMonth = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  const monthKey = `${viewedMonth.getFullYear()}-${String(viewedMonth.getMonth() + 1).padStart(2, '0')}`
  const nextMonth = new Date(viewedMonth.getFullYear(), viewedMonth.getMonth() + 1, 1)
  const nextMonthKey = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`

  useEffect(() => {
    let cancelled = false
    setLoading(true); setError('')
    getDocs(query(collection(db, 'draft_orders'), where('scheduledDate', '>=', `${monthKey}-01`), where('scheduledDate', '<', nextMonthKey), orderBy('scheduledDate', 'asc')))
      .then((snap) => {
        if (cancelled) return
        setItems(snap.docs.map((item) => ({
          id: item.id, customerName: String(item.data().customerName ?? ''), buketType: String(item.data().buketType ?? ''),
          budget: Number(item.data().budget ?? 0), quantity: Number(item.data().quantity ?? 1),
          deliveryType: String(item.data().deliveryType ?? ''), scheduledDate: String(item.data().scheduledDate ?? ''),
          scheduledTime: String(item.data().scheduledTime ?? ''), status: String(item.data().status ?? 'draft'),
          createdAt: String(item.data().createdAt ?? ''),
        }))); setLoading(false)
      })
      .catch((err) => { if (!cancelled) { console.error('Draft recap error:', err); setError(`Rekap draft gagal dimuat: ${err instanceof Error ? err.message : String(err)}`); setLoading(false) } })
    return () => { cancelled = true }
  }, [monthKey, nextMonthKey])
  const monthItems = items.filter((i) => i.scheduledDate.startsWith(monthKey))
  const byStatus = (status: string) => monthItems.filter((i) => i.status === status).length
  const unconverted = byStatus('draft') + byStatus('submitted')
  const convertedBudget = monthItems.filter((i) => i.status === 'confirmed' || i.status === 'completed').reduce((s, i) => s + i.budget, 0)
  const totalQuantity = monthItems.reduce((s, i) => s + i.quantity, 0)

  const exportExcel = () => {
    downloadExcel(`rekap-draft-${monthKey}.xlsx`, 'Rekap Draft', [
      ['Referensi', 'Tanggal Jadwal', 'Jam', 'Pelanggan', 'Jenis Buket', 'Budget', 'Jumlah', 'Pengiriman', 'Status'],
      ...monthItems.map((i) => [i.id.slice(0, 8).toUpperCase(), formatScheduledDateTime(i.scheduledDate), i.scheduledTime, i.customerName, i.buketType, i.budget, i.quantity, i.deliveryType, draftStatusLabels[i.status] ?? i.status]),
    ])
  }

  return (
    <ShadcnAdminPage title="Rekap Draft" eyebrow="LAPORAN">
      <div className="admin-report-filter monthly">
        <div><span>Periode laporan</span><strong>{monthNames[viewedMonth.getMonth()]} {viewedMonth.getFullYear()}</strong></div>
        <Button variant="outline" onClick={() => setMonthOffset((v) => v - 1)} aria-label="Bulan sebelumnya">← Sebelumnya</Button>
        <Button variant="outline" onClick={() => setMonthOffset((v) => v + 1)} aria-label="Bulan berikutnya">Berikutnya →</Button>
        <Button variant="outline" disabled={monthItems.length === 0} onClick={exportExcel}>Export Excel</Button>
      </div>
      <p className="admin-muted" style={{ marginTop: 12 }}>Filter berdasarkan tanggal jadwal pesanan (scheduledDate) pada bulan terpilih.</p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {loading ? <p className="admin-muted" style={{ marginTop: 16 }}>Memuat rekap draft...</p> : monthItems.length === 0 ? (
        <div className="admin-empty">Belum ada draft pesanan dengan jadwal pada {monthNames[viewedMonth.getMonth()]} {viewedMonth.getFullYear()}.</div>
      ) : (
        <>
          <div className="admin-stat-grid">
            <article><span>Total draft bulan ini</span><strong>{monthItems.length}</strong><small>semua status</small></article>
            <article><span>Belum dikonversi</span><strong>{unconverted}</strong><small>Draft + Submitted, menunggu transaksi</small></article>
            <article><span>Dikonfirmasi / Selesai</span><strong>{byStatus('confirmed') + byStatus('completed')}</strong><small>{byStatus('confirmed')} dikonfirmasi · {byStatus('completed')} selesai</small></article>
            <article><span>Budget terkonversi</span><strong>{formatRupiah(convertedBudget)}</strong><small>dari draft Dikonfirmasi + Selesai</small></article>
            <article><span>Total jumlah pesanan</span><strong>{totalQuantity}</strong><small>jumlah unit semua draft bulan ini</small></article>
            <article><span>Ditolak</span><strong>{byStatus('rejected')}</strong><small>reservasi stok sudah dilepas</small></article>
          </div>
          <div className="admin-chip-row" role="group" aria-label="Filter status rekap draft">
            <button type="button" className="admin-chip" aria-pressed={recapStatusFilter === 'Semua'} onClick={() => setRecapStatusFilter('Semua')}>Semua ({monthItems.length})</button>
            {Object.entries(draftStatusLabels).map(([key, label]) => (
              <button type="button" key={key} className="admin-chip" aria-pressed={recapStatusFilter === key} onClick={() => setRecapStatusFilter(key)}>{label} ({byStatus(key)})</button>
            ))}
          </div>
          <div className="admin-panel admin-table-wrap" style={{ padding: '8px 22px' }}>
            <table className="admin-data-table">
              <thead><tr><th>Referensi</th><th>Jadwal</th><th>Pelanggan</th><th>Jenis buket</th><th>Budget</th><th>Jumlah</th><th>Status</th></tr></thead>
              <tbody>
                {[...monthItems].filter((i) => recapStatusFilter === 'Semua' || i.status === recapStatusFilter).sort((a, b) => `${b.scheduledDate}${b.scheduledTime}`.localeCompare(`${a.scheduledDate}${a.scheduledTime}`)).map((item) => (
                  <tr key={item.id}>
                    <td data-label="Referensi">{item.id.slice(0, 8).toUpperCase()}</td>
                     <td data-label="Jadwal">{formatScheduledDateTime(item.scheduledDate, item.scheduledTime)}</td>
                    <td data-label="Pelanggan">{item.customerName}</td>
                    <td data-label="Jenis Buket">{item.buketType}</td>
                    <td data-label="Budget">{formatRupiah(item.budget)}</td>
                    <td data-label="Jumlah">{item.quantity}</td>
                    <td data-label="Status"><span className="admin-status">{draftStatusLabels[item.status] ?? item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="admin-muted" style={{ marginTop: 12 }}>Rincian status — Draft: {byStatus('draft')} · Submitted: {byStatus('submitted')} · Dikonfirmasi: {byStatus('confirmed')} · Selesai: {byStatus('completed')} · Ditolak: {byStatus('rejected')}</p>
        </>
      )}
    </ShadcnAdminPage>
  )
}
