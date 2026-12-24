import { collection, doc, getDocs, limit, query, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { logAudit } from './shared'

export interface InventoryRecord {
  docId: string | null
  productId: string
  quantity: number
  reserved: number
}

export async function getInventoryFor(productId: string): Promise<InventoryRecord> {
  const snap = await getDocs(query(collection(db, 'inventory'), where('productId', '==', productId), limit(1)))
  if (snap.empty) return { docId: null, productId, quantity: 0, reserved: 0 }
  const item = snap.docs[0]
  const data = item.data()
  return {
    docId: item.id,
    productId,
    quantity: Number(data.quantity ?? 0),
    reserved: Number(data.reserved ?? 0),
  }
}

function inventoryRef(record: InventoryRecord) {
  return record.docId ? doc(db, 'inventory', record.docId) : doc(collection(db, 'inventory'))
}

function nowIso() { return new Date().toISOString() }

interface OpContext { email?: string | null; label?: string }

/** Terapkan selisih reservasi (new - old) untuk banyak produk dalam satu batch. */
export async function applyReservationDelta(oldItems: Record<string, number>, newItems: Record<string, number>, productNames: Map<string, string>, ctx: OpContext = {}) {
  const productIds = [...new Set([...Object.keys(oldItems), ...Object.keys(newItems)])]
  const records = new Map<string, InventoryRecord>()
  for (const productId of productIds) records.set(productId, await getInventoryFor(productId))

  for (const productId of productIds) {
    const delta = (newItems[productId] ?? 0) - (oldItems[productId] ?? 0)
    if (delta <= 0) continue
    const record = records.get(productId)!
    const available = record.quantity - record.reserved
    if (available < delta) {
      throw new Error(`Stok "${productNames.get(productId) ?? productId}" tidak mencukupi. Tersedia ${Math.max(available, 0)}, diminta tambahan ${delta}.`)
    }
  }

  const batch = writeBatch(db)
  for (const productId of productIds) {
    const delta = (newItems[productId] ?? 0) - (oldItems[productId] ?? 0)
    if (delta === 0) continue
    const record = records.get(productId)!
    const newReserved = Math.max(0, record.reserved + delta)
    const ts = nowIso()
    const payload = record.docId
      ? { reserved: newReserved, updatedAt: ts }
      : { productId, materialId: productId, quantity: 0, reserved: newReserved, lastRestocked: ts, createdAt: ts, updatedAt: ts }
    batch.set(inventoryRef(record), payload, { merge: true })
    batch.set(doc(collection(db, 'stock_movements')), {
      productId, type: delta > 0 ? 'reservasi' : 'lepas_reservasi',
      quantity: delta, quantityBefore: record.quantity - record.reserved, quantityAfter: record.quantity - newReserved,
      reservedBefore: record.reserved, reservedAfter: newReserved,
      reason: ctx.label ?? '', createdBy: ctx.email ?? '', createdAt: ts,
    })
  }
  await batch.commit()
}

/** Potong stok saat konfirmasi: quantity -= qty, reserved -= qty (clamp >= 0). */
export async function deductReserved(items: Record<string, number>, productNames: Map<string, string>, ctx: OpContext = {}) {
  const records = new Map<string, InventoryRecord>()
  for (const productId of Object.keys(items)) records.set(productId, await getInventoryFor(productId))
  for (const [productId, qty] of Object.entries(items)) {
    const record = records.get(productId)!
    if (record.quantity < qty) {
      throw new Error(`Stok "${productNames.get(productId) ?? productId}" tidak mencukupi untuk dipotong. Tersedia ${record.quantity}, diminta ${qty}.`)
    }
  }
  const batch = writeBatch(db)
  for (const [productId, qty] of Object.entries(items)) {
    const record = records.get(productId)!
    const ts = nowIso()
    batch.set(inventoryRef(record), {
      ...(record.docId ? {} : { productId, materialId: productId, lastRestocked: ts, createdAt: ts }),
      quantity: record.quantity - qty,
      reserved: Math.max(0, record.reserved - qty),
      updatedAt: ts,
    }, { merge: true })
    batch.set(doc(collection(db, 'stock_movements')), {
      productId, type: 'potong', quantity: -qty,
      quantityBefore: record.quantity, quantityAfter: record.quantity - qty,
      reservedBefore: record.reserved, reservedAfter: Math.max(0, record.reserved - qty),
      reason: ctx.label ?? '', createdBy: ctx.email ?? '', createdAt: ts,
    })
  }
  await batch.commit()
}

export type StockAdjustMode = 'masuk' | 'keluar' | 'penyesuaian'

/** Tambah/kurangi/sesuaikan stok fisik. Menolak hasil negatif atau di bawah stok tereservasi. */
export async function adjustStock(productId: string, mode: StockAdjustMode, amount: number, reason: string, ctx: OpContext = {}) {
  const record = await getInventoryFor(productId)
  const newQuantity = mode === 'penyesuaian' ? amount : mode === 'masuk' ? record.quantity + amount : record.quantity - amount
  if (newQuantity < 0) throw new Error('Stok tidak boleh negatif.')
  if (newQuantity < record.reserved) {
    throw new Error(`Stok tidak boleh kurang dari jumlah tereservasi (${record.reserved} dari draft pesanan). Lepaskan reservasi draft terlebih dahulu atau sesuaikan jumlahnya.`)
  }
  const ts = nowIso()
  const batch = writeBatch(db)
  batch.set(inventoryRef(record), {
    ...(record.docId ? {} : { productId, materialId: productId, reserved: 0, createdAt: ts }),
    quantity: newQuantity, lastRestocked: ts, updatedAt: ts,
  }, { merge: true })
  batch.set(doc(collection(db, 'stock_movements')), {
    productId, type: mode, quantity: newQuantity - record.quantity,
    quantityBefore: record.quantity, quantityAfter: newQuantity,
    reservedBefore: record.reserved, reservedAfter: record.reserved,
    reason: reason.trim(), createdBy: ctx.email ?? '', createdAt: ts,
  })
  await batch.commit()
  void logAudit(`stok_${mode}`, 'inventory', record.docId ?? productId, ctx.email, reason.trim())
}
