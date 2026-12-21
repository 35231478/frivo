# Robô: desempenho

Rodada **completo** de 2026-12-18 23:35 (UTC), 2 min. Gerado por `tests/robo/desempenho.mjs`: não editar à mão.

Cada tela de cada perfil (as de detalhe com um registro de cada tipo do seed) é aberta em 1440 e cronometrada até estar pronta; mais de 3 s é achado, com o tempo do servidor separado do tempo do navegador. Cada GET da API é chamado como administrador: mais de 1 s é consulta lenta (3 s para exportação, PDF e relatório).

A medida que estoura é refeita uma vez e vale a menor. Os tempos são do servidor do robô (next start na máquina do CI, base de QA): servem para comparar telas entre si e rodadas entre si, não como tempo de produção. Todas as medidas ficam no artefato, em `desempenho/medidas.json`.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| telas: Administrador | 1 | 1 | — |
| telas: Financeiro | 1 | 1 | — |
| telas: Técnico (app) | 1 | 1 | — |
| telas: Portal: contato administrador | 1 | 1 | — |
| telas: Portal: contato de um local | 1 | 1 | — |
| consultas da API | 1 | 1 | — |
| as 10 telas mais lentas | 1 | 1 | — |

## Achados

Nenhum.

## Todas as verificações

### telas: Administrador

- ok · telas dentro de 3 s: 163 de 163 telas (2 redirecionam: não são deste perfil)

### telas: Financeiro

- ok · telas dentro de 3 s: 41 de 41 telas

### telas: Técnico (app)

- ok · telas dentro de 3 s: 1 de 1 telas

### telas: Portal: contato administrador

- ok · telas dentro de 3 s: 13 de 13 telas

### telas: Portal: contato de um local

- ok · telas dentro de 3 s: 13 de 13 telas

### consultas da API

- ok · consultas dentro do limite: 287 de 287 GETs

### as 10 telas mais lentas

- ok · ranking: /financeiro/faturar 1,1 s · /orcamentos/[id]/editar 0,9 s · /veiculos/checklist 0,9 s · /financeiro/medicoes 0,9 s · /ordens/[id]/relatorio 0,8 s · /orcamentos/novo 0,7 s · /financeiro/contas-pagar/[id] 0,7 s · /financeiro/contas-pagar/[id]/editar 0,7 s · /financeiro/historico 0,7 s · /financeiro/contas-bancarias 0,7 s

