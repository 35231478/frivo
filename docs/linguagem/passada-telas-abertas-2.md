# Linguagem: segunda passada com as telas abertas (22/12/2026)

Base de QA local (Polar Climatização, dados de demonstração), build de produção, 1440 e 390.
Foram abertas as 170 telas do menu e as 45 abas das fichas de OS, cliente, contrato, equipamento, orçamento e PMOC.
O que se procurou é o que o teste automático não pega: texto repetido na mesma tela, subtítulo que só repete o título, explicação que devia estar no ⓘ, nome diferente para a mesma coisa, rótulo tirado da URL e inglês.

Regra do Edione (22/12/2026) para escolher a palavra: financeiro, contratos, vendas, estoque e compras usam a do Conta Azul. OS, atividades, equipamentos, formulários, equipes e frota usam a do Field. Se os dois aparecem na mesma tela, vale a do módulo. No contrato, o rótulo é "Situação".

## Corrigido neste PR

| Tela | Antes | Depois |
| --- | --- | --- |
| Contratos › Relatório de manutenções (filtro) | Status | Situação |
| Leads do site (filtro, coluna e etiqueta) | Status | Situação |
| Contas a receber › planilha exportada | coluna "Status" | coluna "Situação" |
| Contrato › Histórico | Nenhuma mudança de status registrada. | Nenhuma mudança de situação registrada. |
| PMOC › Identificação | quatro notas embaixo dos campos, com "como antes" e "automaticamente" | as notas vão para o ⓘ, mais curtas |
| PMOC › Equipamentos AVAC | Sugestão: … (do cadastro real). / Mostrar outras unidades do cliente | Sugestão: …. / Mostrar outros locais do cliente |
| PMOC › Ocorrências | "Nenhuma ocorrência registrada. Entram no documento do plano." no topo e "Nenhuma ocorrência registrada neste plano." na lista | a explicação vai para o ⓘ do título; o vazio aparece uma vez só |
| OS › Movimentações | "Nenhuma movimentação registrada." e mais uma frase que explicava a aba | só "Nenhuma movimentação registrada." |
| Contas a pagar › Duplicadas | o vazio repetia a regra que já está no subtítulo | Nenhuma conta duplicada. |
| ART no PMOC e cliente da obra | Escolha o cliente primeiro / Escolha o cliente antes | Selecione um cliente primeiro (como nos outros campos) |
| Nova ordem de serviço (aba do navegador) | Frivo | Nova ordem de serviço |
| Relatório de manutenções (aba do navegador) | Relatório de contratos | Relatório de manutenções |
| Módulo desligado | Leads do site está desligado | Módulo Leads do site desligado |
| E-mails de pedido de compra (3 modelos de fábrica) | Prezado(a) Nome, | Olá, Nome. |

Prints em `docs/linguagem/prints/`: `pmoc-identificacao`, `pmoc-ocorrencias`, `os-movimentacoes`, `contrato-historico`, `contas-duplicadas` e `modulo-desligado`, cada um com `-antes-` e `-depois-` em 1440 e 390.

## Em telas de outras sessões (correção mandada para a dona)

| Arquivo | PR | O que pedir |
| --- | --- | --- |
| components/contratos/contratos-lista-client.tsx | #1285 | coluna, filtro e etiqueta "Status" → "Situação" |
| components/contratos/renovar-contrato.tsx | #1285 | "mude o status do contrato" → "mude a situação do contrato" |
| components/contratos/contrato-visualizacao.tsx | #1285 | seção "Histórico de status" → "Histórico de situação" |
| components/contratos/status-contrato.tsx | #1285 | "Erro ao alterar status.", "o status não mudou" e "Mudar status do contrato" → situação |
| components/forms/contrato-form.tsx | #1294 | campo "Status" → "Situação" |
| components/os/os-orcamento.tsx | #1294 | vazio de Produtos e Serviços diz duas vezes que não há item: tirar a frase "… aparecem aqui." |

## Visto e mantido

- Pendências: a aba "Pendências técnicas" ao lado de "Pendências" é navegação, não subtítulo.
- OS › Cobrança: "A NFS-e sai da fatura. Use “Faturar” para emitir a nota." já diz o problema e a ação.
- Avisos de privacidade da leitura por foto (etiqueta e CRLV): ficam inteiros, por serem legais. O "Lemos apenas os dados" do CRLV está em arquivo do #1260; vai na próxima passada, como "Só os dados do veículo são lidos".
- Desempenho › Configuração: "Todos os colaboradores ativos já têm grupo" aparece uma vez por grupo, no seletor de cada um.
- Equipamentos: "Recepção · Recepção" vem do dado de demonstração (setor e localização iguais), não do texto da tela.
- Histórico da OS: "CRIADA" vem só do script de demonstração; o sistema grava "OS criada".
