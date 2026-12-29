import { useState } from "react";
import api from "../../services/api";
import type { ReelDaConta } from "../../types/configuracao";
import { useAcao } from "../../utils/useAcao";
import Avisos from "./Avisos";

const MAXIMO_POR_VEZ = 12;

interface Pagina {
  dados: ReelDaConta[];
  proxima: string | null;
}

/** Os Reels da conta do NomadPlan: os marcados viram dicas em rascunho, com a capa e a legenda. */
function SeletorDeReels({ usuario, aoImportar }: { usuario: string; aoImportar: () => void }) {
  const [reels, setReels] = useState<ReelDaConta[] | null>(null);
  const [proxima, setProxima] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const { ocupado, erro, aviso, executar } = useAcao();

  const carregar = (apos: string | null) =>
    executar(async () => {
      const { data } = await api.get<Pagina>("/admin/instagram/reels", { params: apos ? { apos } : {} });
      setReels((atuais) => [...(apos ? (atuais ?? []) : []), ...data.dados]);
      setProxima(data.proxima);
    }, "Não foi possível buscar os Reels.");

  async function importar() {
    const deuCerto = await executar(
      () => api.post("/admin/instagram/reels/importar", { ids: marcados }),
      "Não foi possível trazer todos os Reels escolhidos. Confira os rascunhos antes de tentar de novo.",
      "Pronto: os Reels escolhidos estão nos rascunhos. Revise o texto e publique.",
    );

    // Mesmo com erro, alguns podem ter entrado: a lista de dicas é atualizada nos dois casos.
    aoImportar();

    if (deuCerto) {
      setReels((atuais) => atuais && atuais.map((r) => (marcados.includes(r.id) ? { ...r, idDica: r.idDica ?? 0 } : r)));
      setMarcados([]);
    }
  }

  const alternar = (id: string) => setMarcados((atuais) => (atuais.includes(id) ? atuais.filter((m) => m !== id) : [...atuais, id]));

  return (
    <section className="card card--pad stack" aria-labelledby="titulo-reels">
      <div className="spread">
        <div>
          <h3 id="titulo-reels">Reels de @{usuario}</h3>
          <p className="muted small">Marque os que viram dica. Eles entram como rascunho.</p>
        </div>
        <button type="button" className="btn btn--outline btn--sm" disabled={ocupado} onClick={() => void carregar(null)}>
          {reels ? "Atualizar" : "Ver meus Reels"}
        </button>
      </div>

      <Avisos erro={erro} aviso={aviso} />
      {ocupado && !reels && <p className="loading">Buscando no Instagram...</p>}
      {reels?.length === 0 && <p className="muted">Nenhum Reel encontrado nesta parte da conta.</p>}

      {reels && reels.length > 0 && (
        <ul className="reels">
          {reels.map((reel) => (
            <li key={reel.id}>
              <label className="reels__item">
                {reel.capaUrl ? <img src={reel.capaUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="reels__sem-capa" />}
                <span className="check">
                  <input
                    type="checkbox"
                    checked={marcados.includes(reel.id)}
                    disabled={ocupado || reel.idDica !== null || (marcados.length >= MAXIMO_POR_VEZ && !marcados.includes(reel.id))}
                    onChange={() => alternar(reel.id)}
                  />
                  <span className="reels__legenda">
                    {reel.legenda ?? (reel.publicadoEm ? `Reel de ${new Date(reel.publicadoEm).toLocaleDateString("pt-BR")}` : "Reel sem legenda")}
                  </span>
                </span>
                {reel.idDica !== null && <span className="badge badge--success">Já é dica</span>}
              </label>
            </li>
          ))}
        </ul>
      )}

      {reels && (
        <div className="form-actions">
          <button type="button" className="btn btn--primary" disabled={ocupado || marcados.length === 0} onClick={() => void importar()}>
            {ocupado ? "Aguarde..." : `Trazer para as dicas${marcados.length ? ` (${marcados.length})` : ""}`}
          </button>
          {proxima && (
            <button type="button" className="btn btn--ghost" disabled={ocupado} onClick={() => void carregar(proxima)}>
              Mostrar mais
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export default SeletorDeReels;
