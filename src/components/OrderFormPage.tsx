import { useEffect, useState } from 'react'
import { addDoc, collection, doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useCategories } from '../hooks/useCategories'
import { fileToResizedBase64 } from '../admin/shared'

export default function OrderFormPage() {
  const { categories } = useCategories()
  const [form, setForm] = useState({ customerName: '', whatsappNumber: '', buketType: '', budget: '', quantity: '1', warnaWrap: '', deliveryType: 'ambil', scheduledDate: '', scheduledTime: '', specialNote: '' })
  const [photos, setPhotos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [successOpen, setSuccessOpen] = useState(false)
  const [adminContacts, setAdminContacts] = useState<string[]>([])
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null)
  const update = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }))
  useEffect(() => { void getDoc(doc(db, 'app_settings', 'social_links')).then((snap) => { const data = snap.data() ?? {}; setAdminContacts([data.admin1, data.admin2].filter((value): value is string => typeof value === 'string' && value.trim().length > 0)) }).catch(() => undefined) }, [])
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      const now = new Date().toISOString()
      await addDoc(collection(db, 'draft_orders'), { ...form, budget: Number(form.budget.replace(/\D/g, '')), quantity: Number(form.quantity), referencePhotos: photos, status: 'draft', assignedFlorist: null, reservedInventory: {}, createdAt: now, updatedAt: now, submittedAt: null, createdBy: 'website' })
      setMessage('')
      setSuccessOpen(true)
      setForm({ customerName: '', whatsappNumber: '', buketType: '', budget: '', quantity: '1', warnaWrap: '', deliveryType: 'ambil', scheduledDate: '', scheduledTime: '', specialNote: '' }); setPhotos([])
    } catch { setMessage('Pesanan gagal dikirim. Coba lagi.') } finally { setBusy(false) }
  }
  return <main className="order-page"><header className="order-header"><a href="/">←</a><strong>Pengajuan Pesanan</strong></header><form className="order-form" onSubmit={submit}>
    <p className="order-note">Pastikan sudah diisi dengan benar. Pesanan yang sudah terkirim tidak dapat dibatalkan kembali.</p>
    <label>Nama<input required value={form.customerName} onChange={(e) => update('customerName', e.target.value)} placeholder="Masukkan nama Anda" /></label>
    <label>No. WhatsApp<input required value={form.whatsappNumber} onChange={(e) => update('whatsappNumber', e.target.value)} placeholder="08xx atau 62xx" /></label>
    <label>Jenis Buket<select required value={form.buketType} onChange={(e) => update('buketType', e.target.value)}><option value="">Pilih jenis buket...</option>{categories.map((c) => <option key={c.id} value={c.nama}>{c.nama}</option>)}</select></label>
    <label>Budget<input required inputMode="numeric" value={form.budget ? Number(form.budget.replace(/\D/g, '')).toLocaleString('id-ID') : ''} onChange={(e) => update('budget', e.target.value.replace(/\D/g, ''))} placeholder="Contoh: 500.000" /></label>
    <label>Jumlah<input required type="number" min="1" value={form.quantity} onChange={(e) => update('quantity', e.target.value)} /></label>
    <label>Warna Wrap<input value={form.warnaWrap} onChange={(e) => update('warnaWrap', e.target.value)} placeholder="Contoh: Merah, Putih, Gold" /></label>
    <fieldset><legend>Ambil / Antar / COD</legend>{[['ambil','Ambil'],['antar','Antar'],['cod','COD']].map(([value, label]) => <label className="order-radio" key={value}><input type="radio" name="delivery" checked={form.deliveryType === value} onChange={() => update('deliveryType', value)} />{label}</label>)}{(form.deliveryType === 'antar' || form.deliveryType === 'cod') && <p className="order-delivery-note">💡 ANTAR / COD: Terdapat biaya pengiriman</p>}</fieldset>
    <label>Hari & Tanggal Pengambilan<input required type="date" value={form.scheduledDate} onChange={(e) => update('scheduledDate', e.target.value)} /></label>
    <label>Waktu Pengambilan<input required type="time" min="08:00" max="21:00" value={form.scheduledTime} onChange={(e) => update('scheduledTime', e.target.value)} /></label>
    <label>Catatan Khusus (opsional)<textarea value={form.specialNote} onChange={(e) => update('specialNote', e.target.value)} placeholder="Masukkan catatan atau permintaan khusus..." /></label>
    <label>Foto Referensi (opsional)<small className="order-photo-hint">Maksimal 3 foto. Ukuran akan dikompres otomatis.</small><input type="file" accept="image/*" multiple onChange={async (e) => { const next = [...photos]; for (const file of Array.from(e.target.files ?? []).slice(0, 3 - next.length)) next.push(await fileToResizedBase64(file)); setPhotos(next) }} /><small>{photos.length} foto</small></label>
    {photos.length > 0 && <div className="order-photo-preview" aria-label="Pratinjau foto referensi">{photos.map((photo, index) => <div className="order-photo-item" key={index}><button type="button" className="order-photo-button" onClick={() => setPreviewPhoto(photo)}><img src={`data:image/jpeg;base64,${photo}`} alt={`Pratinjau foto ${index + 1}`} /></button><button type="button" className="order-photo-remove" onClick={() => setPhotos(photos.filter((_, i) => i !== index))}>Hapus</button></div>)}</div>}
    {previewPhoto && <div className="order-lightbox" role="dialog" aria-label="Foto referensi" onClick={() => setPreviewPhoto(null)}><img src={`data:image/jpeg;base64,${previewPhoto}`} alt="Foto referensi diperbesar" /><button type="button" onClick={() => setPreviewPhoto(null)}>Tutup</button></div>}
    {message && <p role="status" className="order-message">{message}</p>}<button disabled={busy} type="submit">{busy ? 'Mengirim...' : 'Kirim Pesanan'}</button>
    {successOpen && <div className="order-success-backdrop" role="dialog" aria-modal="true" aria-labelledby="order-success-title">
      <div className="order-success-dialog">
        <div className="order-success-icon" aria-hidden="true">✓</div>
        <h2 id="order-success-title">Pesanan berhasil dikirim</h2>
        <p>Terima kasih. Pengajuan pesanan Anda sudah kami terima. Tim Xclusive Gift akan segera menghubungi Anda.</p>
        <p className="order-contact-note">Untuk konfirmasi lebih lanjut, hubungi Admin 1 atau Admin 2.</p>
        {adminContacts.length > 0 && <div className="order-contact-links">{adminContacts.map((contact, index) => <a key={contact} href={contact} target="_blank" rel="noreferrer">Admin {index + 1} WhatsApp</a>)}</div>}
        <button type="button" onClick={() => { setSuccessOpen(false); window.location.href = '/' }}>Selesai</button>
      </div>
    </div>}
  </form></main>
}
