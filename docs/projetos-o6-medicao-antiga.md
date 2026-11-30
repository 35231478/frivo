# Projetos / obras — O-6, PR B: a medição antiga e as medições da obra

A O-6 tem três PRs: **PR A** os aditivos (#345) · **PR B (este)** o caminho da medição antiga para as medições da obra ·
**PR C** os alertas da obra num lugar só.

🟢 **Sem banco:** nenhum SQL, nenhuma coluna, **nenhum dado apagado, convertido ou alterado.** Este PR só lê.

Prints com dados fictícios em `docs/prints/projetos-o6-medicao-antiga/`, a 390 px e a 1366 px.

## Como a medição antiga funciona hoje (o que foi lido)

**Financeiro › Recebimentos › Medições** (`/financeiro/medicoes`, permissão Financeiro › Medições), tabela `medicoes`:
- **Tipos:**
  - **Mensal fixo:** a fatura do contrato recorrente, gerada pelo "Gerar medições do mês" e pelo Faturamento de contratos;
  - **Adicional:** um serviço a mais;
  - **Fatura única** e a **fatura avulsa** (`avulsa`): o botão Faturar do orçamento ou da OS, com faturamento parcial.
- **Itens** (`medicao_itens`): serviço ou produto, quantidade e preço; cada um pode apontar a **OS** (`ordem_servico_id`)
  e o **orçamento** (`orcamento_id`) de origem.
- **Situações:** Rascunho, Aguardando aprovação, Aprovada, Aguardando pedido, Pedido recebido, NF emitida, Boleto gerado,
  Pago, Cancelada. Link público com aprovação, retenções na fonte, NFS-e, boleto e a conta a receber.
- **Não conhece a obra:** não tem `projeto_id`, não mede contra a planilha do contrato, não tem 100% por item, nem
  retenção contratual, nem desconto da entrada.

**As medições da obra** (O-4, `projeto_medicoes`) medem contra a planilha do contrato (ou as etapas com valor), com o
acumulado, o saldo, os 100%, a retenção, o desconto da entrada, o boletim, a aprovação e a conta a receber do sistema.

**Uma medição antiga é "de obra"** quando algum item dela aponta:
- uma **OS que está numa obra** (`projeto_os.ordem_servico_id`), ou
- o **orçamento que originou uma obra** (`projetos.orcamento_id`).

A de **contrato recorrente** (itens das OS do contrato, sem obra) **não é de obra e continua onde está.**

## O que este PR faz (sem risco: só lê e aponta)

1. **A lista de Medições** mostra, na coluna Tipo, **"Obra OBR-N"** na medição de obra, com o link para as medições da
   obra (a aba Medições quando o plano mede; senão, a aba Financeiro). No celular, o cartão mostra o mesmo texto.
2. **O detalhe da medição antiga** de obra mostra o link **"Obra OBR-N — título"**, junto da origem.
3. **A Nova medição antiga**, escolhido um cliente com obra em andamento que mede (Por medição ou Misto), mostra
   **"Medir na obra OBR-N — título"**, que leva às medições da obra. Nada é bloqueado.
4. **A aba Financeiro da obra** lista, só leitura, **"Faturado em Financeiro › Medições"**: número, tipo, data, situação
   e valor de cada medição antiga da obra, e o total sem as canceladas. O número abre a medição antiga (com Financeiro ›
   Medições). Some quando não há nenhuma.

Os atalhos para a obra aparecem só para quem tem Projetos › Visualizar. Tudo filtrado pela empresa.

## O resto: o caminho proposto (decisões do dono)

| Passo | O que seria | Risco | Proposta |
|---|---|---|---|
| A | Bloquear a **Nova medição antiga** para o cliente com obra que mede (só o atalho, sem deixar criar) | Médio: há empresa que ainda fatura obra por ali | Decidir; hoje só avisa |
| B | **Importar** as medições antigas de obra como medições da obra (uma "Medição 0 — anterior ao sistema", com o valor já faturado, sem itens) | Alto: mexe em dado, conta e NFS-e já emitidas | Não fazer sem conferir obra por obra; se fizer, só leitura (sem conta nova) |
| C | Contar o faturado antigo no **medido / a medir / faturado** da obra | Médio: a obra que mede pela planilha passaria a ter um valor sem item | Decidir; hoje fica à parte, no bloco da aba Financeiro |
| D | Tirar a medição de obra da lista de **Financeiro › Medições** | Alto: é onde o financeiro acha NFS-e, boleto e pedido | Não fazer; o link para a obra basta |
| E | Filtro **Origem: Obra** na lista de Medições | Baixo | **Feito** (PR pequeno depois da O-6; ver abaixo) |
| F | O menu **Medições** do Financeiro | — | Continua: é a medição do contrato recorrente e as faturas |

## Testes

| Teste | O que cobre |
|---|---|
| `projetos-medicao-antiga-pg` | PostgreSQL real: a obra pela OS e pelo orçamento; a de contrato fica fora; o link pela forma do plano; a outra empresa (e um dado cruzado entre empresas) não aparece; a Nova medição só com obra ativa em andamento que mede; o faturado antigo da obra; **nenhuma linha muda** (o banco é comparado antes e depois). |
| `projetos-medicao-antiga-ui` | DOM real: o bloco da aba Financeiro (o total sem a cancelada, o link só com permissão, some vazio) e o atalho da Nova medição. |

**Mutação à mão:** 5 mutantes (sem o orçamento, sem a empresa na OS, obra encerrada na Nova medição, o link sempre para
Medições, o total com a cancelada), todos mortos.

## Depois: o filtro "Origem: Obra" (PR pequeno, sem banco)

Decisões do dono confirmadas: não importar as medições antigas, não bloquear a Nova medição antiga, o faturado antigo à
parte. Pedido a mais: o filtro **Origem: Obra** em **Financeiro › Medições › Mais filtros**.
- Mostra só as medições de obra: algum item aponta uma OS que está numa obra **da empresa** ou o orçamento que originou
  uma obra **da empresa** (`lib/listas/filtros.ts › whereItemDeObra`). As canceladas seguem o "Mostrar canceladas".
- Soma com os outros filtros (status, tipo, cliente, período, busca).
- **Caminho curto:** a empresa sem obra não vê o filtro.
- Teste (`projetos-medicao-antiga-pg`, PostgreSQL real): o filtro dá MED-1 e MED-3 (a cancelada só com o status
  Cancelada; a de contrato e o dado cruzado entre empresas ficam fora; a outra empresa só vê a dela). Mutação: sem a
  empresa na OS, sem o filtro, sem o orçamento — os três mortos.
- Prints fictícios: `docs/prints/projetos-o6-origem-obra/`.
