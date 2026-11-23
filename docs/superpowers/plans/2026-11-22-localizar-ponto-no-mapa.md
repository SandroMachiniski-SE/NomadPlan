# Localizar o ponto pelo endereço e pelo mapa: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O formulário de ponto acha a posição pelo endereço e deixa marcar o lugar exato clicando ou arrastando o pino num mapa, sem tirar os campos de coordenadas.

**Architecture:** Uma rota nova `GET /cidades/endereco` consulta o Nominatim pela mesma fila e cache que a busca de cidades já usa, e cai para o centro do município (tabela do IBGE) quando não acha o endereço. No frontend, um mapa Leaflet carregado sob demanda entra na seção "Localização no mapa" do `PontoFormulario`, ligado aos campos Latitude e Longitude.

**Tech Stack:** Express + Zod + Prisma (backend, testes com `node:test` e `tsx`), React 19 + react-leaflet 5 (frontend, Vitest + Testing Library), Playwright (E2E).

**Spec:** `docs/superpowers/specs/2026-11-22-localizar-ponto-no-mapa-design.md`

## Global Constraints

- Textos da tela e mensagens da API em português, no tom das mensagens que já existem.
- Nenhuma dependência nova: Leaflet e react-leaflet já estão no frontend.
- Toda consulta ao Nominatim passa por `naFila` em `backend/src/lib/geocodificacao.ts` (1,1 s entre consultas, User-Agent `AGENTE`, tempo limite de 8 s).
- Continuam iguais, porque os testes E2E dependem deles: os rótulos `Latitude` e `Longitude`, o texto "Posição marcada no mapa; confira antes de salvar." e o botão "Cadastrar ponto".
- O campo `camposFaltantes` da resposta de publicação continua com os códigos de hoje (`coordenadas`, `horarioFuncionamento`...).
- Commits locais na branch `feat/localizar-ponto-no-mapa`, como se o usuário tivesse feito: sem `Co-Authored-By` nem menção ao Claude. Nada de push sem pedido.

## Review Focus

1. A resposta da busca de endereço chega depois de a pessoa já ter clicado no mapa: a posição marcada fica. Teste na Tarefa 5.
2. A cidade digitada de outro jeito ("joinville", "Joinville - SC") ainda casa com o resultado do Nominatim. Teste na Tarefa 1.
3. O Nominatim devolve a mesma rua em outra cidade: o resultado é descartado e o mapa cai para a cidade certa. Teste na Tarefa 1.
4. Coordenadas digitadas inválidas ("200", "abc"): o mapa não quebra e fica sem pino. Teste na Tarefa 5.
5. O Nominatim fora do ar com a cidade conhecida: o mapa vai para a cidade (não é erro). Teste na Tarefa 2.

---

### Task 1: Busca de endereço no Nominatim (lib)

**Files:**
- Modify: `backend/src/lib/geocodificacao.ts`
- Test: `backend/src/lib/geocodificacao.test.ts`

**Interfaces:**
- Produces:
  - `export interface EnderecoEncontrado { latitude: number; longitude: number; descricao: string }`
  - `export function enderecoDoNominatim(resultados: ResultadoNominatim[], cidade: string): EnderecoEncontrado | null`: o primeiro resultado do Brasil (`address.country_code === "br"`) com coordenadas válidas cuja cidade (`address.city ?? town ?? village ?? municipality`, comparada com `normalizarCidade`) é a cidade pedida; `null` se nenhum servir.
  - `export async function localizarEndereco(endereco: string, cidade: string): Promise<EnderecoEncontrado | null>`: lança `ErroGeocodificacao` quando o Nominatim falha.
  - Refatoração interna: `consultarNominatim(parametros: Record<string, string>): Promise<ResultadoNominatim[]>` (fila, tempo limite e erros), usada por `buscarCidadesNoBrasil` e por `localizarEndereco`.

- [ ] **Step 1: Escrever os testes que falham** em `geocodificacao.test.ts`, num `describe("enderecoDoNominatim")`, com um ajudante `endereco(extra)` que monta um resultado com `lat: "-26.30451"`, `lon: "-48.84553"` e `address: { road: "Rua do Príncipe", house_number: "123", suburb: "Centro", city: "Joinville", "ISO3166-2-lvl4": "BR-SC", country_code: "br" }`:
  - "devolve a posição e a descrição curta": `enderecoDoNominatim([endereco()], "Joinville")` é `{ latitude: -26.30451, longitude: -48.84553, descricao: "Rua do Príncipe, 123, Centro, Joinville/SC" }`.
  - "aceita a cidade escrita de outro jeito": com `"joinville - sc"` não é `null`.
  - "descarta a mesma rua em outra cidade e fora do Brasil": `[endereco({ address: { ...city: "Blumenau" } }), endereco({ address: { ...country_code: "ar" } })]` com `"Joinville"` dá `null`.
  - "sem rua usa o nome do lugar e pula partes vazias": `endereco({ name: "Mercado Público", address: { city: "Joinville", "ISO3166-2-lvl4": "BR-SC", country_code: "br" } })` tem a descrição `"Mercado Público, Joinville/SC"`.
  - "ignora resultado sem coordenada": com `lat: "x"` dá `null`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd backend; npx tsx --test src/lib/geocodificacao.test.ts`
Expected: FAIL, `enderecoDoNominatim` não existe.

- [ ] **Step 3: Implementar `enderecoDoNominatim`, `consultarNominatim` e `localizarEndereco`** em `geocodificacao.ts`.
  - A descrição junta, com `", "`: rua (com o número, se houver) ou `name`, depois o bairro (`suburb ?? neighbourhood`), depois `cidade/UF`. A UF vem de `ISO3166-2-lvl4`; sem UF, só a cidade.
  - `localizarEndereco` consulta com `{ q: "<endereço>, <cidade>", countrycodes: "br", format: "jsonv2", addressdetails: "1", limit: "5", "accept-language": "pt-BR" }`.
  - O cache é separado do de cidades, com a mesma validade e o mesmo tamanho máximo. A chave é `endereço em minúsculas e sem espaços nas pontas + "|" + normalizarCidade(cidade)`.

- [ ] **Step 4: Rodar e ver passar** (os testes de `cidadesDoNominatim` também)

Run: `cd backend; npx tsx --test src/lib/geocodificacao.test.ts`
Expected: PASS, todos.

- [ ] **Step 5: Commit**

```bash
git add backend/src/lib/geocodificacao.ts backend/src/lib/geocodificacao.test.ts
git commit -m "feat: busca a posição de um endereço no Nominatim"
```

### Task 2: Rota `GET /cidades/endereco`

**Files:**
- Modify: `backend/src/routes/cidades.routes.ts`
- Test (criar): `backend/src/testes/integracao/enderecos.itest.ts`

**Interfaces:**
- Consumes: `localizarEndereco`, `ErroGeocodificacao` (Tarefa 1); `procurarMunicipio` de `lib/municipios`.
- Produces (o frontend usa na Tarefa 4):
  - `GET /cidades/endereco?endereco=<texto>&cidade=<texto>`, com `autenticar` e `limiteBuscaCidade`.
  - Validação: `endereco` com até 200 caracteres (pode faltar); `cidade` com 2 a 120. Inválido: `400 { erro: "Informe a cidade (e o endereço) para localizar." }`.
  - `200 { latitude, longitude, descricao, precisao: "endereco" | "cidade" }`.
  - Achou o endereço: `precisao: "endereco"`. Não achou, endereço vazio ou Nominatim com erro: o primeiro de `procurarMunicipio(cidade)` com `descricao: "<cidade>/<UF>"` e `precisao: "cidade"`.
  - Sem município: `404 { erro: "Não encontramos esse endereço nem a cidade." }`, ou `503 { erro: "Não foi possível consultar o endereço agora." }` se o Nominatim falhou.
  - O erro do Nominatim vai para o log com `console.error`.

- [ ] **Step 1: Escrever os testes que falham** em `enderecos.itest.ts`, no mesmo molde de `municipios.itest.ts`:
  - Ajudantes de `../suporte`: `iniciarServidor`, `limparBanco`, `criarUsuario`, `criarMunicipio`, `criarCliente`. Use o token do jeito que `pontos.itest.ts` faz.
  - `instalarMapasFalsos({ nominatim })` responde pelo texto `q`; desinstale no `afterEach`.
  - Município Joinville/SC (`-26.3045, -48.8487`).
  - "exige login": sem token, `401`.
  - "valida a cidade": `cidade=J`, `400`.
  - "acha o endereço": o falso devolve um resultado de rua em Joinville para `"Rua do Príncipe, 123, Joinville"`. Espera `200` e `precisao: "endereco"`, com `descricao: "Rua do Príncipe, 123, Centro, Joinville/SC"`.
  - "sem o endereço, leva ao centro da cidade": o falso devolve `[]`. Espera `200` e `{ latitude: -26.3045, longitude: -48.8487, descricao: "Joinville/SC", precisao: "cidade" }`.
  - "Nominatim fora do ar com cidade conhecida": o falso devolve `{ status: 500, corpo: {} }`. Espera `200` e `precisao: "cidade"`.
  - "nada achado": cidade `Cidade Inexistente` e o falso devolve `[]`. Espera `404`.
  - "Nominatim fora do ar e cidade desconhecida": `503`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd backend; npm run test:preparar; npx tsx --test src/testes/integracao/enderecos.itest.ts`
Expected: FAIL com 404 da rota inexistente. É preciso o Postgres de teste no ar, como nos outros `.itest.ts`.

- [ ] **Step 3: Implementar a rota** em `cidades.routes.ts`, com um comentário curto dizendo para que serve, como as rotas vizinhas.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd backend; npx tsx --test src/testes/integracao/enderecos.itest.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/routes/cidades.routes.ts backend/src/testes/integracao/enderecos.itest.ts
git commit -m "feat: rota que localiza o endereço do ponto, com o centro da cidade como alternativa"
```

### Task 3: Mensagem de publicação na língua da tela

**Files:**
- Modify: `backend/src/routes/pontos.routes.ts` (função `camposObrigatoriosFaltantes` e a mensagem de `/:id/publicar`)
- Test: `backend/src/testes/integracao/pontos.itest.ts` (teste "lista na mensagem os campos que faltam para publicar (AF07)")

**Interfaces:**
- Produces: a mensagem `"Para publicar, preencha: localização no mapa, horário de funcionamento."`, com o mapa de rótulos `nome → "nome"`, `categoria → "categoria"`, `cidade → "cidade"`, `coordenadas → "localização no mapa"`, `horarioFuncionamento → "horário de funcionamento"`. `camposFaltantes` não muda.

- [ ] **Step 1: Mudar a expectativa do teste** AF07 para a mensagem nova. `camposFaltantes` continua `["coordenadas", "horarioFuncionamento"]`.
- [ ] **Step 2: Rodar e ver falhar**

Run: `cd backend; npx tsx --test --test-name-pattern="AF07" src/testes/integracao/pontos.itest.ts`
Expected: FAIL na mensagem.

- [ ] **Step 3: Implementar os rótulos** (um `Record<string, string>` ao lado de `camposObrigatoriosFaltantes`).
- [ ] **Step 4: Rodar e ver passar.** Mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add backend/src/routes/pontos.routes.ts backend/src/testes/integracao/pontos.itest.ts
git commit -m "fix: mensagem de publicação diz 'localização no mapa' em vez de 'coordenadas'"
```

### Task 4: Mapa de localização e serviço do frontend

**Files:**
- Create: `frontend/src/components/iconesDoMapa.ts` (o `iconeMarcador` sai de `MapaPontos.tsx`, que passa a importá-lo)
- Create: `frontend/src/components/MapaDeLocalizacao.tsx`
- Create: `frontend/src/components/MapaDeLocalizacaoCarregavel.tsx` (no mesmo molde de `MapaCarregavel.tsx`)
- Modify: `frontend/src/components/MapaPontos.tsx` (só o import do ícone)
- Modify: `frontend/src/services/cidades.ts`
- Test: `frontend/src/services/cidades.test.tsx`

**Interfaces:**
- Consumes: `GET /cidades/endereco` (Tarefa 2).
- Produces:
  - `export interface LocalizacaoDoEndereco { latitude: number; longitude: number; descricao: string; precisao: "endereco" | "cidade" }`
  - `export async function localizarEndereco(endereco: string, cidade: string): Promise<LocalizacaoDoEndereco | null>` em `services/cidades.ts`. Devolve `null` no 404 e repassa os outros erros.
  - `export interface Posicao { latitude: number; longitude: number }`
  - `export interface MapaDeLocalizacaoProps { posicao: Posicao | null; foco: (Posicao & { zoom: number; pedido: number }) | null; aoMarcar: (latitude: number, longitude: number) => void; altura?: number }`
  - O componente padrão de `MapaDeLocalizacaoCarregavel.tsx` recebe `MapaDeLocalizacaoProps`.
  - Comportamento do mapa, todo dentro de um `<div className="mapa-localizacao">`:
    - **Onde começa:** em `posicao` com zoom 17; sem posição, em `foco`; sem os dois, no centro do Brasil (`-14.235, -51.925`) com zoom 4.
    - **Marcar:** um clique no mapa chama `aoMarcar` com o ponto (`latlng.wrap()`, arredondado a 6 casas). O pino em `posicao` é arrastável e chama `aoMarcar` no `dragend`.
    - **Quando a posição muda por fora** (digitada ou achada pelo endereço), o mapa vai até ela com zoom 17. Se a mudança veio do próprio mapa, ele não se mexe: compare com a última posição emitida.
    - **Quando `foco.pedido` muda**, o mapa vai até `foco` com `foco.zoom`.

- [ ] **Step 1: Escrever os testes que falham** em `cidades.test.tsx` (o arquivo já simula `./api`):
  - "localizarEndereco pede a rota com o endereço e a cidade": `chamadas.get` resolve `{ data: { latitude: 1, longitude: 2, descricao: "x", precisao: "endereco" } }`. Espera a chamada `("/cidades/endereco", { params: { endereco: "Rua A, 1", cidade: "Joinville" } })` e o retorno igual ao `data`.
  - "localizarEndereco devolve null quando nada é achado": rejeita com `{ response: { status: 404 } }` e resolve `null`.
- [ ] **Step 2: Rodar e ver falhar**

Run: `cd frontend; npx vitest run src/services/cidades.test.tsx`
Expected: FAIL, função inexistente.

- [ ] **Step 3: Implementar `localizarEndereco`, `iconesDoMapa.ts`, `MapaDeLocalizacao.tsx` e o carregável.** O mapa não tem teste no Vitest (o Leaflet não roda bem no jsdom), quem o cobre é o E2E da Tarefa 6.
- [ ] **Step 4: Rodar os testes, o typecheck e o lint**

Run: `cd frontend; npx vitest run src/services/cidades.test.tsx; npx tsc -b; npx eslint src/components src/services`
Expected: PASS, sem erros.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/iconesDoMapa.ts frontend/src/components/MapaDeLocalizacao.tsx frontend/src/components/MapaDeLocalizacaoCarregavel.tsx frontend/src/components/MapaPontos.tsx frontend/src/services/cidades.ts frontend/src/services/cidades.test.tsx
git commit -m "feat: mapa para marcar a posição de um lugar e busca do endereço no frontend"
```

### Task 5: Formulário de ponto com o mapa e a busca pelo endereço

**Files:**
- Modify: `frontend/src/pages/PontoFormulario.tsx` (seção "Localização no mapa")
- Test (criar): `frontend/src/pages/PontoFormulario.test.tsx`

**Interfaces:**
- Consumes: `localizarEndereco`, `LocalizacaoDoEndereco` (`services/cidades`); `MapaDeLocalizacaoCarregavel`, `MapaDeLocalizacaoProps` (Tarefa 4).
- Produces (o que o E2E da Tarefa 6 usa):
  - **Botão "Localizar endereço no mapa"** (`type="button"`): vira "Localizando..." e fica desligado enquanto espera.
  - **Mapa** dentro da seção, ligado aos campos Latitude e Longitude.
  - **Textos de aviso** em `role="status"`, exatamente estes:
    - `"Encontrado: <descricao>. Confira no mapa e arraste o pino se precisar."`
    - `"Não achamos o endereço exato; o mapa foi para <descricao>. Clique no lugar exato."`
    - `"Não encontramos esse endereço. Navegue no mapa e clique no lugar exato."`
    - `"Não foi possível consultar o endereço agora. Clique no mapa no lugar exato ou digite as coordenadas."`
    - Sem cidade, pelo botão: `"Preencha a cidade para localizar no mapa."`
  - **Dica fixa** da seção: `"Clique no mapa ou arraste o pino até o lugar exato. Se preferir, digite as coordenadas."`
  - **Ao sair do campo Endereço:** se os dois campos de coordenadas não formam uma posição válida e o endereço e a cidade estão preenchidos, localiza sozinho.
  - **Resposta que chega tarde:** um contador de pedidos descarta a resposta antiga. No modo automático, a resposta também é descartada se uma posição válida já tiver sido marcada.
  - **Leitura das coordenadas:** sai de `posicaoDaUrl` para uma função `lerPosicao(textoLatitude: string | undefined, textoLongitude: string | undefined): Posicao | null`, que a URL e os campos passam a usar. Importe `Posicao` com `import type`, para o Leaflet não entrar no pacote da página.
  - **O que cada resposta faz:**
    - `precisao: "endereco"` grava `String(latitude)` e `String(longitude)` nos campos.
    - `precisao: "cidade"` só muda `foco` para `{ latitude, longitude, zoom: 13, pedido: anterior + 1 }`.
    - Marcar no mapa grava as coordenadas e apaga o aviso.

- [ ] **Step 1: Escrever os testes que falham** em `PontoFormulario.test.tsx`:
  - Monte em `MemoryRouter` em `/pontos/novo` e simule `../services/api`.
  - Simule `../services/cidades`: `localizarEndereco` e `cidadePerto` com `vi.fn`.
  - Simule `../components/MapaDeLocalizacaoCarregavel` com um componente que mostra `posicao` como texto ("pino: -26.3, -48.84" ou "sem pino") e tem um botão "clicar no mapa" que chama `aoMarcar(-26.3, -48.84)`.
  - "sair do endereço sem posição preenche as coordenadas":
    - `localizarEndereco` resolve `{ latitude: -26.30451, longitude: -48.84553, descricao: "Rua do Príncipe, 123, Centro, Joinville/SC", precisao: "endereco" }`.
    - Preencha a Cidade `Joinville` e o Endereço `Rua do Príncipe, 123`, depois `fireEvent.blur` no endereço.
    - Espera a chamada `("Rua do Príncipe, 123", "Joinville")`, Latitude `-26.30451`, Longitude `-48.84553` e o texto "Encontrado: Rua do Príncipe, 123, Centro, Joinville/SC. Confira no mapa e arraste o pino se precisar.".
  - "não sobrescreve coordenadas digitadas": com Latitude `-26.1` e Longitude `-48.6` digitadas antes, o blur no endereço não chama `localizarEndereco`.
  - "endereço não achado leva o mapa à cidade sem preencher": resolve com `precisao: "cidade"` e `descricao: "Joinville/SC"`. Latitude fica vazia e aparece o texto "Não achamos o endereço exato; o mapa foi para Joinville/SC. Clique no lugar exato.".
  - "falha na consulta explica como marcar": rejeita, e aparece o texto "Não foi possível consultar o endereço agora…".
  - "clicar no mapa preenche as coordenadas": clique em "clicar no mapa" e a Latitude fica `-26.3`.
  - "resposta que chega depois de marcar no mapa é ignorada" (Review Focus 1):
    - `localizarEndereco` devolve uma promessa adiada.
    - Faça o blur, clique em "clicar no mapa" e depois resolva com `-26.9`.
    - A Latitude continua `-26.3`.
  - "coordenada inválida deixa o mapa sem pino" (Review Focus 4): Latitude `200` e Longitude `-48` mostram "sem pino".
  - "o botão sem cidade pede a cidade": clique em "Localizar endereço no mapa" e aparece "Preencha a cidade para localizar no mapa.".
- [ ] **Step 2: Rodar e ver falhar**

Run: `cd frontend; npx vitest run src/pages/PontoFormulario.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar** em `PontoFormulario.tsx`.
- [ ] **Step 4: Rodar a suíte do frontend, o typecheck e o lint**

Run: `cd frontend; npx vitest run; npx tsc -b; npx eslint .`
Expected: PASS, todos.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/PontoFormulario.tsx frontend/src/pages/PontoFormulario.test.tsx
git commit -m "feat: formulário de ponto localiza pelo endereço e marca o lugar no mapa"
```

### Task 6: E2E do formulário com o mapa

**Files:**
- Modify: `e2e/testes/13-lugar-novo-no-mapa.spec.ts`

**Interfaces:**
- Consumes: os textos e o botão da Tarefa 5; o mapa dentro de `.mapa-localizacao` (Tarefa 4).

- [ ] **Step 1: Escrever o teste** "no formulário, localiza pelo endereço e ajusta clicando no mapa":
  - `cadastrar(page)`.
  - `page.route("**/cidades/endereco?*", ...)` responde `200` com `{ latitude: -26.3045, longitude: -48.8487, descricao: "Rua do Príncipe, 123, Centro, Joinville/SC", precisao: "endereco" }`. No E2E o Nominatim aponta para uma porta morta, por isso a resposta é simulada.
  - Abra `/pontos/novo`, preencha a Cidade `Joinville` e o Endereço `Rua do Príncipe, 123` e aperte Tab.
  - Espera a Latitude `-26.3045` e o texto "Encontrado: Rua do Príncipe, 123, Centro, Joinville/SC".
  - Clique em `.mapa-localizacao .leaflet-container`, perto do canto (`x: 15%`, `y: 20%` da caixa). Espera a Latitude diferente de `-26.3045`.
  - Preencha Nome, Categoria e Horário, cadastre, envie para publicação e espere o botão "Enviar para publicação" sumir.
- [ ] **Step 2: Rodar o arquivo, e depois o 03, que preenche as coordenadas à mão**

Run: `cd e2e; npx playwright test testes/13-lugar-novo-no-mapa.spec.ts testes/03-cadastro-e-moderacao.spec.ts`
Expected: PASS, todos.

- [ ] **Step 3: Commit**

```bash
git add e2e/testes/13-lugar-novo-no-mapa.spec.ts
git commit -m "test: E2E do formulário de ponto com o mapa e a busca pelo endereço"
```

### Task 7: Fechamento

- [ ] **Step 1: Rodar tudo**

Run: `cd backend; npm run typecheck; npm test`. Depois `cd frontend; npx vitest run; npm run build`.
Expected: tudo verde e o build sem erro.

- [ ] **Step 2: Commit do design e do plano**

```bash
git add docs/superpowers/specs/2026-11-22-localizar-ponto-no-mapa-design.md docs/superpowers/plans/2026-11-22-localizar-ponto-no-mapa.md
git commit -m "docs: design e plano da localização do ponto pelo endereço e pelo mapa"
```
