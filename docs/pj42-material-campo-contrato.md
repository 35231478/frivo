# Material de campo nas OS de contrato (PJ4.2, item 17)

Decisão do Zé: "tenho clientes que recebem UMA fatura só com todos os materiais gastos no mês somados, e clientes em que a cobrança é à parte". Por isso a escolha é **por contrato**.

## A opção no contrato

**Contrato › Faturamento › "Materiais usados nas OS deste contrato"**:

| Opção | O que acontece com o material que o técnico usa |
|---|---|
| **Junto na fatura do mês** | Depois de conferido, entra na medição (fatura) mensal do contrato em linhas próprias: produto, quantidade, valor unitário da tabela de preço do cliente e total. Soma-se à mensalidade, numa fatura só. |
| **Cobrança à parte** | Depois de conferido, é faturado na própria OS, numa fatura só dos materiais (botão **Faturar materiais**), separada da medição do contrato. |
| **Incluso no contrato** | Não é cobrado. O uso fica só no registro e no estoque, como na regra "Incluso". |

- **Contrato novo:** a opção já vem marcada.
  - Se a empresa cobra os materiais à parte (Configurações › Materiais) e o cliente fatura em fatura única do mês, vem **Junto na fatura do mês**.
  - Se a empresa cobra à parte e o cliente não fatura em fatura única, vem **Cobrança à parte**.
  - Se a empresa deixa o material incluso, vem **Incluso no contrato**.
  - Dá para trocar sempre.
- **Contrato que já existia:** fica **"Como antes (regra da empresa)"**. Nada muda para ele (o SQL não faz UPDATE) até alguém escolher uma opção e salvar.
- **A opção vale a partir de quando é escolhida.** O material conferido antes disso fica como sempre foi e nunca é cobrado duas vezes. Voltar para "Como antes" desfaz a escolha; escolher de novo recomeça a partir dali.

## Em todas as opções: só depois de conferido, e nada fatura sozinho

1. O técnico lança o material no app (sem mudança no app).
2. Nas opções que cobram, o material vira um item **"Material de campo a conferir"** na OS (Comercial › Itens da OS), com o preço da tabela do cliente.
3. O escritório confere: **Confirmar**, com ajuste de preço e quantidade (a trava do preço de tabela continua valendo), ou **Excluir da cobrança**.
4. Para achar o que falta conferir:
   - o **sino** e o **Painel de Pendências** mostram "Material de campo a conferir" para quem pode conferir (OS › Editar), nunca no modo técnico. Com uma OS, o aviso abre a OS; com várias, abre a lista;
   - a **lista de OS** tem o filtro rápido "Material de campo a conferir" (`/ordens?material=conferir`).
5. Material não conferido **não entra em fatura nenhuma**.

## A prévia na medição

A medição mostra a seção **Materiais de campo**:

- os materiais que ela cobra, por OS, com quantidade × valor unitário = total, e o total de cada OS;
- quando o contrato é "Junto na fatura do mês" e a medição ainda está em rascunho, o aviso de quantos materiais do período ainda esperam a conferência e por isso ficaram de fora, com um link para conferir.

O material conferido depois que a medição do mês foi gerada vai para a medição do mês seguinte. Ele nunca se perde nem sai duas vezes. Se a medição for cancelada, o material volta para a próxima.

**Faturamento automático:** quando a medição que a rotina gera leva material de campo, a rotina **não aprova nem envia sozinha**, mesmo com "Aprovação automática". Ela fica com a pendência "A medição leva material de campo: confira os materiais na medição e envie (ou aprove) para a rotina seguir." Depois que alguém envia ou aprova, a rotina segue de onde parou. A medição sem material segue como sempre.

## Como nunca sai cobrado duas vezes

- **A linha da fatura guarda o item:** cada linha de material guarda o item da OS que cobra (`medicao_itens.os_item_id`). Só entra material que não está numa fatura viva, e dentro da transação os itens são trancados e conferidos de novo.
- **Consolidação:** no contrato que escolheu uma opção, a consolidação dos serviços da OS ("Consolidados na fatura do mês") não leva mais o material de campo, porque ele tem caminho próprio. No contrato "Como antes", a consolidação leva o material conferido como produto, a mesma linha da OS faturada solta.
- **OS cancelada:** fica fora da fatura.

## O banco (🔵)

`prisma/sql/2027-03-03_pj42_materiais_campo_contrato.sql` só acrescenta e pode rodar mais de uma vez:

- tipo `MateriaisCampoContrato` (`JUNTO_FATURA`, `A_PARTE`, `INCLUSO`);
- `contratos.materiais_campo` (nula = como antes) e `contratos.materiais_campo_desde`;
- `medicao_itens.os_item_id`, com índice e chave para `os_itens_orcamento` (`ON DELETE SET NULL`).

Nenhuma linha existente muda e nada é apagado.

## Onde está no código

- **Regras puras:** `lib/contratos/materiais-campo.ts`.
- **Banco:** `lib/contratos/materiais-campo-server.ts`:
  - material conferido do contrato e da OS;
  - fatura à parte;
  - trava;
  - sino;
  - prévia.
- **Medição mensal:** `lib/faturamento/medicao-contrato-server.ts`.
- **Rotina:** `lib/faturamento/rotina-contratos-server.ts`.
- **Regra da OS:** `lib/os/materiais-server.ts` › `regraDaOs`.
- **Rotas:**
  - `POST /api/ordens/[id]/materiais-campo/faturar` (Financeiro › Medições, "Ver só os próprios", prestação de contas do material e pedido do cliente: as mesmas travas do "Faturar" da OS);
  - `/api/contratos` (o campo novo).
- **Telas:**
  - formulário do contrato;
  - `components/os/materiais-do-contrato.tsx`;
  - `components/medicao/materiais-campo-medicao.tsx`;
  - lista de OS;
  - sino;
  - Painel de Pendências.
