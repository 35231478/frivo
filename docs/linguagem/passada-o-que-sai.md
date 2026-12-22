# Passada de linguagem (9): o que sai do sistema

Data: 22/12/2026. Base: master. Leitura feita com os arquivos gerados de verdade na base de QA local, com os dados de demonstração da Polar Climatização: 60 planilhas e PDFs baixados do sistema (CSV, Excel, PDFs de relatório, orçamento, relatório da OS, recibo e PMOC) e abertos no LibreOffice em português. Nada foi enviado a ninguém.

Critério: o mesmo nome da tela, sem termo interno, data dd/mm/aaaa e valor 1.234,56.

## Planilhas do Excel: valor e percentual no formato brasileiro

Antes, o valor em reais ia para a célula sem formato: o Excel mostrava 6548,8, 27480 e 0. Agora a célula tem o formato de moeda sem símbolo (1.234,56) e o percentual sai com uma casa (12,5). O número continua número: a planilha soma, filtra e ordena como antes.

Vale para todas as planilhas que têm valor:
- os relatórios em tabela (recebimentos e pagamentos, categorias, centros de custo, compras, impostos por nota, margem, posição de contas, situação dos contratos e dos orçamentos, vendas por cliente e por vendedor, giro e curva ABC, movimentações de estoque);
- a Relação de contas, também a do agendador de relatórios e a do pacote do contador;
- as retenções, a planilha de NF-e de produto e a planilha da obra.

O CSV já saía como 1234,56, sem o ponto de milhar, para o Excel ler como número. Continua assim.

**Situação dos orçamentos (Excel)**

| Antes | Depois |
|---|---|
| ![antes](prints/planilha-situacao-orcamentos-antes-1440.png) | ![depois](prints/planilha-situacao-orcamentos-depois-1440.png) |
| ![antes, celular](prints/planilha-situacao-orcamentos-antes-390.png) | ![depois, celular](prints/planilha-situacao-orcamentos-depois-390.png) |

**Relação de contas (Excel)**

| Antes | Depois |
|---|---|
| ![antes](prints/planilha-relacao-contas-antes-1440.png) | ![depois](prints/planilha-relacao-contas-depois-1440.png) |
| ![antes, celular](prints/planilha-relacao-contas-antes-390.png) | ![depois, celular](prints/planilha-relacao-contas-depois-390.png) |

## Colunas das planilhas com o nome da tela

| Planilha | Antes | Depois |
|---|---|---|
| Ordens de serviço (CSV) | Tipo | Tipo de OS |
| Ordens de serviço (CSV) | Técnico | Responsável |
| Ordens de serviço (CSV) | Data abertura | Data de abertura |
| Ordens de serviço (CSV) | Conclusão | Data de conclusão |
| Contas a receber (CSV) | CNPJ (também para cliente com CPF) | CPF/CNPJ |
| Contas a pagar (CSV) | CNPJ/CPF | CPF/CNPJ |

A ordem das colunas não mudou.

## Valor em mensagens

| Onde | Antes | Depois |
|---|---|---|
| Regra de retenção (motivo na nota e na fatura) | nota até R$ 5000,00, sem retenção | nota até R$ 5.000,00, sem retenção |
| Nota de compra (aviso ao lançar) | As duplicatas somam 1666.20 e a nota 1749.30: … | As duplicatas somam R$ 1.666,20 e a nota R$ 1.749,30: … |
| Fatura parcial acima do saldo (erro) | A parte (600.02) passa do saldo a faturar (600.00). | A parte (R$ 600,02) passa do saldo a faturar (R$ 600,00). |

## O que foi lido e ficou como está

| Saída | Resultado |
|---|---|
| PDF do orçamento, do relatório da OS e do recibo | no tom; datas e valores no padrão brasileiro. O "Orçamento Nº 2411" sem o ORC- é de propósito (`numeroFormalOrcamento`) |
| PDF do PMOC e o relatório mensal | no tom; "Responsável Técnico" fica como está, como nome do papel no PMOC |
| Relatório de cumprimento de prazos | no tom |
| Planilhas de exportar cadastros (Implantação) | os nomes das colunas (`cnpj_cpf`, `nome_fantasia`) são a chave da importação de volta e não mudam |
| Atividades, orçamentos, extrato, competência, fluxo de caixa, despesas de campo (CSV) | nomes iguais aos da tela; datas dd/mm/aaaa |
| E-mails, WhatsApp, avisos ao cliente e portal | lidos de novo; o que desviava já está no #1376 |

## Fica para depois

- "Carga de gás refrigerante" no checklist sugerido de fábrica (`lib/checklist/padrao.ts`): trocar por "fluido refrigerante" pede um SQL novo para as empresas que já usam o checklist de fábrica, porque o teste compara o texto com os SQLs já aplicados.
- As instruções da planilha de importação (aba Instruções) ainda dizem "unidade" e "local de atendimento" no lugar de "Local". O arquivo está no #1383 (aberto); entra depois dele.
- E-mail de convite do portal ("o login é este e-mail") e o da ART ("não precisa de login"): o arquivo está no #1376; entra depois dele.
- PMOC: "CNPJ/CPF" fixo no documento, em vez de "CNPJ" ou "CPF" pelo documento do cliente (`rotuloDocumento`). Os arquivos estão no #1365 (aberto).
