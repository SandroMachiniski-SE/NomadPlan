import { useEffect, useRef, useState } from "react";
import { localizarEndereco } from "../../services/cidades";
import Icone from "../Icone";
import type { Posicao } from "../MapaDeLocalizacao";
import MapaDeLocalizacaoCarregavel from "../MapaDeLocalizacaoCarregavel";

interface LocalDaParadaProps {
  /** Nome digitado (a hospedagem): também serve para procurar no mapa quando não há endereço. */
  nome: string;
  /** Cidade da busca: o mapa começa nela e a procura de endereço fica dentro dela. */
  cidade: string;
  posicao: Posicao | null;
  aoMudar: (posicao: Posicao | null) => void;
}

type Aviso = { tipo: "sucesso" | "info" | "erro"; texto: string };

/**
 * Onde fica uma parada que não é um ponto cadastrado (a hospedagem digitada): a pessoa procura pelo
 * endereço ou pelo nome, ou clica no mapa / arrasta o pino. Sem posição a parada vale só como texto.
 */
function LocalDaParada({ nome, cidade, posicao, aoMudar }: LocalDaParadaProps) {
  const [endereco, setEndereco] = useState("");
  const [localizando, setLocalizando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [foco, setFoco] = useState<{ latitude: number; longitude: number; zoom: number; pedido: number } | null>(null);
  const pedidoAtual = useRef(0);
  // Com a posição já marcada (editando uma parada), o mapa abre nela e não vai para o centro da cidade.
  const jaTinhaPosicao = useRef(posicao !== null);

  // O mapa abre na cidade escolhida (sem aviso nenhum: é só para a pessoa não começar pelo Brasil todo).
  useEffect(() => {
    const cidadeLimpa = cidade.trim();

    if (!cidadeLimpa || jaTinhaPosicao.current) return;

    let ativo = true;

    // Espera a pessoa parar de digitar a cidade antes de levar o mapa até ela.
    const espera = window.setTimeout(() => {
      localizarEndereco("", cidadeLimpa)
        .then((achado) => {
          if (ativo && achado) {
            setFoco((atual) => ({ latitude: achado.latitude, longitude: achado.longitude, zoom: 13, pedido: (atual?.pedido ?? 0) + 1 }));
          }
        })
        .catch(() => undefined);
    }, 600);

    return () => {
      ativo = false;
      window.clearTimeout(espera);
    };
  }, [cidade]);

  async function procurar() {
    const consulta = endereco.trim() || nome.trim();

    if (!cidade.trim()) {
      setAviso({ tipo: "erro", texto: "Escolha a cidade para procurar no mapa." });
      return;
    }

    if (!consulta) {
      setAviso({ tipo: "erro", texto: "Digite o endereço ou o nome da hospedagem para procurar." });
      return;
    }

    const pedido = ++pedidoAtual.current;

    setLocalizando(true);
    setAviso(null);

    try {
      const achado = await localizarEndereco(consulta, cidade.trim());

      if (pedido !== pedidoAtual.current) return;

      if (!achado) {
        setAviso({ tipo: "erro", texto: "Não encontramos esse lugar. Navegue no mapa e clique onde fica." });
      } else if (achado.precisao === "endereco") {
        aoMudar({ latitude: achado.latitude, longitude: achado.longitude });
        setFoco((atual) => ({ latitude: achado.latitude, longitude: achado.longitude, zoom: 17, pedido: (atual?.pedido ?? 0) + 1 }));
        setAviso({ tipo: "sucesso", texto: `Encontrado: ${achado.descricao}. Confira no mapa e arraste o pino se precisar.` });
      } else {
        setFoco((atual) => ({ latitude: achado.latitude, longitude: achado.longitude, zoom: 13, pedido: (atual?.pedido ?? 0) + 1 }));
        setAviso({ tipo: "info", texto: `Não achamos o lugar exato; o mapa foi para ${achado.descricao}. Clique onde fica.` });
      }
    } catch (err) {
      console.error(err);

      if (pedido === pedidoAtual.current) {
        setAviso({ tipo: "erro", texto: "Não foi possível procurar agora. Clique no mapa onde fica." });
      }
    } finally {
      if (pedido === pedidoAtual.current) setLocalizando(false);
    }
  }

  function aoMarcar(latitude: number, longitude: number) {
    // Uma procura ainda em andamento não pode tirar o pino de onde a pessoa o colocou.
    pedidoAtual.current += 1;
    setLocalizando(false);
    setAviso(null);
    aoMudar({ latitude, longitude });
  }

  return (
    <div className="local-da-parada stack">
      <p className="field__hint">
        Opcional: marque onde fica para ele aparecer no mapa do roteiro. Procure pelo endereço ou pelo nome, ou clique no mapa
        e arraste o pino.
      </p>

      <div className="local-da-parada__busca">
        <label className="field">
          <span>
            Endereço <span className="field__optional">(opcional)</span>
          </span>
          <input
            type="text"
            maxLength={200}
            value={endereco}
            onChange={(e) => setEndereco(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void procurar();
              }
            }}
            placeholder="Ex.: Rua das Flores, 120"
          />
        </label>

        <button type="button" className="btn btn--outline btn--sm" onClick={() => void procurar()} disabled={localizando}>
          <Icone nome="localizar" />
          {localizando ? "Procurando..." : "Procurar no mapa"}
        </button>
      </div>

      {aviso && (
        <div
          className={`alert ${aviso.tipo === "sucesso" ? "alert--success" : aviso.tipo === "info" ? "alert--info" : "alert--warning"}`}
          role="status"
        >
          <p>{aviso.texto}</p>
        </div>
      )}

      <MapaDeLocalizacaoCarregavel posicao={posicao} foco={foco} aoMarcar={aoMarcar} altura={280} />

      {posicao && (
        <div className="cluster">
          <span className="muted small">
            Marcado: {posicao.latitude.toFixed(5)}, {posicao.longitude.toFixed(5)}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => aoMudar(null)}>
            Tirar do mapa
          </button>
        </div>
      )}
    </div>
  );
}

export default LocalDaParada;
