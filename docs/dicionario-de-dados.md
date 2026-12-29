# Dicionário de dados

Banco PostgreSQL 16 com a extensão PostGIS. O esquema é definido em `backend/prisma/schema.prisma` e evolui por *migrations* SQL escritas à mão em `backend/prisma/migrations/` (aplicadas com `npx prisma migrate deploy`; **não use `prisma migrate dev`**, que tentaria apagar a coluna `geom`, gerada pelo Postgres e invisível ao Prisma).

## Tipos enumerados

| Tipo | Valores |
| --- | --- |
| `TipoConta` | `VISITANTE`, `MORADOR`, `NEGOCIO`, `GESTOR`, `MODERADOR`, `ADMIN` |
| `StatusPonto` | `RASCUNHO`, `PENDENTE_VERIFICACAO` (aguardando moderação), `PUBLICADO`, `REJEITADO` |
| `OrigemRegistro` | `USUARIO` (cadastro pela tela), `IMPORTACAO` (arquivo CSV/GeoJSON), `API` (OpenStreetMap). RNF19. |
| `PeriodoDoDia` | `MANHA`, `TARDE`, `NOITE`, `DIA_INTEIRO` (período de uma parada, para quem planeja sem horário) |
| `PapelColaborador` | `EDITOR`, `LEITOR` (o dono é quem criou o roteiro, em `roteiro.id_usuario`) |
| `StatusSolicitacao` | `PENDENTE`, `APROVADA`, `REJEITADA` (sugestões, verificações e avaliações) |

## Tabelas

### `usuario`

| Coluna | Tipo | Descrição |
| --- | --- | --- |
| `id` | serial, PK | |
| `nome`, `email` (único) | texto | Dados de identificação. Na anonimização (LGPD) são substituídos por valores neutros. |
| `senha_hash` | texto | Hash bcrypt (10 rodadas). Nunca trafega pela API. |
| `tipo_conta` | `TipoConta` | Papel; padrão `VISITANTE`. |
| `cidade_base`, `interesses[]` | texto, texto[] | Preferências usadas nas recomendações. |
| `codigo_municipio_base` | inteiro, FK → `municipio` | Município de casa (saída da viagem de carro). Gravado junto com `cidade_base`. |
| `consumo_km_por_litro` | decimal(4,1) | Consumo do carro (3 a 40 km/l), para estimar o combustível. |
| `idioma` | texto | `pt-BR`, `en` ou `es`. |
| `preferencias_acessibilidade[]` | texto[] | `mobilidade_reduzida`, `deficiencia_visual`, `deficiencia_auditiva`, `banheiro_adaptado`, `estacionamento_reservado`. |
| `reputacao` | inteiro | +2 por sugestão aprovada, +1 por avaliação aprovada. A partir de 5, as sugestões são aplicadas direto. |
| `ativo` | booleano | Conta desativada perde o acesso imediatamente. |
| `mfa_ativo`, `mfa_segredo` | booleano, texto | 2FA por TOTP. O segredo é guardado **cifrado** (AES-256-GCM). |
| `consentimento_em` | timestamp | Quando aceitou a Política de Privacidade. |
| `removido_em` | timestamp | Quando a conta foi anonimizada. |
| `data_criacao` | timestamp | |

### `ponto_turistico`

| Coluna | Tipo | Descrição |
| --- | --- | --- |
| `id` | serial, PK | |
| `nome`, `categoria`, `cidade` | texto | Obrigatórios. |
| `codigo_municipio` | inteiro, FK → `municipio` | A cidade exata do ponto: entre as de mesmo nome que `cidade`, a de sede mais próxima das coordenadas (até 300 km). Nulo quando não dá para ter certeza. Calculado pelo sistema a cada cadastro, edição ou importação; ainda não muda buscas nem roteiros. |
| `descricao`, `endereco`, `faixa_preco`, `acessibilidade`, `site_oficial`, `telefone_contato`, `imagem_url` | texto | Opcionais. `acessibilidade` é texto livre, interpretado por palavras-chave nas preferências do perfil. |
| `horario_funcionamento` | texto | Ex.: `Seg-Sex 9h-18h; Sáb 9h-13h`, `Todos os dias, 24h`. Interpretado pelo filtro "aberto agora" e pelo gerador de roteiros. |
| `latitude`, `longitude` | decimal | WGS84. |
| `geom` | `geography(Point,4326)` | **Gerada** pelo Postgres a partir de latitude/longitude, com índice GiST; usada nas buscas por raio. |
| `status` | `StatusPonto` | Fluxo: rascunho → pendente → publicado/rejeitado. |
| `selo_verificado` | booleano | Selo concedido pela moderação. |
| `motivo_rejeicao` | texto | Preenchido ao rejeitar. |
| `versao` | inteiro | Contador para o bloqueio otimista de edição (RB08). |
| `id_responsavel` | FK → `usuario` | Dono do cadastro. Nulo nos pontos importados do OpenStreetMap. |
| `origem` | `OrigemRegistro` | Como o registro entrou no sistema (RNF19). Junto com `data_criacao`, `data_atualizacao`, `versao` e o histórico em `versao_ponto`, permite rastrear cada ponto. |
| `id_osm` | texto, único | Elemento do OpenStreetMap de onde vieram os dados (`node/123`, `way/456`). Impede que uma nova importação duplique o ponto. Um ponto cadastrado à mão também pode ter, quando a importação o reconheceu pelo nome. |
| `sincronizado_em` | timestamp | Última importação (OpenStreetMap ou Overture Maps) que passou por este ponto. |
| `id_overture` | texto, único | Lugar do Overture Maps que completou telefone e site do ponto, ou de onde veio a hospedagem. |
| `id_google`, `google_buscado_em` | texto, timestamp | Identificador do lugar no Google Places (`place_id`) e quando ele foi procurado. É o único dado do Google guardado, como os termos do Google permitem; horário, nota e foto do Google são consultados na hora e nunca gravados. Um lugar que o Google não achou só é procurado de novo depois de 30 dias. |
| `imagem_credito`, `imagem_fonte` | texto | Autor, licença e página de origem da foto quando ela veio do Wikimedia Commons (a licença exige o crédito junto da imagem). Apagados quando alguém envia uma foto própria. |
| `data_criacao`, `data_atualizacao` | timestamp | |

Índices: `cidade`, `codigo_municipio`, `categoria`, `status`, `id_osm` (único), `geom` (GiST).

### `avaliacao`

`id`, `id_ponto` (FK, remove em cascata), `id_autor` (FK), `nota` (1–5), `comentario`, `foto_url`, `status` (`StatusSolicitacao`), `motivo_rejeicao`, `motivo_retencao` (`conteudo_suspeito` ou `foto_anexada`: por que ficou em análise), `data_criacao`. **Único por (`id_ponto`, `id_autor`)**: uma avaliação por pessoa e ponto, garantido pelo banco.

### `sugestao_edicao`

`id`, `id_ponto` (FK, cascata), `id_autor` (FK), `campos_propostos` (JSON `{ campo: novoValor }`), `mensagem`, `status`, `id_moderador`, `motivo_rejeicao`, `motivo_retencao`, `data_criacao`, `data_resolucao`.

### `solicitacao_verificacao`

`id`, `id_ponto` (FK, cascata), `id_solicitante` (FK), `comprovacao`, `status`, `id_moderador`, `motivo_rejeicao`, `data_criacao`, `data_resolucao`.

### `versao_ponto` e `versao_roteiro`

Histórico de alterações (RF26). `id`, `id_ponto`/`id_roteiro` (FK, cascata), `dados` (JSON com o retrato completo antes da mudança), `id_autor`, `motivo` (pontos: `edicao`, `antes_de_restaurar`, os de sugestões aplicadas, `Complementado com dados do OpenStreetMap`, `Complementado com dados do Overture Maps` e `Conferido na fonte oficial (<endereço>)`; roteiros: `edicao`, `adicionar_ponto`, `remover_ponto`, `reordenar`, `organizar`, `otimizar`, `antes_de_restaurar`), `data_criacao`. O roteiro guarda até 50 versões.

### `roteiro` e `item_roteiro`

`roteiro`: `id`, `nome`, `descricao`, `cidade`, `data_inicio`, `data_fim`, `id_usuario` (FK), `publico`, `slug_publico` (único; link de compartilhamento), `notas` (anotações livres, só do dono), `orcamento_centavos` (teto de gastos), `numero_pessoas` (quantas pessoas viajam; padrão 1; multiplica os custos "por pessoa"), `data_criacao`, `data_atualizacao`. Viagem de carro (nulos sem ela): `viagem_origem` (FK → `municipio`), `km_por_dia`, `horas_por_dia`, `viagem_volta`, `consumo_km_por_litro`, `preco_litro_centavos`.
`item_roteiro`: `id`, `id_roteiro` (FK, cascata), `id_ponto` (FK, nulo nas atividades livres), `titulo` (nome da atividade livre), `dia` (1 a 90; padrão 1), `ordem` (vale dentro de cada dia), `periodo` (`PeriodoDoDia`), `pernoite` (onde se dorme naquela noite), `observacao`, `custo_centavos` (custo previsto; dinheiro em centavos inteiros), `custo_por_pessoa` (o custo vale para cada pessoa, e não para o local inteiro), `latitude` e `longitude` (onde fica uma parada livre, marcado no mapa; nulos nas de ponto cadastrado), `data_criacao`. Regras no banco: toda parada tem ponto ou título (CHECK); uma pernoite por dia (índice único parcial); como visita, cada ponto entra uma vez por roteiro, mas o mesmo hotel pode ser a pernoite de várias noites (índice único parcial em (`id_roteiro`, `id_ponto`) onde não é pernoite).

### `trecho_estrada`

Um trecho dirigido da viagem de carro de um roteiro salvo: um dia só de estrada ou um trecho curto descontado de um dia na cidade. `id`, `id_roteiro` (FK, cascata), `dia`, `perna` (0 = casa → 1ª cidade), `noite` (nulo no trecho que chega ao fim da perna), `de_nome`, `para_nome` ("Cidade/UF"), `metros`, `segundos`, `ocupa_o_dia`, `no_fim_do_dia` (volta curta), `litros`, `custo_combustivel_centavos`, `tracado` (JSON `[lat, lon][]`, até 400 pontos, só para o mapa). Índice em (`id_roteiro`, `dia`). Fica preso ao número do dia.

### `municipio`

Os 5.571 municípios do IBGE (`npm run municipios:importar`, de `backend/prisma/dados/municipios.json`; fonte: kelvins/municipios-brasileiros, MIT, a partir do IBGE). `codigo_ibge` (PK), `nome`, `nome_normalizado` (sem acento, para a busca), `uf`, `latitude`, `longitude` (sede), `geom` (gerada, GIST), `resumo_osm` (JSON com até 40 hospedagens e 10 atrações a até 8 km da sede, e os totais) e `resumo_em` (o resumo vale 30 dias). Índice comum em (`nome_normalizado`, `uf`).

Também guarda as cidades dos outros países da América do Sul (`npm run cidades:importar`, de `backend/prisma/dados/cidades-america-do-sul.json`; fonte: [GeoNames](https://www.geonames.org), CC BY 4.0). `pais` (ISO 3166-1, padrão `BR`), `regiao` (estado, província ou departamento) e `fuso` (IANA) valem para elas; `uf` é nula fora do Brasil (CHECK exige UF no Brasil) e o código é 100.000.000 + o id do GeoNames, fora da faixa do IBGE. A viagem de carro, o GPS e a cidade de moradia só consultam `pais = 'BR'`.

### `rota_em_cache`

Rotas de carro do OSRM, uma por sentido: `id`, `codigo_origem` e `codigo_destino` (FK → `municipio`; únicos juntos), `metros`, `segundos`, `tracado` (LineString PostGIS simplificada), `perfil` (JSON `[km, segundos]` a cada 5 km) e `buscada_em` (vale 90 dias; vencida é usada se o OSRM falhar).

### `item_checklist`

Lista de tarefas do roteiro. `id`, `id_roteiro` (FK, cascata), `texto`, `feito`, `ordem`, `data_criacao`. Até 100 itens por roteiro.

### `documento_separado`

Documentos de viagem que a pessoa já separou. `id_roteiro` (FK, cascata) e `codigo` (chave junta), o código de um item de `backend/src/lib/documentosDeViagem.ts`, onde fica a lista de cada país com a fonte de cada regra.

### `cotacao`

Última cotação consultada no Frankfurter. `moeda` (PK, ISO 4217), `por_real` (quanto vale 1 real), `data` (dia da taxa) e `buscada_em` (vale 12 horas).

### `colaborador_roteiro` e `convite_roteiro`

Roteiro colaborativo. `colaborador_roteiro`: `id`, `id_roteiro` (FK, cascata), `id_usuario` (FK, cascata), `papel` (`PapelColaborador`), `data_criacao`; único por (`id_roteiro`, `id_usuario`). `convite_roteiro`: convite pendente — `id`, `id_roteiro` (FK, cascata), `email` (minúsculas), `papel`, `id_convidante` (FK, cascata), `data_criacao`; único por (`id_roteiro`, `email`). Ao aceitar, vira `colaborador_roteiro`; aceito ou recusado, o convite é apagado. Máximo de 10 participantes + convites por roteiro.

### `ponto_salvo`

Favoritos. `id`, `id_usuario` (FK, cascata), `id_ponto` (FK, cascata), `data_criacao`. Único por (`id_usuario`, `id_ponto`).

### `notificacao`

`id`, `id_usuario` (FK, cascata), `mensagem`, `link`, `lida`, `data_criacao`.

### `log_auditoria`

Trilha de auditoria (RF20): `id`, `id_usuario` (nulo para ações do sistema ou tentativas anônimas), `acao` (ex.: `login_ok`, `login_falhou`, `login_bloqueado`, `alerta_forca_bruta`, `alterar_papel`, `desativar_conta`, `exportar`, `importar`, `importar_osm`, `importar_overture`, `aplicar_curadoria`), `entidade`, `id_entidade`, `detalhes` (JSON; nunca guarda senhas nem e-mails digitados), `data_criacao`.

### `metrica_diaria`

Uso agregado (RF28): chave (`dia`, `tipo`), `total`. Os eventos são contados em memória e gravados em lote a cada poucos segundos (e no desligamento do servidor).

### `dica`

Um Reel escolhido pela administração. `id`, `titulo`, `anotacao`, `link_instagram`, `id_instagram` (id do Reel na conta do NomadPlan; único, nulo quando a dica veio de um link), `perfil_origem` (o @ de quem publicou), `id_ponto` e `id_roteiro` (FK, opcionais; ficam nulos se o ponto ou o roteiro for apagado), `imagem_url`, `imagem_credito`, `status` (`StatusPublicacao`: `RASCUNHO`, `PUBLICADO`, `ARQUIVADO`), `destaque`, `id_autor` (FK), `data_criacao`, `data_atualizacao`.

### `parceiro`, `passeio` e `interesse_passeio`

`parceiro`: quem organiza e cobra os passeios; não tem login. `id`, `nome` (o único campo público), `descricao`, `contato_nome`, `contato_email`, `contato_telefone`, `site`, `logo_url` (reservada, ainda sem tela), `ativo`, `observacoes`, `data_criacao`.
`passeio`: `id`, `id_parceiro` (FK), `titulo`, `resumo`, `descricao`, `destino`, `duracao_dias`, `duracao_texto`, `preco_desde_centavos` (nulo = sob consulta), `preco_observacao`, `etiquetas`, `incluso`, `nao_incluso`, `organizador_texto`, `imagem_url`, `imagem_credito`, `imagem_fonte`, `status` (`StatusPublicacao`), `destaque`, `ordem`, `data_criacao`, `data_atualizacao`.
`interesse_passeio`: pedido de informação, só com consentimento. `id`, `id_passeio` (FK, cascata), `nome`, `email`, `telefone`, `periodo_pretendido`, `quantidade_pessoas`, `mensagem`, `consentimento_em`, `consentimento_versao` (versão do texto aceito), `status` (`StatusInteresse`: `NOVO`, `ENVIADO_AO_PARCEIRO`, `CONCLUIDO`, `DESCARTADO`), `enviado_ao_parceiro_em`, `data_criacao`.

### `configuracao_site` e `conexao_instagram`

Uma linha cada (`id` = 1). `configuracao_site`: `instagram_url` e `instagram_usuario` do perfil mostrado no app, `data_atualizacao`. `conexao_instagram`: `token_cifrado` (AES, com a mesma chave do 2FA), `usuario`, `renovado_em`, `expira_em`.

## Relacionamentos

```
usuario 1──* ponto_turistico (id_responsavel)      ponto_turistico 1──* avaliacao
usuario 1──* roteiro                                ponto_turistico 1──* sugestao_edicao
usuario 1──* ponto_salvo *──1 ponto_turistico       ponto_turistico 1──* solicitacao_verificacao
usuario 1──* notificacao                            ponto_turistico 1──* versao_ponto
usuario 1──* log_auditoria                          roteiro 1──* item_roteiro *──1 ponto_turistico
usuario *──1 municipio (codigo_municipio_base)      roteiro 1──* versao_roteiro
municipio 1──* ponto_turistico (codigo_municipio)
municipio 1──* rota_em_cache (origem e destino)     roteiro 1──* trecho_estrada
parceiro 1──* passeio 1──* interesse_passeio        dica *──1 ponto_turistico, dica *──1 roteiro (opcionais)
```

## Dados pessoais (LGPD)

Dados pessoais ficam em `usuario` (nome, e-mail, cidade e município de casa, consumo do carro, preferências), em `log_auditoria.detalhes` (endereço IP de tentativas de login) e nas fotos de avaliações. `GET /auth/me/dados` exporta tudo isso; `DELETE /auth/me` anonimiza a conta (a linha é mantida, sem dados pessoais, para preservar o histórico), apaga roteiros, favoritos, notificações e fotos de avaliação, e remove os rascunhos e pontos rejeitados do usuário; os pontos já publicados continuam no inventário, sem responsável. Nome e e-mail são trocados por valores neutros (`Usuário removido`, `removido-<id>@anonimo.invalid`), o 2FA é desligado e a senha vira um hash inutilizável. O endereço IP das tentativas de login falhas é apagado do log.

`interesse_passeio` guarda nome, e-mail, telefone e mensagem de quem pediu informação sobre um passeio, com ou sem conta. Só a administração vê e repassa ao parceiro; a exclusão é pedida pelo canal da Política de Privacidade e feita em Admin → Interesses → "Excluir dados". Não entra na exportação nem na anonimização da conta, porque não é ligado a ela.
