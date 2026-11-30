# Evidências: cobertura de testes

Números da `main` no commit `6ca2b92` (28/11/2026), o último que foi para produção.

| Medição | Resultado | Meta |
| --- | --- | --- |
| SonarCloud, cobertura geral (linhas + condições) | **77,4%** (82,4% das linhas) | 75% |
| SonarCloud, portão de qualidade | **Aprovado**, nota A em segurança, confiabilidade e manutenibilidade, 0 problemas abertos | Aprovado |
| Backend, linhas (CI) | **93,78%** (ramos 86,30%, funções 88,43%) | 75%: abaixo disso o CI falha |
| Backend, testes (CI) | **725** unitários e de integração, 0 falhas | Todos passando |
| Frontend, linhas (CI) | **34,98%**, com 258 testes em 30 arquivos | 25%: abaixo disso o CI falha |
| Ponta a ponta (Playwright, navegador real) | **122** testes, 0 falhas | Todos passando |

Painel público do SonarCloud: https://sonarcloud.io/summary/overall?id=SandroMachiniski-SE_NomadPlan

## Prints

### SonarCloud: visão geral da `main`

![Portão de qualidade aprovado, cobertura de 77,4% e nota A](sonarcloud-visao-geral.png)

### SonarCloud: cobertura por pasta

![Backend com 92,2% e frontend com 32,0% de cobertura](sonarcloud-cobertura-por-pasta.png)

### Backend: relatório de cobertura gerado no CI

Tabela completa, arquivo por arquivo: [backend-cobertura-ci.txt](backend-cobertura-ci.txt).

![Relatório de cobertura do backend no CI](backend-cobertura-ci.png)

### Frontend: resumo de cobertura gerado no CI

Texto: [frontend-cobertura-ci.txt](frontend-cobertura-ci.txt).

![Resumo de cobertura do frontend no CI](frontend-cobertura-ci.png)

### Ponta a ponta

Resultado do job no CI: [e2e-ci.txt](e2e-ci.txt) (122 passaram).

## Como os testes estão organizados

| Camada | Ferramenta | Onde | O que cobre |
| --- | --- | --- | --- |
| Unitários do backend | `node:test` + `tsx` | `backend/src/**/*.test.ts` | Regras puras: motor de roteiros, horários, divisão da viagem de carro, segurança (JWT, TOTP), Nominatim |
| Integração do backend | `node:test` + PostgreSQL/PostGIS real | `backend/src/testes/integracao/*.itest.ts` | Cada rota da API de ponta a ponta no servidor: login, permissões, banco, transações |
| Frontend | Vitest + Testing Library (jsdom) | `frontend/src/**/*.test.tsx` | Telas e componentes: formulários, contexto de login, mapa de localização (com o Leaflet de verdade) |
| Ponta a ponta | Playwright (Edge/Chromium) | `e2e/testes/*.spec.ts` | Fluxos completos no navegador, com a API e o banco de verdade |

O lcov do backend e o do frontend saem do CI e vão para o SonarCloud. Os testes de ponta a ponta (`e2e/`) não entram na conta
da cobertura, porque são testes e não código do sistema (`sonar-project.properties`, `docs/analise-estatica.md`).

## Como reproduzir

```bash
cd backend && npm run test:cobertura    # precisa do PostgreSQL de teste; meta de 75% das linhas
cd frontend && npm run test:cobertura   # meta de 25% das linhas
cd e2e && npx playwright test           # sobe a API e o site em portas próprias
```
