# Auditoria de padrão Field: Veículos e Colaboradores

Itens A7 e A8 de `../auditoria-padrao-field.md`. Os dois vão num PR só porque dividem o mesmo teste (cartões com
Inativar). Prints do Frivo (demonstração) em `../prints/auditoria/a7-*` e `a8-*`.

| Tela | Diferença | Gravidade | Proposital? | O que foi feito |
|---|---|---|---|---|
| Veículos | O Editar abria a página inteira (`/veiculos/<id>/editar`). No Field, o item abre por cima da lista | Média | Não | O veículo abre num painel por cima da lista (X e Esc voltam à lista como estava; salvar e Cancelar também). Link direto (sino, avisos) abre o mesmo painel com a lista por baixo, como em Colaboradores |
| Veículos | Na linha: Checklist, Editar e Inativar (ou Reativar). No cartão do celular, Inativar | Média | Em parte (o checklist é do Frivo) | A linha ficou com o Checklist e o Editar (coluna "Editar"). Inativar e Reativar ficam no topo do veículo aberto |
| Colaboradores | Na linha: Editar e Inativar (ou Reativar, Readmitir). No cartão, Inativar | Baixa | Não | A linha só tem o Editar. Inativar, Demitir e Readmitir já estavam no topo da ficha |

Quem só visualiza: em Veículos, o "Ver ficha" no lugar do lápis (como antes). Em Colaboradores, nada na linha, porque
a ficha é só de quem gerencia a equipe (como antes).

## O que cada clique faz

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Lápis do veículo | Abre o item por cima da lista | Abre o veículo por cima da lista | Sim |
| X ou Esc no veículo | Volta à lista como estava | Volta à lista como estava; com alteração sem salvar, pergunta antes | Sim |
| Salvar no veículo | Salva e fecha | Salva, avisa e volta à lista | Sim |
| Cancelar no veículo | Fecha | Fecha o painel (pergunta se há alteração) | Sim |
| Checklist na linha (só Frivo) | - | Abre o checklist do veículo | Sim |
| Inativar / Reativar veículo | Dentro do item | No topo do veículo aberto (saiu da linha e do cartão) | Sim |
| Lápis do colaborador | Abre a ficha por cima da lista | Igual | Sim |
| Inativar, Demitir, Readmitir | Dentro da ficha | No topo da ficha (saiu da linha e do cartão) | Sim |
