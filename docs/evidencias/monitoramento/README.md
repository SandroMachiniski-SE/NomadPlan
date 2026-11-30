# Evidências: estratégia de monitoramento

O monitoramento do NomadPlan tem três camadas: **métricas técnicas** da API (Prometheus + Grafana, com alertas),
**métricas de uso** do produto (painel de administração) e **verificação de saúde** (`/health`), que o deploy automático
usa para decidir se a versão nova fica no ar. Documentação completa: [docs/monitoramento.md](../../monitoramento.md).

## Como funciona

```
API (Express) ──métricas na porta interna 9464──► Prometheus (coleta a cada 15 s, guarda 15 dias)
     │                                              │  regras de alerta (alertas.yml)
     │                                              ▼
     │                                           Grafana ─► painel "NomadPlan — API" (HTTPS)
     │
     ├── /health (público) ◄── deploy automático (espera até 120 s; senão, volta de versão)
     └── eventos de uso (buscas, roteiros gerados, cadastros) ──► painel de administração
```

- A API mede cada requisição: contador por método, rota e status, e histograma do tempo de resposta. Também mede memória,
  CPU e o atraso do laço de eventos do Node ([`backend/src/lib/prometheus.ts`](../../../backend/src/lib/prometheus.ts)).
- As métricas saem por uma **porta interna** (9464), que o proxy HTTPS não publica: `/metrics` não fica na internet.
- A rota é registrada como foi declarada (`/roteiros/:id`, nunca `/roteiros/42`), para o número de séries não crescer
  sem limite.
- Prometheus e Grafana rodam em contêineres na VPS, com 256 MB cada
  ([`docker-compose.monitoramento.yml`](../../../docker-compose.monitoramento.yml)).
- O painel e a fonte de dados do Grafana vêm configurados por arquivo, versionados no repositório
  ([`deploy/monitoramento/`](../../../deploy/monitoramento/)).

## Alertas

Regras em [`deploy/monitoramento/alertas.yml`](../../../deploy/monitoramento/alertas.yml):

| Alerta | Condição | Severidade |
| --- | --- | --- |
| ApiForaDoAr | A API não responde à coleta por 2 min | crítica |
| ErrosNoServidor | Mais de 1% de respostas 5xx por 5 min | alta |
| RespostaLenta | Tempo de resposta p95 acima de 2 s por 10 min | média |
| MemoriaAlta | Mais de 600 MB de memória (o limite do contêiner é 768 MB) por 10 min | média |
| LacoDeEventosAtrasado | Atraso p99 do laço de eventos acima de 0,5 s por 5 min | média |

## Ver ao vivo

O Grafana está aberto para leitura, sem login (modo anônimo, sem permissão de editar):

- Painel da API: https://grafana.nomadplan.blackyears.com.br/d/nomadplan-api
- Regras de alerta: https://grafana.nomadplan.blackyears.com.br/alerting/list
- Saúde da API: https://api.nomadplan.blackyears.com.br/health

## Prints (30/11/2026)

### Painel "NomadPlan — API" no Grafana (últimos 7 dias)

Mostra API no ar, requisições por segundo, requisições por classe de status, proporção de erros 5xx, tempo de resposta p95,
rotas mais lentas, memória, atraso do laço de eventos e CPU. O "No data" em **Erros 5xx** quer dizer que não houve nenhuma
resposta 5xx no período.

![Painel do Grafana com 7 dias de métricas da API em produção](grafana-painel-7-dias.png)

### O mesmo painel nas últimas 24 horas

![Painel do Grafana com as últimas 24 horas](grafana-painel-24-horas.png)

### Regras de alerta no Grafana

As 5 regras, carregadas do arquivo do Prometheus, em estado **Normal**: nenhum alerta disparado.

![As 5 regras de alerta em estado Normal no Grafana](grafana-regras-de-alerta.png)

### Métricas de uso do produto

Ficam no **painel de administração** do NomadPlan (buscas, roteiros gerados, cadastros e o gráfico diário, com exportação
em CSV). Para ver, entre com a conta de administrador indicada no [roteiro de teste](../roteiro-de-teste.md), parte 6.
Elas são guardadas no banco (`lib/metricasUso.ts`) e são diferentes das métricas técnicas do Prometheus.

### Verificação de saúde pública

https://api.nomadplan.blackyears.com.br/health

![Resposta do /health da API em produção](api-health.png)
