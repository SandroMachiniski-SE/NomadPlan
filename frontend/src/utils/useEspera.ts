import { useEffect, useState } from "react";

/** O valor de quem está digitando, só depois de uma pausa: cada letra não vira uma consulta. */
export function useEspera<T>(valor: T, ms = 300): T {
  const [parado, setParado] = useState(valor);

  useEffect(() => {
    const espera = window.setTimeout(() => setParado(valor), ms);

    return () => window.clearTimeout(espera);
  }, [valor, ms]);

  return parado;
}
