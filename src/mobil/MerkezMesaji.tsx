import { saat } from '../lib/format'
import { useGelenMesajlar } from '../lib/mesaj'

// Merkezden gelen mesaj, hangi ekranda olunursa olunsun üstte durur; "Tamam" denince kapanır. Cevap yazılamaz.
export default function MerkezMesaji({ plasiyer }: { plasiyer: number | null }) {
  const { liste, tamam } = useGelenMesajlar(plasiyer)
  if (!liste.length) return null
  return (
    <div className="m-mesajlar" role="alert">
      {liste.map((m) => (
        <div key={m.id} className="m-mesaj">
          <div><b>📢 Merkezden mesaj</b><small>{saat(m.zaman)}</small></div>
          <p>{m.metin}</p>
          <button onClick={() => void tamam(m.id)}>Tamam</button>
        </div>
      ))}
    </div>
  )
}
