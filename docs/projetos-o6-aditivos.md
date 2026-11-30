# Projetos / obras — O-6, PR A: os aditivos do contrato

A O-6 fecha o módulo de obras em três PRs:
- **PR A (este):** os aditivos do contrato;
- **PR B:** o caminho da medição antiga de Serviços e contratos para as medições da obra;
- **PR C:** os alertas da obra num lugar só (lista de projetos e tela inicial).

Obra sempre muda. O aditivo traz **itens novos**, **acréscimo ou supressão** de quantidade de itens da planilha do contrato
e um **novo prazo final**. Vai ao cliente pelo link (aprova com nome e assinatura) ou o escritório marca como aprovado com
o documento do cliente. **Só o aprovado entra na obra.** Em obra pública, o serviço ou material fora da planilha do edital
entra por aqui, como item novo.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-25_projetos_o6_aditivos.sql`, por cima dos SQLs anteriores da obra.
- **Três tabelas novas:** `projeto_aditivos`, `projeto_aditivo_itens`, `projeto_aditivo_eventos`.
- **A chave estrangeira** da coluna `projeto_itens.aditivo_id`, que existe desde a O-2 e está vazia em toda linha (o SQL
  traz a conferência antes; se houver linha preenchida, a transação inteira volta).
- **Nenhuma coluna nova em tabela existente**, nenhum enum, nenhuma linha alterada, nenhum perfil e nenhuma configuração.
- **Conferido** em `sql-projetos-o6-aditivos`: duas vezes, igual ao Prisma (tabelas novas, `projeto_itens`, `projetos`,
  `projeto_documentos`, `projeto_etapas`), as chaves CASCADE e SET NULL, e só aditivo. Os SQL tests anteriores da obra
  aplicam o arquivo novo.

Prints com dados fictícios em `docs/prints/projetos-o6-aditivos/`, a 390 px e a 1366 px.

## Caminho curto

A obra sem aditivo **não vê nada disso**, além do **Novo aditivo** no menu **Mais**. Com o primeiro aditivo, a aba
**Aditivos** aparece ao lado da planilha do contrato. Sem aditivo aprovado, o Resumo e a planilha continuam como antes.

## A aba Aditivos

**O resumo:** valor original, aditivos aprovados, valor vigente, prazo original e prazo vigente.

**A lista:** número, data, tipo, situação e valor.

**O aditivo:**
- **Data, tipo e motivo.** O tipo é escopo, valor ou prazo, um ou mais (a combinação).
- **Novo prazo final**, quando o tipo tem prazo. Não pode ser igual ao atual nem antes do início da obra.
- **Itens novos**, na grade da planilha: capítulo (o de mesmo nome da planilha, ou um novo; o padrão é "Aditivo N"),
  código, descrição, unidade, quantidade, preço unitário, total ao vivo e etapa.
- **Acréscimos e supressões:** escolhe o item da planilha do contrato e digita a diferença (+ ou −). Mostra o contratado,
  o medido, a nova quantidade e o valor. **A supressão nunca deixa o item abaixo do já medido** (todas as medições que não
  foram canceladas, o rascunho também). O mesmo item uma vez só por aditivo.
- **Custo unitário** (opcional, só quem tem Projetos › Ver custo e margem): entra na planilha de custo, no capítulo
  "Aditivo N". A supressão não tira custo sozinha.
- **Valor do aditivo** e **valor vigente com este aditivo**, ao vivo.
- **Erro no campo** no padrão: o da tela e o do servidor (por exemplo, a supressão abaixo do medido) caem na célula.
- A **trilha** do aditivo: criou, alterou, enviou, aprovou, recusou, voltou a rascunho, cancelou.
- **No celular:** cada linha vira um cartão, com os mesmos campos.

**Obra que mede pelas etapas com valor** (sem planilha do contrato): o aditivo aceita só o prazo, com o aviso "A obra mede
pelas etapas com valor. Cadastre a planilha do contrato para lançar itens no aditivo." (ver Decisões).

## As situações

| Situação | Editar | Enviar | Aprovar | Recusar | Voltar a rascunho | Cancelar | Excluir |
|---|---|---|---|---|---|---|---|
| **Rascunho** | sim | vira Enviado | escritório, com documento | — | — | sim | sim |
| **Enviado ao cliente** | — | reenvio | cliente pelo link, ou escritório | sim | sim | sim | — |
| **Aprovado** | — | — | — | — | — | se nada dele foi medido | — |
| **Recusado** | — | — | — | — | sim | sim | — |
| **Cancelado** | — | — | — | — | — | — | — |

Dois cliques ao mesmo tempo aprovam uma vez só (troca atômica, com trava por obra).

## O documento e o link

- **PDF** (A4), com a mesma maquinaria dos outros PDFs: a empresa e a obra, o motivo, os itens novos, os acréscimos e
  supressões, o valor do contrato antes e com o aditivo, o prazo e a aprovação (nome, documento, data e a assinatura).
  **Sem custos.**
- **Link público** `/obra/aditivo/<token>` (24 bytes aleatórios, sem índice de busca): o mesmo conteúdo, legível a 390 px.
  O cliente **aprova com nome, CPF ou cargo e a assinatura** (sempre pedida, como no termo de entrega) ou **recusa com o
  motivo**. O link do aditivo cancelado ou da obra inativa não abre.
- **Enviar:** WhatsApp, e-mail (o modelo novo "Aditivo do contrato da obra") ou copiar o link, como a medição.
- **Marcar como aprovado:** o nome de quem aprovou e o documento do cliente, que vira documento da obra do tipo Aditivo.

## Só o aprovado entra

Na aprovação, numa transação só (com as travas do aditivo, da medição e das duas planilhas):
1. **As alterações são refeitas pela planilha de agora** e o medido é conferido de novo. Mudou no meio (outra medição),
   a aprovação recusa no campo da linha e nada entra.
2. **Os itens novos** passam a valer na planilha do contrato, com a origem **ADITIVO** e o aditivo (`aditivo_id`); a grade
   mostra "Aditivo N".
3. **As quantidades** mudam; a grade mostra "Alterado pelo Aditivo N".
4. **A grade** não muda a quantidade nem o preço desses itens e não os exclui (nem por copiar ou importar substituindo).
   Descrição, código, ordem e etapa continuam editáveis.
5. **O valor vigente** da obra passa a ser o valor fechado + os aditivos aprovados. O Resumo mostra os dois.
6. **O prazo final** muda (o prazo de antes fica guardado). O Resumo mostra o original e o vigente.
7. **O plano de recebimento** confere contra o vigente e avisa a diferença a planejar ("O plano soma R$ X: R$ Y abaixo
   do valor vigente (contrato + aditivos)"). Por medição e Misto: "Pelas medições" usa o vigente.
8. **As medições** enxergam os itens novos e os novos limites de 100%. A medição em **rascunho** é acertada na hora (o
   contratado de cada linha e as linhas dos itens novos); as enviadas e aprovadas ficam como foram emitidas.
9. **O desconto da entrada** (Misto) se espalha sobre o valor vigente.
10. **O lucro previsto e o orçado × realizado** usam o vigente como receita; o custo informado entra na planilha de custo.

## Cancelar

- O aditivo que não foi aprovado só muda de situação.
- **O aprovado é desfeito** (os itens novos saem, as quantidades voltam, o custo sai, o prazo volta, a medição em rascunho
  é acertada), **só se nada dele foi medido**:
  - o item novo com qualquer quantidade medida trava;
  - o acréscimo trava quando o medido passou da quantidade sem ele;
  - o aditivo **aprovado depois** que mexe no mesmo item ou no prazo trava ("Cancele antes o Aditivo N…").

## Permissões

**Projetos › Editar** lança, envia, aprova pelo escritório, recusa, volta a rascunho, cancela e exclui. Ver pede
Projetos › Visualizar. O custo unitário pede Projetos › Ver custo e margem. Sem permissão nova; nenhum perfil alterado.
Tudo filtrado pela empresa (outra empresa recebe 404).

## As contas feitas à mão (o teste `projetos-aditivos-pg`)

A obra: valor fechado **R$ 100.000,00**, Por medição, prazo final 30/04/2027.

| Item | Contrato | Medição 1 |
|---|---|---|
| A duto galvanizado | 120 m × 250,00 = 30.000,00 | 48 m = 12.000,00 |
| B grelha | 3 un × 33,3333 = r2(99,9999) = 100,00 | — |
| C split | 10 un × 6.990,00 = 69.900,00 | 5 un = 34.950,00 |

**Aditivo 1** (escopo, valor e prazo até 30/06/2027):

| Linha | Conta | Valor |
|---|---|---|
| Damper corta-fogo (novo, Dutos) | 4 × 1.234,56 | 4.938,24 |
| Exaustor do depósito (novo, capítulo "Aditivo 1") | 1 × 3.333,33 | 3.333,33 |
| A +30 m | r2(250 × 150) − r2(250 × 120) = 37.500,00 − 30.000,00 | +7.500,00 |
| B −1 un | r2(33,3333 × 2) − r2(33,3333 × 3) = 66,67 − 100,00 | −33,33 |
| C −6 un | 10 − 6 = 4 < 5 medidos | **recusado** |
| C −2 un | r2(6.990 × 8) − 69.900,00 = 55.920,00 − 69.900,00 | −13.980,00 |
| **Aditivo** | | **1.758,24** |
| **Vigente** | 100.000,00 + 1.758,24 | **101.758,24** |

A planilha depois: 37.500,00 + 66,67 + 4.938,24 + 55.920,00 + 3.333,33 = **101.758,24** (= o vigente).

**Os limites de 100% na medição 2** (rascunho criado antes da aprovação): A 150 − 48 = 102 m · B 2 un · damper 4 un ·
C 8 − 5 = **3 un** (4 é recusado) · exaustor 1 un. Medindo tudo: A 37.500,00 − 12.000,00 = 25.500,00 · B 66,67 ·
damper 4.938,24 · C 55.920,00 − 34.950,00 = 20.970,00 · exaustor 3.333,33 = **54.808,24**.
Medição 1 + medição 2 = 46.950,00 + 54.808,24 = **101.758,24** = o vigente: 100% medido.

**Desconto da entrada sobre o vigente** (Misto, entrada 30.000,00; aditivo de 10.000,00 → vigente 110.000,00): a medição 2
mede A 72 m (18.000,00) e o item novo (10.000,00) = 28.000,00; acumulado 46.950,00 + 28.000,00 = 74.950,00; o alvo é
30.000 × 74.950 ÷ 110.000 = 20.440,909… → **20.440,91** (pelo valor fechado seria 22.485,00); a faturar **7.559,09**.

**Arredondamento pelo acumulado:** 0,125 × 1 = 0,13 e 0,125 × 2 = 0,25, então o acréscimo de 1 un vale **0,12** (não
0,13): o item fecha exato no novo contratado.

## Testes

| Teste | O que cobre |
|---|---|
| `projetos-aditivo-regras` | O valor de cada linha (contas acima), a supressão contra o medido, o vigente, as situações, o erro no campo, os textos. |
| `projetos-aditivos-pg` | Rotas, Prisma e PostgreSQL reais: as contas acima; só o aprovado entra (planilha, vigente, prazo, custo, receita, plano de recebimento); a medição em rascunho com os novos limites; a trava da grade; cancelar (desfaz tudo; recusa com o item novo medido, o acréscimo medido e o aditivo posterior); a supressão conferida de novo na aprovação; o link (assinatura, dois cliques, recusa); voltar a rascunho; prazo; PDF; permissão; obra por etapas; outra empresa; o desconto da entrada sobre o vigente. |
| `projetos-aditivos-ui` | A aba no DOM: só o botão sem aditivo; o resumo original × vigente; o editor (valor ao vivo, erro na célula da tela e do servidor, o corpo enviado, o prazo); a leitura sem permissão; a planilha com "Aditivo N" e a trava. |
| `sql-projetos-o6-aditivos` | O SQL de produção. |

**Mutação à mão** (um mutante por vez, com os testes reais): 12 mutantes nas regras de dinheiro, todos mortos — a
supressão sem o medido, o valor sem o acumulado, a aprovação sem acertar a medição, o cancelamento sem cada uma das três
travas, a aprovação sem o prazo, o vigente contando o não aprovado, o desconto da entrada pelo valor fechado, o lucro
previsto sem os aditivos, a grade excluindo o item do aditivo e o plano de recebimento sem os aditivos.

**Testes antigos que mudaram de propósito:**
- `projetos-ui`: o menu Mais tem "Novo aditivo";
- as telas da obra (`projetos-*-ui`): o projeto tem `aditivos`;
- os SQL tests anteriores da obra aplicam o SQL novo.
