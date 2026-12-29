import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { extrairMensagemErro } from "../../utils/erro";
import Icone from "../Icone";

const VAZIO = { nome: "", email: "", telefone: "", periodoPretendido: "", quantidadePessoas: "", mensagem: "", consentimento: false };

/** Pedido de informação sobre um passeio (não é reserva). O texto do aceite tem versão gravada na API. */
function FormularioInteresse({ idPasseio, parceiro }: { idPasseio: number; parceiro: string }) {
  const [dados, setDados] = useState(VAZIO);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (campos: Partial<typeof VAZIO>) => setDados((atual) => ({ ...atual, ...campos }));

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    setEnviado(false);

    try {
      setEnviando(true);
      await api.post(`/passeios/${idPasseio}/interesses`, {
        ...dados,
        quantidadePessoas: dados.quantidadePessoas ? Number(dados.quantidadePessoas) : null,
      });
      setDados(VAZIO);
      setEnviado(true);
    } catch (falha) {
      setErro(extrairMensagemErro(falha, "Não foi possível enviar agora. Tente de novo em instantes."));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="form" onSubmit={aoEnviar} aria-label="Pedido de informação">
      <div className="form-grid">
        <label className="field">
          <span>Nome</span>
          <input type="text" required minLength={2} maxLength={120} autoComplete="name" value={dados.nome} onChange={(e) => mudar({ nome: e.target.value })} />
        </label>
        <label className="field">
          <span>E-mail</span>
          <input type="email" required maxLength={254} autoComplete="email" value={dados.email} onChange={(e) => mudar({ email: e.target.value })} />
        </label>
        <label className="field">
          <span>
            Telefone <span className="field__optional">(opcional)</span>
          </span>
          <input type="tel" maxLength={30} autoComplete="tel" value={dados.telefone} onChange={(e) => mudar({ telefone: e.target.value })} />
        </label>
        <label className="field">
          <span>
            Quantas pessoas <span className="field__optional">(opcional)</span>
          </span>
          <input
            type="number"
            min={1}
            max={200}
            step={1}
            value={dados.quantidadePessoas}
            onChange={(e) => mudar({ quantidadePessoas: e.target.value })}
          />
        </label>
        <label className="field field--full">
          <span>
            Quando pretende ir <span className="field__optional">(opcional)</span>
          </span>
          <input
            type="text"
            maxLength={120}
            placeholder="Ex.: segunda quinzena de julho"
            value={dados.periodoPretendido}
            onChange={(e) => mudar({ periodoPretendido: e.target.value })}
          />
        </label>
        <label className="field field--full">
          <span>
            Mensagem <span className="field__optional">(opcional)</span>
          </span>
          <textarea rows={4} maxLength={1000} value={dados.mensagem} onChange={(e) => mudar({ mensagem: e.target.value })} />
        </label>
      </div>

      <label className="check consentimento">
        <input type="checkbox" checked={dados.consentimento} onChange={(e) => mudar({ consentimento: e.target.checked })} />
        <span>
          Autorizo o NomadPlan a enviar os dados deste formulário para {parceiro}, que organiza este passeio, responder ao meu
          contato.
        </span>
      </label>
      <p className="muted small">
        Usamos os dados só para isso. <Link to="/privacidade">Política de Privacidade</Link>
      </p>

      {erro && (
        <div className="alert alert--error" role="alert">
          <Icone nome="alerta" />
          <p>{erro}</p>
        </div>
      )}
      {enviado && (
        <div className="alert alert--success" role="status">
          <Icone nome="check" />
          <p>Recebemos seu interesse. A empresa entra em contato.</p>
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={!dados.consentimento || enviando}>
          {enviando ? "Enviando..." : "Enviar pedido de informação"}
        </button>
      </div>
    </form>
  );
}

export default FormularioInteresse;
