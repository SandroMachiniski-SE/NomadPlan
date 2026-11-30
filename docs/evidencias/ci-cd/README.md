# Evidências: CI/CD

Todo push e todo pull request passam pelo **CI**. Quando o CI passa num push na `main`, o **Deploy** leva o mesmo commit para a
VPS sozinho, com backup antes e volta automática se a API não ficar saudável.

Execuções públicas: https://github.com/SandroMachiniski-SE/NomadPlan/actions

## O caminho de uma mudança

```
pull request ──► CI (4 jobs) ──► revisão + portão do SonarCloud ──► merge na main
                                                                      │
                     CI na main ──► Deploy (runner na própria VPS) ◄──┘
                                      1. backup do banco
                                      2. código no commit aprovado
                                      3. docker compose up --build
                                      4. espera o /health por até 120 s
                                      5. se falhar: volta sozinho ao commit anterior
                                      6. confere https://api.nomadplan.blackyears.com.br/health
```

## Workflows

| Workflow | Arquivo | Quando roda | O que faz |
| --- | --- | --- | --- |
| CI | [`ci.yml`](../../../.github/workflows/ci.yml) | Todo push e pull request | 4 jobs: **Backend** (tipos, build, auditoria, 725 testes com meta de 75%), **Frontend** (lint, testes com meta de 25%, build, auditoria), **Ponta a ponta** (Playwright com PostgreSQL/PostGIS) e **Análise estática** (SonarCloud com a cobertura dos dois lados) |
| Deploy | [`deploy.yml`](../../../.github/workflows/deploy.yml) | CI concluído com sucesso num push na `main`, ou à mão (inclusive para voltar de versão) | Roda no runner instalado na VPS e chama [`scripts/implantar.sh`](../../../scripts/implantar.sh) |
| Wiki | [`wiki.yml`](../../../.github/workflows/wiki.yml) | Push na `main` que muda `docs/` | Publica a documentação na Wiki do repositório |
| Dependabot | [`dependabot.yml`](../../../.github/dependabot.yml) | Semanal | Abre pull requests de atualização de dependências, que passam pelo mesmo CI |

O Deploy nunca dispara a partir de um pull request ou de um fork: o runner roda numa máquina de produção. Detalhes e
instalação: [docs/implantacao-automatica.md](../../implantacao-automatica.md).

## Prints

### CI da `main`: os 4 jobs verdes (merge do PR #69)

![CI com Backend, Frontend, Ponta a ponta e Análise estática aprovados](ci-main-4-jobs.png)

A anotação vermelha no fim da página vem do passo `npm audit` do backend. Ele só avisa (`continue-on-error`) e aponta
alertas em dependências da ferramenta de linha de comando do Prisma. Ela só roda em desenvolvimento e na implantação
(`migrate deploy`), nunca para atender requisições, e a correção exige o Prisma 7. É um risco aceito e registrado em
[docs/seguranca.md](../../seguranca.md).

### Deploy na VPS logo depois do CI

![Deploy concluído com sucesso no runner da VPS](deploy-na-vps.png)

### Histórico de execuções

![Lista de execuções do GitHub Actions: CI, Deploy e Wiki](execucoes-do-github-actions.png)

### Portão de qualidade do SonarCloud no pull request

![Quality Gate passed: 92,6% de cobertura e 0,0% de duplicação no código novo](pr-69-portao-de-qualidade-sonar.png)

## Números desta entrega (commit `6ca2b92`, 28/11/2026)

| Etapa | Duração | Resultado |
| --- | --- | --- |
| Backend | 3 min 36 s | 725 testes, cobertura de 93,78% das linhas |
| Frontend | 1 min 32 s | 258 testes, cobertura de 34,98% das linhas |
| Ponta a ponta | 7 min 29 s | 122 testes |
| SonarCloud | 1 min 14 s | Portão aprovado, 77,4% de cobertura geral |
| Deploy | 2 min 35 s | Implantado e `/health` respondendo |
