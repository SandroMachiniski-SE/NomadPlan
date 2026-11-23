# Localizar o ponto pelo endereço e pelo mapa (design curto)

Data: 22/11/2026. Aprovado na conversa.

## Por quê

Quem cadastra um lugar (o dono de um negócio, um visitante) quase nunca sabe latitude e longitude.
Hoje o formulário de ponto só tem os dois campos numéricos, e o "Enviar para publicação" recusa o ponto
sem eles ("Para publicar, preencha: coordenadas"). O sistema deve achar o lugar pelo endereço e deixar a
pessoa ajustar a posição exata navegando no mapa, sem tirar a opção de digitar as coordenadas.

## Objetivos

- Achar a posição a partir do endereço e da cidade digitados.
- Um mapa no formulário: clicar ou arrastar o pino marca o lugar exato; digitar coordenadas move o pino.
- Quando o endereço exato não é achado, o mapa vai para a cidade e a pessoa marca o lugar.

## Fora do escopo

- Preencher o endereço a partir do ponto clicado no mapa (geocodificação reversa).
- Mudar a regra de publicação: a posição continua obrigatória para publicar (o roteiro e o mapa precisam dela).

## Anti-objetivos

- Pôr o ponto num lugar errado sem a pessoa ver (por isso não há geocodificação escondida no servidor ao salvar).
- Sobrescrever uma posição que a pessoa marcou ou digitou.

## Abordagens consideradas

1. **Backend consulta o Nominatim (escolhida).** O projeto já usa o Nominatim para cidades
   (`backend/src/lib/geocodificacao.ts`), com fila de 1 consulta por segundo, cache e identificação, como a
   política de uso pede. A consulta de endereço entra na mesma fila.
2. Navegador chama o Nominatim direto: exigiria abrir a CSP e cada visitante consultaria o serviço público
   sem fila nem cache, contra a política de uso.
3. Google Geocoding: tem custo e os termos não deixam guardar a coordenada no banco.

## Como funciona

- **Backend:** `GET /cidades/endereco?endereco=&cidade=` (exige login, limite de buscas de cidade).
  - Procura `endereço, cidade` no Nominatim (Brasil). Fica só com resultados na cidade informada.
  - Achou: `200 { latitude, longitude, descricao, precisao: "endereco" }`.
  - Não achou o endereço, mas a cidade existe na tabela de municípios do IBGE:
    `200 { ..., precisao: "cidade" }` (centro da cidade).
  - Nada: `404`. Nominatim fora do ar: cai para o centro da cidade do mesmo jeito; sem a cidade, `503`.
- **Formulário (`PontoFormulario.tsx`):**
  - Seção "Localização no mapa" com o botão "Localizar endereço no mapa", o mapa (Leaflet, carregado sob
    demanda) e os campos Latitude/Longitude, que continuam com os mesmos rótulos.
  - Ao sair do campo Endereço, se ainda não há posição, localiza sozinho. O botão localiza de novo quando
    a pessoa pede.
  - `precisao: "endereco"` preenche as coordenadas e mostra "Encontrado: …". `precisao: "cidade"` só leva
    o mapa até a cidade e pede para clicar no lugar exato. As coordenadas não são preenchidas.
  - Uma resposta que chega depois de a pessoa já ter marcado uma posição é ignorada.
- **Publicação:** a regra não muda. A mensagem passa a falar a língua da tela: "localização no mapa" e
  "horário de funcionamento" em vez de "coordenadas" e "horarioFuncionamento". O campo
  `camposFaltantes` da resposta continua com os mesmos códigos.

## Testes

- Unitário: escolha do resultado do Nominatim (na cidade certa, com coordenadas) e texto da descrição.
- Integração: a rota nova (login, validação, achou, caiu para a cidade, 404, 503) com o Nominatim falso.
  A mensagem de publicação também é coberta.
- Frontend (Vitest): sair do endereço preenche as coordenadas; não sobrescreve as digitadas; o caso da
  cidade mostra o aviso sem preencher.
- E2E: localizar pelo endereço (resposta da API simulada) e marcar clicando no mapa do formulário.

## Decisões deixadas para quem constrói

- Formato do texto "Encontrado: …" (rua, número, bairro, cidade/UF).
- Zoom do mapa: perto (17) com posição, médio (13) na cidade.
