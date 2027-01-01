# Roteiro da virada: Conta Azul e Field Control para o Frivo

Quem vai fazer a virada pela primeira vez começa pelo "Passo a passo simples". O resto é o roteiro da Termofrio, hora a hora.

O preparo das três semanas antes, com quem faz, quem confere e como voltar atrás, está em [virada-termofrio-tres-semanas.md](virada-termofrio-tres-semanas.md).

Termofrio, fevereiro de 2027. **Último dia nos sistemas antigos: domingo, 31/01. Primeiro dia no Frivo: segunda, 01/02.**

## Passo a passo simples: empresa nova, do zero

Para quem nunca importou uma planilha. Serve para a Termofrio e para qualquer empresa que saia do Conta Azul e do Field. Cada passo diz onde clicar, o que olhar e quando parar.

**Quanto tempo leva:** uma manhã. No 4º ensaio (24/12/2026), as 12 planilhas de uma empresa fictícia pequena, com 62 clientes, 32 fornecedores, 60 produtos, 18 contratos, 140 equipamentos e 96 contas em aberto, gastaram cerca de 5 segundos de sistema. O resto é tempo de pessoa: baixar, conferir e corrigir.

**Três regras**

1. **A prévia não grava nada.** Pode ser aberta quantas vezes for preciso.
2. **Amarelo é aviso, vermelho é erro.** Com aviso, a linha entra. Com erro, não entra: corrige-se a planilha e envia-se de novo.
3. **Só passa ao próximo passo quando o total bate** com o sistema antigo.

### 1. Baixar as planilhas (45 min)

| Do Conta Azul | Do Field |
|---|---|
| clientes e fornecedores (um arquivo só) | locais de atendimento |
| produtos, com custo e estoque | equipamentos |
| serviços | colaboradores |
| contas a receber e contas a pagar | contratos |
| categorias, centros de custo e contas bancárias | |

Guardar tudo numa pasta e **não mexer nos arquivos originais**: trabalhar numa cópia.

### 2. Preparar quatro coisas na cópia (40 min)

| Planilha | O que preencher | Se não preencher |
|---|---|---|
| Contas bancárias | O saldo do extrato no fim do último dia no sistema antigo, com a data do **primeiro dia no Frivo** | O saldo do Frivo não bate com o banco |
| Contas a receber | A coluna **Contrato**, em cada mensalidade de contrato | O cliente é cobrado duas vezes |
| Contratos | As colunas **dia_geracao** (dia em que a cobrança sai), **dia_vencimento**, **servico** e **forma_pagamento** | É preciso abrir contrato por contrato: 2 min cada um |
| Colaboradores | A coluna **tipos_os**: `Todos`, ou os nomes separados por ponto e vírgula | O colaborador não pode ser escalado em nenhuma OS |

Nas categorias, vale preencher também a coluna **grupo**. Sem ela, a receita ou a despesa aparece na DRE em "Outras não operacionais":

| Categoria comum | Grupo no Frivo |
|---|---|
| Contratos de manutenção, Serviços prestados, Venda de peças | Receitas de Vendas e de Serviços |
| Impostos (DAS) | Impostos sobre Vendas e sobre Serviços |
| Fornecedores de peças | Despesas com Vendas e Serviços |
| Salários | Despesas com Salários e Encargos |
| Energia elétrica, Aluguel | Despesas com Imóvel |
| Combustível | Despesas com Veículos |
| Internet e telefone, Honorários contábeis | Despesas Administrativas |
| Financiamento de veículos | Empréstimos e Financiamentos |

### 3. Importar, nesta ordem (1 h)

Em **Configurações › Importar dados**. Em cada planilha: escolher o arquivo, ler a prévia, corrigir o que estiver em vermelho e gravar.

1. Contas bancárias, categorias e centros de custo.
2. Clientes e depois Fornecedores. É **o mesmo arquivo** nas duas vezes: o Frivo separa. Quem é os dois entra nos dois.
3. Locais.
4. Serviços e depois Produtos. O estoque usa o mesmo arquivo de produtos.
5. Colaboradores.
6. Equipamentos.
7. Contratos. Entram **suspensos**: nada é cobrado ainda.
8. Contas a receber e depois Contas a pagar.

### 4. O que a planilha real traz de errado

| Na planilha | O que o Frivo faz | O que fazer |
|---|---|---|
| Letras trocadas (`JoÃ£o`) | Conserta e avisa | conferir o nome |
| Linha em branco; cadastro, produto ou saldo repetido igual | Ignora | nada |
| Duas contas iguais (a mesma tarifa duas vezes no dia) | As duas entram, com aviso que diz qual linha é igual a qual. No reenvio, entra só a que faltar | conferir em "Com aviso"; se é repetição, apagar uma. Não separar o mesmo dia em dois arquivos: no segundo, a igual fica de fora |
| Parcela paga em parte | Entra pelo que falta, com aviso | nada |
| Parcela paga sem a data do pagamento | Erro | preencher a data |
| Valor `1.234,56`, `1,234.56` ou `R$ 1.234,56` | Entende | conferir o total |
| Data escrita como texto, inclusive `05/02/27` | Entende | nada |
| Mesmo CNPJ em duas linhas **diferentes** | Erro: é um cliente só | passar a segunda para a planilha de locais, como filial |
| Cliente sem CPF ou CNPJ | Entra pelo nome | pedir o documento antes da primeira nota ou do primeiro boleto |
| Equipamento sem marca | Entra, com aviso | completar na visita |
| Instalação só com mês e ano (`03/2020`) | Entra no dia 1, com aviso | conferir, se a garantia depender do dia |
| Término do contrato "Indeterminado"; vencimento "dia 20" | Entende | nada |
| Serviço com unidade "mês", "serviço" ou "visita" | Entra como Unidade (un), com aviso | nada |
| Rodapé "Total de clientes: 44" | Fica de fora | nada |
| Código de barras inválido | O produto entra sem o código | nada |
| Cliente inativo no sistema antigo | Entra **inativo**; a conferência diz quantos. A conta em aberto dele entra normal | nada |
| Conta sem coluna de competência | A data da coluna Emissão vale como competência | trocar para o vencimento na conferência, se for o caso |
| Mensalidade com número de contrato, sem coluna de competência | O mês segue o vencimento, e a conferência mostra o contrato e o mês | nada |
| Parcela 3 de 12 | Entra com esse número | nada |
| Conta que se repete todo mês | Entra só o que já está lançado | recriar a repetição no Frivo |

### 5. Conferir os totais (30 min)

Comparar cada linha com o sistema antigo. Uma diferença de centavos também conta.

| O quê | 4º ensaio: planilha | 4º ensaio: Frivo |
|---|---|---|
| Clientes · fornecedores | 62 · 32 | 62 · 32 |
| Estoque | 570 unidades | 570 unidades |
| Contratos ativos | 17 · R$ 25.414,20 | 17 · R$ 25.414,20 |
| A receber em aberto | 48 · R$ 72.056,19 | 48 · R$ 72.056,19 |
| A pagar em aberto | 48 · R$ 109.044,34 | 48 · R$ 109.044,34 |
| Saldo das contas | R$ 41.440,25 | R$ 41.440,25 |

Toda empresa nova já nasce com uma conta chamada **Caixa**, com saldo zero. Se não for usada, inativar.

**Contas a receber e a pagar:**

- Até **2 mil linhas** em cada planilha. A gravação para em 4 minutos e meio, e então nada entra.
- Enviar a mesma planilha de novo não lança em dobro. As contas que já entraram ficam de fora.
- O relatório tirado outro dia também serve. A conta paga nesse meio-tempo fica de fora com o aviso "Baixada na planilha e em aberto no Frivo": registrar a baixa no Frivo.
- A conta antiga já paga não manda e-mail ao cliente e não muda o saldo da conta que tem saldo inicial e data. Sem eles, a conferência avisa.
- Ligar a **régua de cobrança** só depois de conferir. Ela cobra as contas em aberto que vencem nesses dias, e a conta que já teve lembrete não sai no desfazer.

**Não bateu?** Parar aqui. Em **Implantação › Importações**, desfazer aquela planilha, corrigir e importar de novo.

### 6. Antes de ligar a cobrança (30 min)

1. **Dados fiscais:** certificado, próximo número de RPS, emissor em Produção e aviso automático ligado.
2. **Serviços:** conferir o **código LC 116** e a alíquota de ISS. A planilha do Conta Azul traz só o código municipal, e sem o LC 116 a nota não sai.
3. **Contratos:** abrir dois ou três e conferir valor, dia da geração, vencimento e forma de pagamento.

### 7. Ativar os contratos

Ativar e conferir a próxima cobrança no painel de contratos. A primeira sai na manhã seguinte, às 08:23.

### 8. O primeiro mês

| Quando | O quê |
|---|---|
| toda manhã | Ver no painel de contratos se alguma cobrança ficou pendente |
| toda semana | Importar o extrato (OFX) e conciliar. "Selecionar lançamentos › Encontramos" concilia de uma vez os que o Frivo achou |
| conta antiga paga com atraso | **Pesquisar lançamento**, e não "Novo lançamento": a conta já existe, vencida há mais dias. Lançar de novo dobra a receita |
| fim do mês | Custo de pessoal: fechar o mês e lançar no financeiro |
| início do mês seguinte | Fechamento: resolver os avisos, conferir a DRE e enviar ao contador |

**4º ensaio, fevereiro inteiro na base local**, com notas, boletos e banco simulados:

| O quê | Resultado | Bateu com |
|---|---|---|
| Cobranças de contratos | 15 · R$ 21.013,70, em 4,5 s | a planilha de contratos |
| Uma venda, um orçamento e uma OS | R$ 3.040,00 | as três notas |
| Boletos pagos | 14 · R$ 18.683,70, baixados sozinhos | o banco |
| Extrato conciliado | 66 linhas, nenhuma pendente. 38 de uma vez, 26 com conta escolhida à mão, 2 lançamentos novos (tarifa e rendimento) | o arquivo OFX |
| Saldo em 27/02 | R$ 55.287,74 | o banco, sem diferença |
| Folha | custo R$ 36.326,16; contas a pagar R$ 25.272,00 | INSS e provisões ficam só no custo |
| Receita de fevereiro na DRE | R$ 24.053,70 de contratos, venda, orçamento e OS | as 18 notas |
| Fechamento do mês, em 05/03 | fechado. Restaram dois avisos: despesas sem comprovante e uma despesa sem categoria | a tela de Fechamento |

## Já feito em novembro

Na produção da Termofrio já estão:

- 187 clientes e 259 fornecedores. Desses fornecedores, 103 têm o mesmo CNPJ de um cliente: no Conta Azul, são os cadastros marcados como "Cliente e fornecedor".
- Os produtos e os serviços.
- 39 contratos, todos **suspensos**, sem cobrar nada.

No dia não se cadastra nada disso de novo. A mesma planilha de fevereiro só traz o que mudou desde novembro.

**O ensaio.** Feito em 22/12/2026 na base local, com uma empresa fictícia do mesmo tamanho, partindo desse estado de novembro. Antes de começar, três clientes e um contrato foram alterados à mão no Frivo, para simular correções feitas depois de novembro. Os tempos de sistema abaixo foram medidos; os tempos de pessoa são estimativas.

## Quem faz

| Papel | Quem | Responde por |
|---|---|---|
| **F** Financeiro | quem cuida do Conta Azul | exportar e conferir o financeiro, saldos, coluna Contrato |
| **O** Operação | quem cuida do Field | exportar equipamentos, contratos, colaboradores e estoque |
| **S** Suporte Frivo | quem conduz a implantação | importar, ler as prévias, corrigir as planilhas de erros, numeração, PlugNotas |
| **D** Diretoria | quem decide | dar o OK da conferência e da ativação dos contratos |

## Antes do dia

| Quando | O quê | Quem | Tempo |
|---|---|---|---|
| semana de 25/01 | **Prévia de mesa.** Importar no Frivo, só até a prévia, as pessoas, os produtos e os contratos exportados nesse dia. A prévia não grava nada e mostra o que vai mudar. Resolver pela tela o que ela apontar (tabela "O que a prévia aponta"). | S, F | 1 h |
| até 29/01, antes de encerrar | **Lista do dia da geração.** No Conta Azul, abrir cada venda recorrente e anotar numa planilha: cliente, contrato, **dia da geração** e dia do vencimento. A planilha de contratos não traz o dia da geração; é esta lista que o passo das 10:15 usa. | F | 40 min (39 × 1 min) |
| até 29/01 | No Conta Azul, encerrar as **vendas recorrentes a partir de fevereiro**. Até janeiro quem cobra é o Conta Azul; de fevereiro em diante, o Frivo. | F | 30 min |
| até 29/01 | Anotar o **último RPS/NFS-e** emitido pelo Conta Azul (número e série). | F | 5 min |
| até 29/01 | Anotar o **último número de OS** do Field, se a Termofrio quiser continuar a sequência. | O | 5 min |
| 31/01, fim do dia | Contar o estoque (planilha de produtos com a coluna Estoque). | O | conforme o estoque |
| até 29/01 | **Categoria padrão "Despesa de campo"** (Financeiro › Plano de categorias › Configurar categorias padrão): escolher uma categoria que esteja num grupo da DRE. Sem ela, o reembolso dos técnicos cai em "Outras despesas · Sem grupo". | F | 5 min |

## O dia: segunda, 01/02

| Hora | Passo | Quem | Tempo |
|---|---|---|---|
| 07:00 | **Cópia do Frivo.** Na importação de clientes, fornecedores, produtos e serviços do Frivo, "Baixar … já cadastrados" (a lista de clientes também tem "Exportar para o Excel"). É o estado de novembro, para voltar atrás (ver "Como voltar atrás"). | S | 5 min |
| 07:05 | **Exportar** do Conta Azul: pessoas, produtos, serviços, categorias, centros de custo, contas a receber e a pagar (todas, inclusive as recebidas e as pagas). Do Field: colaboradores, equipamentos e contratos. | F, O | 45 min |
| 07:50 | **Saldos:** anotar o saldo do extrato de cada conta no **fim de 31/01**. Na planilha de contas, esse valor com a data **01/02/2027**. | F | 15 min |
| 08:05 | **Coluna Contrato:** na planilha de contas a receber, preencher o número do contrato (ex.: CT-101) em cada mensalidade de contrato, pelo menos nas de **janeiro** e nas que estão em aberto. É ela que impede o Frivo de cobrar o mês de novo. | F | 30 min |
| 08:35 | **Importar, nesta ordem** (Configurações › Implantação). Em cada uma: prévia, ler os avisos, gravar. Linha com erro: baixar a planilha de erros, corrigir e mandar de novo. | S | 20 min de pessoa; 1,5 min de sistema |
| | 1. Contas com saldo, categorias, centros de custo | | 1 s |
| | 2. Pessoas, em Clientes e depois em Fornecedores. Só o que mudou desde novembro é gravado: o que está igual fica de fora. | | 1 s |
| | 3. Serviços, produtos e estoque (a mesma planilha de produtos) | | 1 s |
| | 4. Colaboradores, equipamentos | | 1 s |
| | 5. Contratos: só os novos entram. O que já existe fica de fora se está igual; o que mudou aparece como erro, para ajustar na tela. | | 1 s |
| | 6. Contas a receber, depois contas a pagar. Planilha grande grava em partes: mande o mesmo arquivo de novo até acabar. | | 88 s |
| 08:55 | **Conferência** (tabela abaixo). Qualquer diferença: achar a linha antes de seguir. | F, S | 45 min |
| 09:40 | **OK da conferência.** | D | |
| 09:40 | **Numeração** (Configurações › Numeração): OS a partir do último número do Field + 1, se for o caso. Os contratos continuam a numeração sozinhos. **PlugNotas:** próximo RPS = último do Conta Azul + 1. | S, F | 15 min |
| 09:55 | **Aviso automático do emissor** (Configurações › Dados fiscais): ligar. Sem ele a NFS-e fica em "Processando" e o boleto do contrato não sai. Conferir também que o emissor está em **Produção**: a nota de homologação não vale. | S | 5 min |
| 10:00 | **Contratos que mudaram:** ajustar o valor na tela e encerrar o que terminou (lista na prévia de contratos). | S | 15 min |
| 10:15 | **Ativar os contratos**, um a um, pela tela do contrato: conferir valor, NFS-e e boleto; preencher **Dia da geração das cobranças** = o dia daquele contrato na lista do Conta Azul (cada um com o seu, não 1 para todos) e **Vencimento: dia fixo** = o dia de vencimento do Field; ativar. Não ativar o que foi encerrado. | S, D | 1 h 20 (39 × 2 min) |
| 11:35 | Ver o resultado da rotina no painel de contratos: os meses ligados aparecem como "Já cobrado na conta CR-…". | S | 10 min |

Fim previsto: **11:45**.

**Por que o dia da geração.** O contrato importado só traz o dia do vencimento. Ativado assim, o Frivo gera a cobrança no próprio dia do vencimento e o boleto vence no mesmo dia: no 1º ensaio do mês, os 37 boletos de fevereiro saíram vencendo em 02/02. Cada contrato fica com o dia da geração que tem hoje no Conta Azul: o cliente continua recebendo a cobrança no mesmo dia de sempre. Contrato sem venda recorrente no Conta Azul (novo, ou que estava parado): a Termofrio decide o dia na hora. No ensaio, foi dia 1 para todos.

## O que a prévia aponta

Contagens do ensaio. No dia, a prévia mostra as da Termofrio.

| Na planilha de fevereiro | O que a prévia faz | Ensaio | O que fazer |
|---|---|---|---|
| Cadastro igual ao do Frivo | Fica de fora: "Já está igual no Frivo". Não grava, não muda a data do cadastro. | 164 clientes, 241 fornecedores, 183 produtos, 8 serviços | nada |
| Cadastro que mudou no Conta Azul | Atualiza e diz o quê: "Muda: e-mail (a → b)". | 18 clientes e 18 fornecedores (e-mail), 13 produtos (3 nomes, 10 preços), 2 serviços (preço) | conferir e gravar |
| Cadastro alterado no Frivo depois de novembro | Atualiza, com o aviso "Alterado no Frivo em …: a planilha desfaz essa correção". | 3 clientes | se a correção do Frivo é a certa, deixar essas células vazias na planilha (célula vazia não muda nada) |
| Cliente novo | Cria. | 2 | gravar |
| Cliente com o CPF/CNPJ corrigido no Conta Azul | Criaria **outro** cliente. A prévia avisa: "Já existe o cliente … com outro CNPJ/CPF". | 1 | antes de importar, corrigir o documento na tela do cliente: aí a linha só atualiza |
| Cliente sem CPF/CNPJ | Entra pelo nome (decisão de 22/12, #1384). Nas planilhas ligadas a ele, o nome vai na coluna cnpj_cpf. | 1 cliente, 3 equipamentos, 2 contas a receber | pedir o documento antes da primeira nota ou do primeiro boleto |
| Duas linhas com o mesmo CNPJ (filial) | A 2ª linha é erro: "no Frivo é um cliente só". | 1 | importar a filial como unidade do cliente (planilha de unidades) |
| Fornecedor que também é cliente | Cada um no seu cadastro, sem duplicar. | 103 continuam 103 | nada |
| Contrato igual | Fica de fora. | 33 | nada |
| Contrato que mudou de valor (reajuste) | Erro com o valor do Frivo e o da planilha. A planilha não altera contrato. | 5 (um deles por R$ 0,01: já reajustado no Frivo com outro arredondamento) | ajustar o valor na tela antes de ativar |
| Contrato encerrado no Field | Erro: "Suspenso no Frivo, Encerrado na planilha". | 1 | encerrar na tela; não ativar |
| Contrato novo | Entra suspenso, com o próximo número. | 1 | ativar com os outros |
| Cliente que sumiu do Conta Azul | Fica no Frivo como está. | 1 | inativar na tela, se for o caso |

## Conferência: o que comparar

| No sistema antigo | No Frivo | Ensaio |
|---|---|---|
| Nº de clientes e de fornecedores | Clientes, Fornecedores | 190 e 260 |
| Nº de contratos e soma dos valores | Contratos | 40: 39 a ativar, R$ 53.928,61 depois dos ajustes na tela (36 mensais, R$ 49.735,61; 3 trimestrais, R$ 4.193,00), e 1 encerrado |
| A receber em aberto: quantidade e R$; vencido em R$ | Implantação › Financeiro | 127 · R$ 210.788,31; R$ 98.390,70 |
| A pagar em aberto: quantidade e R$ | Implantação › Financeiro | 129 · R$ 263.930,20 |
| Saldo de cada banco no fim de 31/01 (extrato) | Implantação › Financeiro, "Saldo das contas hoje" | R$ 61.757,87 |
| Linhas com a coluna Contrato preenchida | Implantação › Financeiro, "Mensalidades ligadas a contrato" | 519 |

No ensaio, 19 dos 23 totais bateram de primeira. As 4 diferenças vieram das linhas que a prévia já tinha apontado:

- **Soma dos contratos:** R$ 327,36 a menos, que são os 5 reajustes que se fazem na tela.
- **Cliente sem documento:** 3 equipamentos e 2 contas a receber a menos (R$ 4.418,00 recebidos). O ensaio foi antes do #1384: agora o cliente entra pelo nome.

Os recebimentos e pagamentos de antes de 01/02 entram com a data deles e **não mexem no saldo**, que vale de 01/02 em diante.

## O primeiro mês: 01/02 a 05/03

Ensaiado na base local, com o relógio adiantado, na mesma empresa fictícia. NFS-e em homologação, boletos no banco simulado, extrato do banco montado à parte (fora do Frivo) para conferir.

| Quando | O quê | Onde no Frivo |
|---|---|---|
| todo dia | A rotina cobra os contratos no dia da geração: medição, NFS-e, boleto e e-mail ao cliente. Na manhã seguinte, baixa os boletos pagos com a data do pagamento. | sozinho |
| 02/02 | Lançar as despesas do mês (aluguel, energia, DAS…). A de janeiro com competência de janeiro. | Contas a pagar › Nova |
| 02/02 | Salário de cada colaborador na folha e acesso ao app dos técnicos (no 1º acesso o técnico troca a senha). | Folha; Colaboradores › Acesso |
| no vencimento | Pagar as contas. | Contas a pagar |
| 5º dia útil | Salários do mês anterior, um por colaborador, com competência do mês trabalhado. | Contas a pagar › Nova |
| toda semana | Aprovar as despesas de campo. As do bolso viram um reembolso por técnico, no 5º dia útil do mês seguinte. | Despesas de campo |
| toda segunda | Importar o OFX de cada banco e conciliar. Boleto antigo do Conta Azul pago no banco: conciliar baixa a conta. Tarifa: "Novo lançamento". | Contas financeiras › Conciliação |
| 01/03 | Último extrato de fevereiro; fechar a folha (só guarda a foto do mês). | Conciliação; Folha |
| até 05/03 | Fechamento do contador: ver os avisos e enviar o pacote. | Contador › Fechamento |

**Totais de fevereiro conferidos no ensaio**

| O quê | Frivo | Conferido com | Bateu |
|---|---|---|---|
| Cobranças de contratos | 37 · R$ 51.866,61 | 37 NFS-e autorizadas (R$ 51.866,61) e a DRE, "Contratos de manutenção" | sim |
| Boletos pagos | 35 · R$ 48.664,23; 2 em aberto (R$ 3.202,38) | extrato do banco | sim |
| Fluxo de caixa de fevereiro | entradas R$ 188.269,99; saídas R$ 222.378,79 | extrato dos 2 bancos + caixa | sim |
| Saldo em 28/02 | R$ 27.649,07 (Sul R$ 45.155,92; Cooperativa −R$ 18.061,25; Caixa R$ 554,40) | extrato do banco e o pacote do contador | sim |
| Extrato conciliado | 253 linhas, nenhuma pendente | aviso do fechamento | sim |
| DRE de fevereiro | resultado −R$ 16.516,74, com os R$ 1.417,60 dos reembolsos dos técnicos | os lançamentos do mês | sim, com o #1419 |
| Pacote do contador | 13 arquivos, enviado em 05/03 e reenviado com a DRE corrigida | e-mail recebido | sim |

**O que a DRE de fevereiro não mostra sozinha**

- **Encargos e benefícios da folha:** o fechamento da folha só guarda a foto (custo de fevereiro: R$ 82.325,19). A DRE mostra o que foi lançado em Contas a pagar: os salários (R$ 46.880,00). Horas extras, encargos e benefícios (R$ 35.445,19) só entram quando lançados, com competência de fevereiro.
- **Juros recebidos** de boletos pagos com atraso (R$ 93,61 em 3 boletos): estão no caixa, não na DRE (decisão D-03).
- **NFS-e em homologação** não vão no pacote do contador; em produção vão.

## A manhã de 02/02: o boleto do Inter

Ensaiado em 23/12/2026 com um Inter falso no lugar do sandbox: mTLS, token, emissão que demora a trazer o Pix, PDF e aviso de pagamento. Base local, 37 contratos fictícios todos no dia 1 (o pior caso: a manhã inteira de uma vez). Nenhuma chamada saiu da máquina, e o código de emissão não mudou.

| Situação provocada | O que o Frivo fez |
|---|---|
| Banco normal | 37 boletos com linha digitável e Pix, 37 e-mails com o PDF, em 50 s. Rotina respondeu em 14 s; os boletos saem no aviso de cada nota. |
| Aviso do PlugNotas desligado | **Nenhum boleto sai** enquanto ninguém usa o Frivo: as 37 notas ficam em "Processando". Com alguém usando, o Frivo consulta as notas aos poucos: 10 boletos em 1 minuto, 18 em 2 minutos e meio. |
| Pix chega depois de 12 s | Boletos e e-mails saem **sem o Pix**. A conferência das 09:13 completa o Pix na conta, mas o e-mail já foi. |
| Banco recusa (CEP), erro 500, limite de chamadas (429) | A cobrança fica "Pendente no boleto" e **só tenta de novo na manhã seguinte**, às 08:23. |
| Banco cria o boleto e não responde em 20 s | O Frivo registra "O banco não respondeu" e, no dia seguinte, **emite outro**: o cliente fica com dois boletos. Pago o que o Frivo não conhece, a conta continua em aberto. |
| PDF recusado (429) | "Boleto emitido, mas o e-mail não saiu". |
| Pago com aviso, por Pix, com multa | Baixa na hora, com a data do pagamento; a multa vai para juros e multa, na conta do Inter. |
| Pago sem aviso | Baixa na conferência do dia seguinte, com a data certa. |

**O que fazer na manhã de 02/02**

| Hora | O quê |
|---|---|
| 08:30 | Painel de contratos: cobrança "Pendente no boleto" com **"O banco não respondeu"**: procurar no Internet Banking do Inter um boleto com os dígitos do número da conta (CT-105/202702 vai ao banco como 105202702). Se existir, cancelar lá e só então "Tentar de novo". |
| 08:30 | Notas fiscais: se estiverem todas em "Processando", o aviso do emissor não está chegando. Conferir em Dados fiscais e deixar o Frivo aberto, que ele consulta as notas sozinho. |
| 08:30 | Os outros "Pendente no boleto": "Tentar de novo" na hora. Sem isso, só saem amanhã. |
| 08:30 | "Boleto emitido, mas o e-mail não saiu": mandar pela conta a receber. |
| 09:15 | Depois da conferência: abrir 3 contas e ver o Pix preenchido. |

**O que só o boleto real prova**

1. O certificado e as credenciais de produção do Inter: a conexão com certificado, o token e a conta corrente.
2. Quanto o Inter demora para devolver a linha digitável e o Pix. Se passar de 9,5 s, o e-mail sai sem Pix.
3. O limite real de chamadas por minuto. A manhã de 37 boletos faz cerca de 220 chamadas.
4. Se o Inter recusa um segundo boleto com o mesmo número da conta. Se recusar, o boleto em dobro não acontece.
5. Os nomes dos campos da consulta: situação, data e valor recebido, com multa ou desconto.
6. O aviso de pagamento: o formato, se chega para boleto e para Pix, e quanto demora.
7. O PDF que o cliente recebe e a leitura do código de barras e do QR no banco do cliente.
8. O dinheiro: em quantos dias cai, a tarifa por boleto (o Frivo registra zero) e o extrato batendo com a baixa.
9. Cancelar e mudar o vencimento no banco.

O teste que cobre de 1 a 9: antes de 01/02, emitir pelo Frivo dois boletos reais de R$ 2,50 para a própria Termofrio, pagar um por Pix e cancelar o outro.

Não é do boleto, mas só se vê na Vercel: se vários avisos ao mesmo tempo dividem a mesma função (Fluid compute) e quantas conexões ao banco de dados ela abre. No ensaio, com poucas conexões, os boletos que não acharam conexão ficaram para o dia seguinte.

## Se der errado: como voltar atrás em cada passo

A rotina de contratos roda às **08:23**. Os contratos ativados no dia 01/02 só são cobrados na manhã de **02/02**. Até lá, tudo volta pela tela sem que nada chegue ao cliente.

| Passo | O que pode dar errado | Como voltar atrás |
|---|---|---|
| 07:00 Cópia | Esquecer a cópia | Sem ela, a atualização não volta. Não importar nada antes de baixar as 4 planilhas. |
| 07:05 Exportar | Planilha sem as contas recebidas e pagas, ou de outro período | Desfazer a importação daquela planilha e importar a certa. |
| 07:50 Saldos | Saldo de outro dia, ou data diferente de 01/02 | Corrigir o saldo e a data na conta (Contas financeiras › Editar). Nada mais muda. |
| 08:05 Coluna Contrato | Mensalidade de janeiro sem o contrato: o Frivo cobraria janeiro de novo | A conferência ("Mensalidades ligadas a contrato") pega antes da ativação. Corrigir a planilha, desfazer as contas a receber e importar de novo. |
| 08:35 Importar | Linha com erro | Baixar a planilha de erros, corrigir e mandar de novo. |
| 08:35 Importar | Cadastro errado gravado | O que foi criado: Implantação › Importações › Desfazer, da última importação para a primeira (938 contas a receber em 19 s; 1.450 a pagar em 24 s). O que foi atualizado: importar a cópia das 07:00 (54 atualizações voltaram em menos de 1 s por planilha). Campo que estava vazio em novembro e foi preenchido no dia: esvaziar na tela. |
| 08:35 Importar | Cliente duplicado (CPF corrigido no Conta Azul) | A prévia avisa. Se gravou: excluir o cliente novo, que ainda está sem uso, e corrigir o documento no antigo. |
| 08:55 Conferência | Um total diferente | Não seguir. Achar a linha antes da ativação. Conta Azul e Field continuam ligados, só para consulta. Se a virada for adiada, o dia seguinte recomeça das 07:00. |
| 09:40 Numeração | RPS repetido: a prefeitura rejeita a nota | Corrigir o próximo RPS. A nota rejeitada sai com "Excluir nota com falha" (Fiscal › Notas) e é emitida de novo. |
| 09:55 Emissor | Nota parada em "Processando"; nota em homologação | Ligar o aviso e consultar a nota de novo (Fiscal › Notas). Emissor em homologação: trocar para Produção antes da ativação. |
| 10:15 Ativar | Dia da geração ou vencimento errado; contrato que não devia | Até 08:23 de 02/02: suspender o contrato (as previsões somem) ou corrigir. Depois disso: suspender; cancelar o boleto na conta a receber; a NFS-e autorizada: Notas fiscais, "Cancelar nota" (precisa da permissão Cancelar NFS-e; com o PR do cancelamento publicado). Fora do prazo da prefeitura, ou se ela não aceita pelo emissor, cancelar no portal dela e registrar no Frivo; avisar o cliente, que já recebeu o e-mail. |
| 02/02, 08:23 | Primeira cobrança real | Conferir as primeiras notas, boletos e e-mails no painel de contratos antes das 09:00. Se algo saiu errado, voltar pela linha acima. |

## O que ainda pode dar errado no dia 1º

O que os ensaios não cobriram, ou cobriram só em parte:

- **Boleto do Inter.** Ensaiado só com um Inter falso (seção "A manhã de 02/02"). O que só o boleto real prova está no fim dela; a primeira emissão real é em 02/02, às 08:23.
- **NFS-e em Produção.** Certificado, município, alíquotas e cancelamento só foram ensaiados com um PlugNotas simulado. Antes de 01/02: preencher o prazo de cancelamento da prefeitura em Dados fiscais e dar a permissão Cancelar NFS-e a quem vai usar (ninguém recebe sozinho).
- **E-mail ao cliente.** Sai sozinho, com o boleto, na mesma rotina. Um e-mail errado no cadastro deixa o cliente sem o boleto.
- **Planilhas reais.** O ensaio usou planilhas fictícias no formato do Conta Azul e do Field. Uma coluna diferente na exportação da Termofrio aparece na prévia de mesa da semana de 25/01, e é para isso que ela existe.
- **Conciliação dos primeiros dias.** Até o #1426 ser publicado, o histórico importado (de antes de 01/02) aparece como par na conciliação. Conciliar pelo par sugerido e com período curto.
- **Boleto antigo do Conta Azul pago em outro banco.** A conta a receber registrada num banco não aparece na conciliação do outro (4 casos no ensaio). Trocar o banco na conta a receber e conciliar.
- **Dia da geração anotado errado.** Um dia trocado na lista do Conta Azul cobra o cliente antes ou depois do costume. Depois de ativar, conferir a próxima cobrança de cada contrato no painel de contratos contra a lista.
- **Primeiro acesso dos técnicos.** O app pede a troca de senha antes de qualquer lançamento.

## O que fica no sistema antigo

- **Field:** histórico de OS, fotos, assinaturas e checklists das OS antigas. Manter acesso de consulta por 6 meses.
- **Conta Azul:** NFS-e já emitidas (baixar XML e PDF de 2026 e de janeiro), conciliações e relatórios até janeiro, anexos e comprovantes. Boletos já emitidos pelo Conta Azul continuam válidos no banco; a baixa no Frivo entra pela conciliação do extrato.
- **Mensalidades:** até janeiro, do Conta Azul (entram no Frivo como contas, ligadas ao contrato). A partir de fevereiro, do Frivo.

## O que os ensaios corrigiram

**1º ensaio, implantação do zero:**
- a coluna Contrato nas contas a receber, que evitou 37 cobranças em dobro;
- o estoque pelo código antigo;
- produtos só com "Descrição";
- a função "Auxiliar";
- o aviso do saldo inicial antigo;
- os totais da conferência.

**2º ensaio, por cima de novembro:**

1. **Tudo contava como atualização.** Reimportar a planilha de novembro, sem nenhuma mudança, dava "186 serão atualizados". Agora o que está igual fica de fora, e o que muda diz o quê.
2. **Correção feita no Frivo era trocada calada.** O cadastro alterado no Frivo depois da importação passou a ter aviso, que diz como manter a correção.
3. **CPF corrigido no Conta Azul duplicava o cliente sem aviso.** Agora a prévia avisa e diz onde corrigir.
4. **Cliente sem documento e CNPJ repetido** davam erros secos. Agora o cliente sem documento entra pelo nome, e o CNPJ repetido diz o que fazer.
5. **Os 39 contratos de novembro davam 39 erros iguais.** Agora os iguais ficam de fora, e os que mudaram mostram o valor do Frivo e o da planilha.
6. **Produtos:** o aviso "código do sistema anterior" aparecia nas 200 linhas. Agora só aparece nos produtos novos.

**3º ensaio, o primeiro mês:**

1. **Reembolso de despesa de campo na DRE do mês errado (#1419).** O reembolso não tinha competência, e os gastos de fevereiro (R$ 1.417,60) caíam na DRE de março, mês do pagamento. Com o PR do primeiro mês, a competência passa a ser o dia da despesa, como já era na despesa paga pela empresa.
2. **Contrato importado cobrava no dia do vencimento.** Isso não é erro do código: a ativação agora pede o dia da geração e o vencimento em dia fixo.
3. **NFS-e parada em "Processando"** enquanto o aviso automático do emissor estava desligado. O passo das 09:55 resolve.
4. **Conciliação ligando o boleto de fevereiro a um recebimento de dezembro de 2025 com o mesmo valor (#1426).** O que já está no saldo inicial deixa de ser oferecido como par.
5. **Reembolso em "Outras despesas · Sem grupo".** É configuração: a categoria padrão "Despesa de campo", antes do dia.

**4º ensaio, empresa nova com os defeitos de planilha real:**

1. **Cadastros:** acento quebrado, linha repetida, UF por extenso, código de barras inválido e tipo de equipamento do Field barravam a linha. Agora entram, com aviso.
2. **Contas a receber e a pagar:** a parcela paga em parte entra pelo que falta, e a mensalidade sem contrato tem aviso.
3. **Contratos:** a tela perdia o dia do vencimento da planilha. Agora mostra, e a planilha traz o dia da geração, o serviço e a forma de pagamento.
4. **Colaboradores:** entravam sem tipo de OS e não podiam ser escalados. Agora a planilha tem a coluna tipos_os.
5. **Categorias sem grupo:** a prévia avisa que ficam em Outras não operacionais na DRE.
6. **Conciliação:** a busca mostra só 3 dias antes e depois. Agora avisa quando existe uma conta em aberto com o mesmo valor fora do período.
