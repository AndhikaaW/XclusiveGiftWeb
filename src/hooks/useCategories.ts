import { useEffect, useState } from 'react'
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'

export interface Category {
  id: string
  nama: string
  order?: number
  isActive?: boolean
}

export function useCategories() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Jangan pakai where(isActive == true): data kategori lama bisa tidak
    // memiliki field isActive. Nilai tanpa field dianggap aktif kompatibel.
    const q = query(collection(db, 'categories'), orderBy('nama', 'asc'))

    const unsub = onSnapshot(
      q,
      (snap) => {
        const data: Category[] = snap.docs
          .map((d) => ({
            id: d.id,
            nama: (d.data().nama as string) ?? '',
            order: typeof d.data().order === 'number' ? (d.data().order as number) : undefined,
            isActive: d.data().isActive !== false,
          }))
          .filter((cat) => cat.nama && cat.isActive !== false)
          .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.nama.localeCompare(b.nama))
        setCategories(data)
        setLoading(false)
      },
      () => {
        setLoading(false)
      }
    )

    return () => unsub()
  }, [])

  return { categories, loading }
}
