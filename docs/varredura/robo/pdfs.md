# Robô: PDFs, exportações e importações

Rodada **completo** de 2026-12-18 22:57 (UTC), 2 min. Gerado por `tests/robo/pdfs.mjs`: não editar à mão.

Cada PDF que o sistema gera abre, sem página vazia, sem texto para fora da página e sem acento quebrado (texto lido pelo `pdftotext`). As telas de impressão viram PDF pelo Chromium.

Cada lista com Exportar: o robô clica no Exportar da tela, baixa o arquivo e confere que abre, que os acentos estão certos, que nenhum valor vazou (`undefined`, `NaN`) e que o número de linhas bate com o total da tela.

Cada importação: o modelo baixado passa na prévia, e um arquivo ruim é recusado com mensagem. Só a prévia: nada é gravado.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| PDFs | 12 | 12 | — |
| exportações | 12 | 10 | ROBO-01, ROBO-02 |
| importações | 14 | 14 | — |

## Achados

| Código | Severidade | Grupo | Etapa | O que aconteceu |
|---|---|---|---|---|
| ROBO-01 | Média | exportações | /clientes | /api/importacao/clientes/exportar: o arquivo tem 15 linha(s) e a tela mostra 13 |
| ROBO-02 | Média | exportações | /colaboradores | /api/importacao/colaboradores/exportar: o arquivo tem 9 linha(s) e a tela mostra 8 |

## Todas as verificações

### PDFs

- ok · Relatório da atividade (link público): abre, 23.389 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Documento do PMOC: abre, 21.571 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Relatório mensal do PMOC: abre, 3.799 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Documento do PMOC (link público): pulado: o seed não tem esse registro
- ok · Cumprimento de prazos: abre, 11.646 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Relação de contas: abre, 16.170 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Documento emitido (colaborador): pulado: o seed não tem esse registro
- ok · Ficha da admissão: pulado: o seed não tem esse registro
- ok · Contrato da admissão: pulado: o seed não tem esse registro
- ok · DANFE da nota de compra: abre, 5.806 bytes, sem página vazia, sem texto cortado, acentos certos
- ok · Relatório da OS (impressão): imprime sem página vazia nem texto cortado
- ok · Recibo da conta recebida (impressão): imprime sem página vazia nem texto cortado

### exportações

- ok · /ordens: CSV com 67 linha(s), igual ao total da tela
- ok · /atividades: CSV com 197 linha(s), igual ao total da tela
- ok · /orcamentos: CSV com 16 linha(s), igual ao total da tela
- falhou **ROBO-01** · /clientes: /api/importacao/clientes/exportar: o arquivo tem 15 linha(s) e a tela mostra 13
- ok · /equipamentos: Excel com 54 linha(s), igual ao total da tela
- falhou **ROBO-02** · /colaboradores: /api/importacao/colaboradores/exportar: o arquivo tem 9 linha(s) e a tela mostra 8
- ok · /financeiro/contas-receber: CSV com 15 linha(s), igual ao total da tela
- ok · /financeiro/contas-pagar: CSV com 15 linha(s), igual ao total da tela
- ok · /financeiro/extrato: CSV com 34 linha(s), igual ao total da tela
- ok · /financeiro/competencia: CSV com 30 linha(s), igual ao total da tela
- ok · /financeiro/fluxo-caixa: CSV com 34 linha(s)
- ok · /financeiro/fluxo-caixa/categorias: CSV com 11 linha(s)

### importações

- ok · clientes: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · unidades: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · contatos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · equipamentos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · fornecedores: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · servicos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · produtos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · estoque: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · colaboradores: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · veiculos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · contratos: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · pmocs: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · receitas: o modelo passa na prévia; o arquivo ruim volta com mensagem
- ok · despesas: o modelo passa na prévia; o arquivo ruim volta com mensagem

