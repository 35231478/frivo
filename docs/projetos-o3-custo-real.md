# Projetos / obras — O-3, PR B: consumo, sobra e custo real

O PR A trouxe os materiais da obra (`docs/projetos-o3-materiais.md`). Este PR fecha a parte do realizado:
- o consumo das OS da obra entra no usado e no custo real;
- o material fora da planilha aparece como **Não previsto**;
- as sobras voltam ao estoque no fim da etapa ou da obra, com trilha;
- o **custo real** da obra aparece por grupo, sem contar nada duas vezes;
- a conta a pagar ganhou o campo **Obra**.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-20_projetos_o3_custo_real.sql`.
- **Uma coluna opcional:** `contas_pagar.projeto_id`, com índice e chave `ON DELETE SET NULL`.
- **Nada mais muda:** nenhuma tabela nova, nenhum enum, nenhuma linha alterada, nenhum perfil tocado.
- **Conferido** em `sql-projetos-o3-custo-real`: aplicado duas vezes, igual ao Prisma. Os SQL tests anteriores da obra
  aplicam o arquivo novo.

Prints com dados fictícios em `docs/prints/projetos-o3-custo-real/`, a 390 px e a 1366 px.

## O custo real (uma fonte para cada real)

| Grupo | De onde vem |
|---|---|
| Material | **O que saiu do estoque para as OS da obra** (o razão do Estoque: saídas − estornos), valorizado pelo **custo médio do estoque na hora da saída** (`lib/estoque/custo-na-data`, a regra única do Estoque desde 24/12/2026; antes, o último custo de compra) |
| | **Os itens das notas de compra lançadas ligados à obra que NÃO entraram no estoque**: sem produto, produto que não controla estoque, ou o Estoque desligado |
| | As despesas de campo aprovadas de categoria Material (compradas em campo) |
| Mão de obra | As horas das atividades das OS da obra × o custo por hora real de quem trabalhou |
| Despesas indiretas | As despesas de campo aprovadas das OS da obra (fora as de Material) |
| Terceiros e outros | As contas a pagar com a obra, não canceladas |

**Por que nada conta duas vezes:**
1. **O item de nota que entrou no estoque não conta pela nota.** Ele conta quando sai para uma OS da obra, pelo razão.
   - Se ficar no estoque, não é custo da obra.
   - Se outra obra usar, conta nela.
2. **A reserva não é saída.**
   - A separação, a devolução da sobra e o estorno da reserva não mexem no custo.
   - Só a saída (o consumo) conta.
3. **A conta a pagar da nota de compra, do reembolso de despesa e do colaborador não leva obra.**
   - Elas já contam pela nota, pela despesa de campo e pelas horas.
   - A tela não mostra o campo nelas, e o servidor recusa no campo.
   - Mesmo gravada à força, a conta não entra no custo.
4. **A linha de campo ligada à separação já está no consumido dela.** No usado, conta uma vez só (já era assim no PR A).
5. **A despesa de campo conta pela despesa aprovada, não pela conta de reembolso.**
   - A pendente e a recusada não contam.

**As horas:**
- **Quais atividades:** as concluídas das OS da obra (a cancelada e a em andamento não contam).
- **Quanto conta:** do início à conclusão, sem as pausas, e no máximo **10 horas por dia** que a atividade atravessa. A
  que fica aberta de um dia para o outro não conta a madrugada.
- **Quem conta:** cada pessoa da atividade (o responsável e a equipe) com as mesmas horas.
- **O custo por hora:**
  - é o do Custo de pessoal (o custo do mês ÷ as horas do mês) **na conclusão da atividade**: fica congelado (ver
    "O custo por hora congelado", abaixo);
  - quem não tem salário nem dados de folha conta zero, e o cartão avisa "N h sem custo no Custo de pessoal".

**Quem vê:**
- **O custo real:** só quem tem **Projetos › Ver custo e margem**. O servidor nem calcula para os demais.
- **As horas e o custo de cada pessoa:** só quem tem **Financeiro › Custo de pessoal**. Os demais veem o total do grupo.

## O custo por hora congelado

O custo por hora **não muda o passado**: mudar o salário depois não muda o custo real das horas já feitas.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-21_projetos_o3_apontamentos.sql`.
- **Uma tabela nova:** `projeto_apontamentos` (obra, atividade, pessoa, horas, custo por hora, origem, quem e quando),
  um por atividade e pessoa, com as chaves `ON DELETE CASCADE` para a obra e a atividade.
- **Por que uma tabela e não colunas em `atividade_tecnicos`:** o responsável da atividade (`atividades_os.tecnico_id`)
  não está em `atividade_tecnicos`.
- **Nada mais muda:** nenhuma coluna em tabela existente, nenhum enum, nenhuma linha alterada, nenhum perfil tocado.
- **Conferido** em `sql-projetos-o3-apontamentos`: aplicado duas vezes, igual ao Prisma, o CASCADE e só aditivo.

**Congelar:**
- **Quando:** na conclusão da atividade de uma OS de obra, pelo app do técnico (`concluirAtividade`) e pelo escritório
  (a rota da atividade). Fora de obra, nada.
- **O quê:** o custo por hora de cada pessoa da atividade (o responsável e a equipe), o do Custo de pessoal naquele
  momento. As horas ficam gravadas para conferência; o custo real segue as horas da atividade.
- **Reconcluir** (reabriu e concluiu de novo) sobrescreve com o custo da nova conclusão; quem saiu da equipe sai do
  apontamento.
- **Sem travar a conclusão:** se o congelamento falhar, a atividade conta pelo custo de hoje até alguém Recalcular.

**A atividade antiga, sem custo congelado:**
- conta pelo custo de hoje, como antes;
- o cartão Custo real mostra "N h pelo custo de hoje", com o botão **Recalcular**.

**Recalcular** (`POST /api/projetos/[id]/custo-real/recalcular`):
- **Quem:** Projetos › Editar, Projetos › Ver custo e margem e Financeiro › Custo de pessoal (o administrador sempre).
  Sem a permissão, o aviso aparece sem o botão.
- **O que faz:** congela com o custo de hoje só quem ainda não tem o custo congelado. A pessoa já congelada fica com o
  custo dela.
- **Trilha da obra:** "Recalculou o custo da mão de obra: 1 atividade, 8 h, R$ 200,00". A linha mostra custo: só quem
  tem Projetos › Ver custo e margem a vê (como a da planilha de custo).
- **Nada a recalcular:** recusa ("Todas as horas da obra já estão com o custo congelado."), sem trilha.

Prints com dados fictícios em `docs/prints/projetos-o3-apontamentos/`: o aviso e o botão (390 e 1366 px) e o cartão
depois de Recalcular.

**A mesma pessoa com custos diferentes** (congelados em datas diferentes): cada custo multiplica as horas dele. Em
"Mão de obra por pessoa", o custo por hora é a média ponderada pelas horas; o valor é a soma exata.

**Testes:**
- `projetos-apontamentos-pg` (PostgreSQL real, rotas reais, contas à mão no arquivo): concluir pelo escritório e pelo app
  congela; o aumento depois não muda o custo; a antiga sem valor usa o custo de hoje; Recalcular (permissões, trilha, só
  quem falta, nada a recalcular); reconcluir sobrescreve; fora de obra; multiempresa.
- `projetos-custo-real-regras`: a mesma pessoa com dois custos; `projetos-custo-real-ui`: o aviso e o botão.
- **Mutação à mão:** 11 mutantes, todos mortos (o custo de hoje no lugar do congelado; o app e o escritório sem
  congelar; congelar fora de obra ou sem estar concluída; quem saiu da equipe ficando; Recalcular sobrescrevendo o
  congelado ou recalculando a já congelada; Recalcular sem Custo de pessoal; sem as horas pelo custo de hoje; os custos
  diferentes da mesma pessoa se perdendo).

## Onde aparece

- **Resumo da obra, cartão Custo real:**
  - o total e os grupos;
  - de onde veio: material do estoque, notas fora do estoque, compras em campo, mão de obra com as horas, despesas de
    campo, contas a pagar;
  - os avisos: horas sem custo, material sem custo de compra;
  - "Mão de obra por pessoa" e "Contas a pagar" (com link).
  - **Caminho curto:** sem planilha de custo e sem custo nenhum, o cartão não aparece.
- **Lista de projetos e Pendências:** no PR C, com o orçado × realizado.

## O consumo e o Não previsto (aba Materiais)

- **O usado** já vinha do consumo nas OS da obra (PR A).
- **O Não previsto:** o material usado na obra que a planilha de custo não prevê aparece no fim da lista.
  - Vale para o produto do catálogo e para o material digitado em campo (pela descrição).
  - Tem o selo **Não previsto** e a linha destacada, no computador e no celular.
  - Mostra o usado e o saldo negativo, sem Reservar.

## Sobras de volta ao estoque

**Devolver sobras**, na aba Materiais, para quem tem Estoque › Separar material.
- **A lista:** o que sobrou do separado nas OS da obra, filtrado pela etapa escolhida.
  - A sobra é o separado − usado − devolvido.
  - Cada sobra aparece com a OS e a etapa; todas vêm marcadas.
- **Devolver:** a **devolução da OS** de sempre (E4.3), OS por OS.
  - A DEVOLUCAO entra no razão e o saldo volta.
  - O material fica Devolvido, com o histórico da OS.
- **Material separado sem consumo informado** (o fim da etapa): ganha antes o consumo zero, como na tela da OS.
- **Trilha da obra:** "Devolveu sobra ao estoque: 7 m de Tubo (OS OS-901); …".
- **A devolução não mexe no custo real:** não é saída.
- **Material que não é sobra desta obra:** recusado no campo, nada muda.

## A conta a pagar com a obra

- **O campo Obra:** na conta a pagar nova e na edição, para quem vê Projetos e com o módulo ligado.
  - Lista as obras ativas, e a já escolhida mesmo encerrada.
  - Não aparece na conta da nota de compra, do reembolso e do colaborador, nem na despesa recorrente.
- **O servidor recusa no campo:**
  - a obra de outra empresa;
  - a obra inativa, numa escolha nova;
  - a conta que já conta por outra fonte.
- **Trilha da obra:**
  - "Ligou conta a pagar: CP-2027-0001 — Içamento: R$ 4.800,00";
  - ao tirar a obra, "Desligou conta a pagar".
- **A ficha da conta** mostra a obra, com link.

## Testes

- **`projetos-custo-real-regras`** (puro):
  - cada real de uma fonte só;
  - a nota que passou pelo estoque não conta;
  - por pessoa só com Custo de pessoal;
  - o estorno inteiro some;
  - as horas (pausa, teto de 10 h por dia em Brasília, sem início ou fim);
  - o Não previsto (produto e digitado em campo).
- **`projetos-custo-real-pg`** (PostgreSQL real, rotas reais, contas à mão no arquivo):
  - o custo por grupo, sem contar em dobro (o total 6.719,90);
  - as sobras de volta sem mexer no custo, com o saldo e a trilha;
  - a conta a pagar com a obra (trilha, recusas no campo);
  - o Não previsto;
  - multiempresa.
- **`projetos-custo-real-ui`** (DOM real):
  - o Não previsto;
  - Devolver sobras;
  - o Custo real no Resumo, com e sem permissão;
  - o campo Obra na conta a pagar.
- **`sql-projetos-o3-custo-real`:** duas vezes por cima de tudo, igual ao Prisma, o SET NULL e só aditivo.
- **Mutação à mão:** 10 mutantes das regras de dinheiro, todos mortos pelos testes:
  - a nota que passou pelo estoque contando;
  - o custo sem olhar a data;
  - a despesa pendente;
  - a conta da nota;
  - sem o teto da jornada;
  - a reserva como saída;
  - a atividade cancelada;
  - o "passou pelo estoque" errado;
  - a conta cancelada;
  - a linha de campo da separação somando.

## Decisões de produto (para o dono confirmar)

1. **O material de estoque conta quando sai para a OS da obra,** pelo custo médio na hora da saída, e não
   quando a nota chega. A nota ligada à obra só conta o que não passou pelo estoque. O que ficou no estoque não é custo
   da obra.
2. **As horas contam do início à conclusão da atividade, sem as pausas, no máximo 10 h por dia.** Todos da atividade com
   as mesmas horas. O sistema não tem ponto por pessoa.
3. **O custo por hora é congelado na conclusão da atividade** (ajuste pedido pelo dono). A atividade antiga, sem valor
   congelado, usa o custo de hoje até alguém Recalcular.
4. **As despesas de campo contam quando aprovadas.** As de Material vão para Material; as demais, para Despesas
   indiretas.
5. **A conta a pagar com a obra vai para "Terceiros e outros",** sem escolher o grupo. Imposto ou despesa indireta paga
   por conta a pagar cai ali também.
6. **Devolver sobras de OS ainda aberta** é permitido (o fim da etapa é decisão de quem devolve). O separado sem consumo
   ganha consumo zero antes.
