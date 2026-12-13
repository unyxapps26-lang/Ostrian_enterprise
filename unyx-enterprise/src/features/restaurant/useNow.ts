import { useEffect, useState } from "react"

/** Atualiza o relógio da tela a cada 30 s (tempo de espera e horário de retirada). */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}
