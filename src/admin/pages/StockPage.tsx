import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../../firebase'
import { IconActionButton, ShadcnAdminPage, formatDateTimeValue, parseDateValue } from '../shared'
import { Minus, Plus, SlidersHorizontal } from 'lucide-react'
import { adjustStock, type StockAdjustMode } from '../inventoryOps'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface Product { id: string; nama: string; minimumStock: number }
interface Movement { id: string; productId: string; type: string; quantity: number; quantityBefore: number; quantityAfter: number; reason: string; createdBy: string; createdAt: unknown }

const movementLabels: Record<string, string> = {
  masuk: 'Stok masuk', keluar: 'Stok keluar', penyesuaian: 'Penyesuaian',
  reservasi: 'Reservasi draft', lepas_reservasi: 'Lepas reservasi', potong: 'Potong (konfirmasi draft)',
}
const LOW_STOCK_THRESHOLD = 5

export default function StockPage({ user }: { user?: User }) {
  const [products, setProducts] = useState<Product[]>([])
  const [inventory, setInventory] = useState<Map<string, { quantity: number; reserved: number }>>(new Map())
  const [movements, setMovements] = useState<Movement[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [adjustProductId, setAdjustProductId] = useState('')
  const [mode, setMode] = useState<StockAdjustMode>('masuk')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [stockStatusFilter, setStockStatusFilter] = useState<'semua' | 'rendah' | 'cukup' | 'habis'>('semua')
  const [stockSortBy, setStockSortBy] = useState<'nama' | 'available-asc' | 'available-desc'>('nama')

  useEffect(() => {
    const stops = [
      onSnapshot(query(collection(db, 'products'), orderBy('nama', 'asc')), (snap) => {
        setProducts(snap.docs.map((item) => ({
          id: item.id,
          nama: String(item.data().nama ?? item.data().title ?? ''),
          minimumStock: Number(item.data().minimumStock ?? 0),
        })))
      }, () => setError('Produk gagal dimuat.')),
      onSnapshot(collection(db, 'inventory'), (snap) => {
        const map = new Map<string, { quantity: number; reserved: number }>()
        snap.docs.forEach((item) => {
          const productId = String(item.data().productId ?? item.data().materialId ?? '')
          if (productId) map.set(productId, { quantity: Number(item.data().quantity ?? 0), reserved: Number(item.data().reserved ?? 0) })
        })
        setInventory(map); setLoading(false)
      }, () => { setError('Stok gagal dimuat.'); setLoading(false) }),
      onSnapshot(query(collection(db, 'stock_movements'), orderBy('createdAt', 'desc'), limit(25)), (snap) => {
        const mapped = snap.docs.map((item) => ({
          id: item.id,
          productId: String(item.data().productId ?? ''),
          type: String(item.data().type ?? ''),
          quantity: Number(item.data().quantity ?? 0),
          quantityBefore: Number(item.data().quantityBefore ?? 0),
          quantityAfter: Number(item.data().quantityAfter ?? 0),
          reason: String(item.data().reason ?? ''),
          createdBy: String(item.data().createdBy ?? ''),
          createdAt: item.data().createdAt,
        }))
        mapped.sort((a, b) => (parseDateValue(b.createdAt)?.getTime() ?? 0) - (parseDateValue(a.createdAt)?.getTime() ?? 0))
        setMovements(mapped)
      }, () => undefined),
    ]
    return () => stops.forEach((stop) => stop())
  }, [])

  const productNames = useMemo(() => new Map(products.map((p) => [p.id, p.nama])), [products])
  const rows = products
    .filter((p) => {
      if (!p.nama.toLowerCase().includes(search.toLowerCase())) return false
      const inv = inventory.get(p.id)
      const available = (inv?.quantity ?? 0) - (inv?.reserved ?? 0)
      const threshold = p.minimumStock > 0 ? p.minimumStock : LOW_STOCK_THRESHOLD
      if (stockStatusFilter === 'habis') return available <= 0
      if (stockStatusFilter === 'rendah') return available > 0 && available < threshold
      if (stockStatusFilter === 'cukup') return available >= threshold
      return true
    })
    .sort((a, b) => {
      if (stockSortBy === 'nama') return a.nama.localeCompare(b.nama)
      const avail = (x: Product) => { const inv = inventory.get(x.id); return (inv?.quantity ?? 0) - (inv?.reserved ?? 0) }
      return stockSortBy === 'available-asc' ? avail(a) - avail(b) : avail(b) - avail(a)
    })
  const lowCount = products.filter((p) => {
    const inv = inventory.get(p.id)
    const available = (inv?.quantity ?? 0) - (inv?.reserved ?? 0)
    return available < (p.minimumStock > 0 ? p.minimumStock : LOW_STOCK_THRESHOLD)
  }).length

  const openAdjust = (productId: string, initialMode: StockAdjustMode) => {
    setAdjustProductId(productId); setMode(initialMode); setAmount(''); setReason(''); setError(''); setDialogOpen(true)
  }

  const saveAdjust = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = Number(amount)
    if (!adjustProductId) return setError('Pilih produk terlebih dahulu.')
    if (!Number.isInteger(parsed) || parsed <= 0) return setError('Jumlah harus berupa angka bulat lebih dari 0.')
    if (mode !== 'masuk' && !reason.trim()) return setError('Alasan wajib diisi untuk stok keluar dan penyesuaian.')
    setSaving(true)
    try {
      await adjustStock(adjustProductId, mode, parsed, reason, { email: user?.email, label: reason })
      setMessage(`Stok "${productNames.get(adjustProductId) ?? ''}" diperbarui.`)
      setError(''); setDialogOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stok gagal diperbarui.')
    } finally { setSaving(false) }
  }

  const current = inventory.get(adjustProductId)

  return (
    <ShadcnAdminPage title="Stok" eyebrow="OPERASIONAL">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="sr-only" htmlFor="stock-search">Cari produk</label>
          <input id="stock-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari produk..." />
        </div>
        <label className="admin-filter-field">Status stok
          <select value={stockStatusFilter} onChange={(e) => setStockStatusFilter(e.target.value as typeof stockStatusFilter)} aria-label="Filter status stok">
            <option value="semua">Semua</option>
            <option value="habis">Habis</option>
            <option value="rendah">Stok rendah</option>
            <option value="cukup">Stok cukup</option>
          </select>
        </label>
        <label className="admin-filter-field">Urutkan
          <select value={stockSortBy} onChange={(e) => setStockSortBy(e.target.value as typeof stockSortBy)} aria-label="Urutan stok">
            <option value="nama">Nama A-Z</option>
            <option value="available-asc">Tersedia terendah</option>
            <option value="available-desc">Tersedia tertinggi</option>
          </select>
        </label>
        <button type="button" className="admin-secondary" onClick={() => { setSearch(''); setStockStatusFilter('semua'); setStockSortBy('nama') }}>Reset</button>
        <button className="admin-primary" onClick={() => openAdjust(products[0]?.id ?? '', 'masuk')} disabled={products.length === 0}>Tambah stok</button>
      </div>
      <p className="admin-muted" style={{ marginTop: 12 }}>
        {loading ? 'Memuat stok...' : `${lowCount} produk berstatus stok rendah (tersedia di bawah ${LOW_STOCK_THRESHOLD} atau stok minimum produk). Stok tereservasi berasal dari draft pesanan dan tidak dapat dikurangi lewat penyesuaian.`}
      </p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}

      <div className="admin-panel admin-list-panel">
        {loading ? <p className="admin-muted">Memuat stok...</p>
          : rows.length === 0 ? <div className="admin-empty">{products.length === 0 ? 'Belum ada produk. Tambahkan produk terlebih dahulu, lalu atur stoknya di sini.' : 'Tidak ada produk yang cocok dengan pencarian.'}</div>
          : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Produk</th><th>Status</th><th>Total</th><th>Tereservasi</th><th>Tersedia</th><th>Aksi</th></tr></thead>
                <tbody>
                  {rows.map((product) => {
                    const inv = inventory.get(product.id)
                    const quantity = inv?.quantity ?? 0
                    const reserved = inv?.reserved ?? 0
                    const available = quantity - reserved
                    const threshold = product.minimumStock > 0 ? product.minimumStock : LOW_STOCK_THRESHOLD
                    const low = available < threshold
                    return (
                      <tr key={product.id}>
                        <td data-label="Produk"><strong>{product.nama}</strong></td>
                        <td data-label="Status"><span className="admin-status">{low ? 'Stok rendah' : 'Stok cukup'}</span></td>
                        <td data-label="Total">{quantity}</td>
                        <td data-label="Tereservasi">{reserved}</td>
                        <td data-label="Tersedia">{available}</td>
                        <td data-label="Aksi"><div className="admin-table-actions">
                          <IconActionButton label="Stok masuk" onClick={() => openAdjust(product.id, 'masuk')}><Plus size={16} /></IconActionButton>
                          <IconActionButton label="Stok keluar" onClick={() => openAdjust(product.id, 'keluar')}><Minus size={16} /></IconActionButton>
                          <IconActionButton label="Sesuaikan stok" onClick={() => openAdjust(product.id, 'penyesuaian')}><SlidersHorizontal size={16} /></IconActionButton>
                        </div></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>

      <section className="admin-section">
        <p className="admin-kicker">RIWAYAT</p>
        <h2>Mutasi stok</h2>
        <div className="admin-panel admin-list-panel">
          {movements.length === 0 ? <div className="admin-empty">Belum ada mutasi stok.</div>
            : (
            <div className="admin-table-wrap" style={{ marginTop: 0 }}>
              <table className="admin-data-table">
                <thead><tr><th>Produk</th><th>Jenis</th><th>Perubahan</th><th>Stok</th><th>Alasan</th><th>Waktu</th></tr></thead>
                <tbody>
                  {movements.slice(0, 25).map((movement) => (
                    <tr key={movement.id}>
                      <td data-label="Produk"><strong>{productNames.get(movement.productId) ?? movement.productId}</strong></td>
                      <td data-label="Jenis"><span className="admin-status">{movementLabels[movement.type] ?? movement.type}</span></td>
                      <td data-label="Perubahan">{movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}</td>
                      <td data-label="Stok">{movement.quantityBefore} {'->'} {movement.quantityAfter}</td>
                      <td data-label="Alasan">{movement.reason || '-'}</td>
                      <td data-label="Waktu">{formatDateTimeValue(movement.createdAt)}{movement.createdBy ? ` · ${movement.createdBy}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <Dialog open={dialogOpen} onOpenChange={(next) => { if (!next) setDialogOpen(false) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah stok</DialogTitle>
            <DialogDescription>
              {current ? `Stok saat ini ${current.quantity}, tereservasi ${current.reserved}, tersedia ${current.quantity - current.reserved}. ` : ''}
              Penyesuaian menetapkan jumlah stok akhir; stok tidak boleh negatif atau di bawah jumlah tereservasi.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveAdjust} className="admin-dialog-form">
            <label>Produk
              <Combobox className="w-full" clearLabel="Pilih produk" options={products.map((p) => ({ value: p.id, label: p.nama }))} value={adjustProductId} onValueChange={setAdjustProductId} placeholder="Pilih produk" searchPlaceholder="Cari produk..." />
            </label>
            <label>Jenis perubahan
              <Combobox className="w-full" options={[{ value: 'masuk', label: 'Stok masuk (tambah)' }, { value: 'keluar', label: 'Stok keluar (kurangi)' }, { value: 'penyesuaian', label: 'Penyesuaian (tetapkan jumlah akhir)' }]} value={mode} onValueChange={(v) => setMode(v as StockAdjustMode)} />
            </label>
            <label>{mode === 'penyesuaian' ? 'Jumlah stok akhir' : 'Jumlah'}
              <input required inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder={mode === 'penyesuaian' ? 'Contoh: 20' : 'Contoh: 5'} />
            </label>
            <label>Alasan{mode === 'masuk' ? ' (opsional)' : ' (wajib)'}
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={mode === 'masuk' ? 'Contoh: Restok dari supplier' : 'Contoh: Rusak / opname / dipakai produksi'} />
            </label>
            {error && <p className="admin-error" role="alert">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan perubahan stok'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </ShadcnAdminPage>
  )
}
