# Evidências para a avaliação

Material de apoio para a banca: o roteiro de teste e as evidências de cobertura de testes, CI/CD e monitoramento. Os
números são da `main` no commit `6ca2b92` (28/11/2026), a versão que está em produção.

| Item | Onde | Resumo |
| --- | --- | --- |
| Roteiro de teste | [roteiro-de-teste.md](roteiro-de-teste.md) | Passo a passo de cerca de 20 minutos, com uma conta de cada papel |
| Cobertura de testes | [cobertura/](cobertura/) | SonarCloud com 77,4% e portão aprovado; backend com 93,78% das linhas (725 testes); frontend com 258 testes; 122 testes de ponta a ponta |
| CI/CD | [ci-cd/](ci-cd/) | 4 jobs no CI a cada push e pull request; deploy automático na VPS com backup, verificação de saúde e volta de versão |
| Monitoramento | [monitoramento/](monitoramento/) | Prometheus + Grafana com 9 painéis e 5 alertas, métricas de uso e `/health` |

Sistema no ar: https://nomadplan.blackyears.com.br
