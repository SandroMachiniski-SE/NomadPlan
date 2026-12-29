import { useState, type FormEvent } from "react";
import api from "../../services/api";
import { guardarConfiguracoes, useConfiguracoes } from "../../services/configuracoes";
import type { ConexaoInstagram, ConfiguracaoSite } from "../../types/configuracao";
import { useAcao } from "../../utils/useAcao";
import { useCarregar } from "../../utils/useCarregar";
import ErroComRetentativa from "../ErroComRetentativa";
import LinkInstagram from "../LinkInstagram";
import Avisos from "./Avisos";

/** O perfil que aparece para todos, na aba Dicas e no rodapé. */
function PerfilPublico() {
  const { instagramUrl, instagramUsuario } = useConfiguracoes();
  const [perfil, setPerfil] = useState<string | null>(null);
  const { ocupado, erro, aviso, executar } = useAcao();
  const valor = perfil ?? (instagramUsuario ? `@${instagramUsuario}` : "");

  const salvar = (novo: string) =>
    executar(
      async () => {
        const { data } = await api.patch<ConfiguracaoSite>("/admin/configuracoes", { instagramUrl: novo });
        guardarConfiguracoes(data);
        setPerfil(null);
      },
      "Não foi possível salvar o perfil.",
      novo ? "Perfil salvo. O botão já aparece no app." : "Perfil removido. O botão não aparece mais no app.",
    );

  function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    void salvar(valor.trim());
  }

  return (
    <form className="card card--pad form" onSubmit={aoEnviar} aria-label="Perfil do Instagram">
      <h3>Perfil do NomadPlan no Instagram</h3>
      <label className="field">
        <span>Perfil</span>
        <input type="text" placeholder="@nomadplan" maxLength={200} value={valor} onChange={(e) => setPerfil(e.target.value)} />
        <span className="field__hint">Aceita @usuario ou o endereço do perfil.</span>
      </label>
      {instagramUrl ? (
        <div className="stack stack--sm">
          <span className="muted small">Como aparece na aba Dicas:</span>
          <div>
            <LinkInstagram className="btn btn--outline" />
          </div>
        </div>
      ) : (
        <p className="muted small">A conta ainda não foi criada? O botão fica oculto no app até você informar o perfil.</p>
      )}
      <Avisos erro={erro} aviso={aviso} />
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={ocupado}>
          Salvar
        </button>
        {instagramUrl && (
          <button type="button" className="btn btn--ghost" disabled={ocupado} onClick={() => void salvar("")}>
            Limpar
          </button>
        )}
      </div>
    </form>
  );
}

/** A ligação com a conta, que permite escolher os Reels dela na aba Dicas do painel. */
function ContaConectada() {
  const conexao = useCarregar<ConexaoInstagram>("/admin/instagram");
  const [token, setToken] = useState("");
  const { ocupado, erro, aviso, executar } = useAcao();

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const deuCerto = await executar(
      () => api.put("/admin/instagram", { token: token.trim() }),
      "Não foi possível conectar a conta.",
      "Conta conectada. Os Reels já podem ser escolhidos na aba Dicas.",
    );

    if (deuCerto) {
      setToken("");
      conexao.recarregar();
    }
  }

  async function desconectar() {
    if (!window.confirm("Desconectar a conta? As dicas que já existem continuam no app.")) return;

    await executar(() => api.delete("/admin/instagram"), "Não foi possível desconectar.", "Conta desconectada.");
    conexao.recarregar();
  }

  if (conexao.falha) return <ErroComRetentativa mensagem="Não foi possível consultar a conexão." aoTentar={conexao.recarregar} />;

  const situacao = conexao.dados;

  return (
    <form className="card card--pad form" onSubmit={aoEnviar} aria-label="Conta do Instagram">
      <h3>Escolher os Reels da conta</h3>
      {situacao?.conectado ? (
        <>
          <p>
            Conectado a <strong>@{situacao.usuario}</strong>. O acesso vale até {new Date(situacao.expiraEm!).toLocaleDateString("pt-BR")} e é
            renovado sozinho.
          </p>
          <Avisos erro={erro} aviso={aviso} />
          <div className="form-actions">
            <button type="button" className="btn btn--danger-outline" disabled={ocupado} onClick={() => void desconectar()}>
              Desconectar
            </button>
          </div>
        </>
      ) : (
        <>
          {situacao?.usuario && (
            <p className="muted">O acesso a @{situacao.usuario} venceu. Gere outro token e conecte de novo.</p>
          )}
          <ol className="small">
            <li>No Instagram, deixe a conta pública e do tipo profissional (empresa ou criador).</li>
            <li>
              Em{" "}
              <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer">
                developers.facebook.com/apps
              </a>
              , crie um aplicativo com o produto Instagram.
            </li>
            <li>Abra “API setup with Instagram login” e, em “Generate access tokens”, adicione a conta do NomadPlan.</li>
            <li>Gere o token, copie e cole aqui.</li>
          </ol>
          <label className="field">
            <span>Token de acesso</span>
            <input type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} />
            <span className="field__hint">Fica criptografado no servidor e não aparece de novo.</span>
          </label>
          <Avisos erro={erro} aviso={aviso} />
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={ocupado || !token.trim()}>
              {ocupado ? "Conectando..." : "Conectar"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

/** Seção "Configurações" do painel. */
function PainelConfiguracoes() {
  return (
    <div className="curadoria">
      <PerfilPublico />
      <ContaConectada />
    </div>
  );
}

export default PainelConfiguracoes;
