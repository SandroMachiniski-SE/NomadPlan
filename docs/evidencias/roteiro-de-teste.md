# Roteiro de teste para o avaliador

Site: **https://nomadplan.blackyears.com.br** (API: https://api.nomadplan.blackyears.com.br/health)

O roteiro leva cerca de 20 minutos. Cada parte diz com qual conta entrar e o que conferir. As senhas **não ficam neste
repositório** (ele é público): foram enviadas junto com o formulário de entrega.

## Contas de teste

| Papel | E-mail | O que essa conta libera |
| --- | --- | --- |
| Visitante | _(enviado no formulário)_ | Buscar, salvar, avaliar, gerar e montar roteiros, convidar pessoas, cadastrar lugares (vão para revisão) |
| Morador | _(enviado no formulário)_ | O mesmo do visitante; identifica quem mora na região |
| Negócio | _(enviado no formulário)_ | Cadastrar o próprio estabelecimento e pedir o selo de verificação |
| Gestor | _(enviado no formulário)_ | Ferramentas de pontos: importar (CSV) e exportar (CSV/GeoJSON) |
| Moderador | _(enviado no formulário)_ | Aprovar ou rejeitar lugares, avaliações, sugestões e pedidos de selo |
| Administrador | _(enviado no formulário)_ | Painel de administração: usuários e papéis, métricas de uso e auditoria |

## 1. Sem login: busca e mapa (2 min)

1. Abra o site. Em **Cidade**, digite `Joinville` e clique em **Buscar**.
2. Confira a lista de lugares e o mapa ao lado. Use os filtros (categoria, **aberto agora**, nota mínima).
3. Arraste o mapa para outra região e clique em **Buscar nesta área**.
4. Abra um lugar: veja horário, avaliações e fotos.

## 2. Visitante: roteiro sugerido e roteiro de carro (5 min)

1. Entre com a conta **Visitante**. Em **Perfil**, marque dois interesses (por exemplo, Natureza e Cultura).
2. Volte à busca: os lugares dos seus interesses aparecem primeiro.
3. Em **Roteiros → Gerar roteiro sugerido**, peça `Joinville`, 1 dia, 6 horas. Confira os horários de chegada e saída de
   cada parada, os avisos de lugares fechados e o mapa do dia.
4. Marque **Vou de carro**, saindo de outra cidade (por exemplo, Curitiba). Confira a estrada no mapa, o combustível
   estimado e, numa viagem longa, a sugestão de pernoite com a opção de trocar a cidade.
5. Clique em **Salvar como meu roteiro**. No roteiro salvo, mude a ordem das paradas (setas), use o **Checklist**,
   anote o **Orçamento** e gere o **Link público** para compartilhar.
6. Em **Quem participa**, convide outra conta da tabela como editora. Entre com ela e aceite o convite em **Convites**.

## 3. Negócio: cadastro de lugar pelo endereço e pelo mapa (4 min)

1. Entre com a conta **Negócio**. Em **Meus pontos → Novo ponto**, preencha nome, categoria e cidade (`Joinville`).
2. Digite um endereço real (por exemplo, `Rua do Príncipe, 300`) e saia do campo: o mapa vai até o endereço e as
   coordenadas são preenchidas sozinhas.
3. Clique em outro lugar do mapa ou arraste o pino: as coordenadas acompanham. O duplo clique só aproxima.
4. Preencha o horário de funcionamento (`Seg-Sex 9h-18h`), clique em **Cadastrar ponto** e depois em
   **Enviar para publicação**. O lugar fica esperando a moderação.
5. Num lugar já publicado sob a sua responsabilidade, use **Solicitar selo de verificação**.

## 4. Gestor: ferramentas de pontos (2 min)

1. Entre com a conta **Gestor**. Em **Meus pontos**, abra as **Ferramentas de inventário**: exporte os pontos de uma
   cidade em CSV ou GeoJSON e veja a importação por CSV (com o modelo de planilha).

## 5. Moderador: revisão (3 min)

1. Entre com a conta **Moderador** e abra **Moderação**.
2. Aprove o lugar enviado na parte 3. Rejeite outro item com um motivo: quem cadastrou vê o motivo para corrigir.
3. Saia e busque o lugar aprovado: ele aparece para o público.

## 6. Administrador: usuários, métricas e auditoria (3 min)

1. Entre com a conta **Administrador** e abra **Administração**.
2. Confira as métricas de uso (buscas, roteiros gerados, cadastros) e o gráfico diário. É possível baixar em CSV.
3. Na lista de usuários, veja o papel de cada conta. Troque o papel de uma conta de teste e confira que a mudança vale na
   hora.
4. Confira o registro de auditoria das ações administrativas.

## 7. Segurança e privacidade (opcional, 2 min)

- Em **Meu perfil**, ative a **Verificação em duas etapas** (TOTP) com um aplicativo autenticador.
- Em **Meu perfil → Privacidade e dados**, baixe os seus dados (LGPD) ou peça a exclusão da conta.
- Tente abrir `/admin` com uma conta que não é de administrador: o acesso é negado.

## Onde ver as evidências

- Cobertura de testes: [cobertura/](cobertura/)
- CI/CD: [ci-cd/](ci-cd/)
- Monitoramento: [monitoramento/](monitoramento/)
