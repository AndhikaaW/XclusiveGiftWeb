import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { ShadcnAdminPage, logAudit } from '../shared'
import { Button } from '@/components/ui/button'

interface Links { shopee: string; sidePart: string; admin1: string; admin2: string }
const emptyLinks: Links = { shopee: '', sidePart: '', admin1: '', admin2: '' }
const fields: { key: keyof Links; label: string; hint: string; placeholder: string }[] = [
  { key: 'shopee', label: 'Shopee', hint: 'Tautan toko Shopee', placeholder: 'https://shopee.co.id/...' },
  { key: 'sidePart', label: 'Side Part', hint: 'Tautan Side Part / seserahan', placeholder: 'https://...' },
  { key: 'admin1', label: 'Admin 1 WhatsApp', hint: 'Tautan WhatsApp admin 1 (wa.me)', placeholder: 'https://wa.me/628...' },
  { key: 'admin2', label: 'Admin 2 WhatsApp', hint: 'Tautan WhatsApp admin 2 (wa.me)', placeholder: 'https://wa.me/628...' },
]

function validateUrl(value: string): string | null {
  if (!value.trim()) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'URL harus diawali http:// atau https://.'
    return null
  } catch { return 'Format URL tidak valid.' }
}

export default function SocialLinksPage({ user }: { user?: User }) {
  const [links, setLinks] = useState<Links>(emptyLinks)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => onSnapshot(doc(db, 'app_settings', 'social_links'), (snap) => {
    if (snap.exists()) {
      const d = snap.data()
      setLinks({
        shopee: String(d.shopee ?? ''), sidePart: String(d.sidePart ?? ''),
        admin1: String(d.admin1 ?? ''), admin2: String(d.admin2 ?? ''),
      })
    }
    setLoading(false)
  }, () => { setError('Tautan sosial gagal dimuat.'); setLoading(false) }), [])

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    for (const field of fields) {
      const validationError = validateUrl(links[field.key])
      if (validationError) return setError(`${field.label}: ${validationError}`)
    }
    setSaving(true)
    try {
      await setDoc(doc(db, 'app_settings', 'social_links'), {
        shopee: links.shopee.trim(), sidePart: links.sidePart.trim(),
        admin1: links.admin1.trim(), admin2: links.admin2.trim(),
        updatedAt: new Date().toISOString(), updatedBy: user?.email ?? '',
      }, { merge: true })
      void logAudit('perbarui', 'app_settings/social_links', 'social_links', user?.email)
      setMessage('Tautan sosial tersimpan dan langsung tampil di landing page.')
      setError('')
    } catch { setError('Tautan sosial gagal disimpan.') } finally { setSaving(false) }
  }

  return (
    <ShadcnAdminPage title="Tautan Sosial" eyebrow="PENGATURAN LANDING">
      <p className="admin-muted" style={{ marginTop: 16 }}>
        Tautan kosong disembunyikan dari landing page. Isi hanya tautan yang aktif. Perubahan langsung berlaku begitu disimpan.
      </p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}
      {loading ? <p className="admin-muted">Memuat tautan sosial...</p> : (
        <>
          <form onSubmit={save} className="admin-panel" style={{ display: 'grid', gap: 16, maxWidth: 720 }}>
            {fields.map((field) => (
              <label key={field.key} style={{ display: 'grid', gap: 7, color: '#164e4e', fontSize: 13, fontWeight: 600 }}>
                {field.label}
                <input
                  type="url" inputMode="url" value={links[field.key]}
                  onChange={(e) => setLinks({ ...links, [field.key]: e.target.value })}
                  placeholder={field.placeholder}
                  style={{ minHeight: 46, padding: '0 13px', border: '1px solid #c2e6e4', borderRadius: 10, font: 'inherit', background: 'white' }}
                />
                <small className="admin-muted" style={{ fontWeight: 400 }}>{field.hint}</small>
              </label>
            ))}
            <div style={{ display: 'flex', gap: 10 }}>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan tautan'}</Button>
              <Button type="button" variant="outline" onClick={() => setLinks(emptyLinks)}>Kosongkan semua</Button>
            </div>
          </form>

        </>
      )}
    </ShadcnAdminPage>
  )
}
