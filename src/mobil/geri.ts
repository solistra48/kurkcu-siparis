// Telefonun geri tuşu: uygulama (MainActivity) her basışta bunu çağırır. Önce açık pencere kapanır, sonra ana menüye dönülür;
// ana menüde bir şey olmaz, uygulama kapanmaz.
export function geriTusu() {
  const son = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)].filter((x) => x.offsetParent !== null || getComputedStyle(x).position === 'fixed').pop()
  const d = son<HTMLDialogElement>('dialog[open]')
  if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return }
  const form = document.querySelector<HTMLElement>('.m-odeme-form')
  if (form) { [...form.querySelectorAll('button')].find((b) => b.textContent === 'İptal')?.click(); return }
  const perde = son('.m-perde')
  if (perde) { perde.click(); return }
  const odeme = son('.m-odeme')
  if (odeme) { odeme.querySelector<HTMLElement>('.m-odeme-alt button')?.click(); return }
  const depo = son('.dy-geri') // Depo Yönetim'de açık depodan listeye
  if (depo) { depo.click(); return }
  if (location.hash.startsWith('#m-')) history.back()
}
declare global { interface Window { __geri?: () => void } }
