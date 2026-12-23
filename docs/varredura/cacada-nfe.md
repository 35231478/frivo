# Caçada de defeitos: NF-e de produto (22/12/2026)

Varredura da NF-e de produto, que entrou no master até o PR7: emissão, reenvio, cancelamento, carta de correção, central
e exportação. Os testes rodam em PostgreSQL real (`frivo_teste`), com o PlugNotas falso; cada teste novo falha no master
e passa neste ramo. O PlugNotas de produção não foi tocado.

## Corrigidos

### N-1. Orçamento e receita emitiam duas notas com os mesmos produtos
- **Reproduzir:**
  1. Aprove um orçamento com produtos e gere a receita dele.
  2. Emita a NF-e pela receita: ela leva os produtos do orçamento.
  3. Abra o orçamento › Cobrança: o "Emitir NF-e" continua lá. Emita: sai a segunda nota, com os mesmos produtos.
- **Causa:** a nota do orçamento era procurada só com `origem: "ORCAMENTO"`, e a da receita só pelo `contaReceberId`.
- **Correção:** `filtroDaOrigem` (`lib/nfe/emissao-nfe-server.ts`):
  - O orçamento é ocupado por qualquer nota ligada a ele.
  - A receita que leva os produtos do orçamento é ocupada pela nota do orçamento.
  - A lista de notas da origem segue a mesma regra, e o orçamento passa a mostrar a nota que saiu pela receita.
- **Teste:** `nfe-emissao-pg` › "N-1…" (falhava: 201 em vez de 409).

### N-2. Duas emissões juntas gastavam dois números; dois reenvios juntos mandavam duas vezes
- **Reproduzir:** dois `POST /api/fiscal/nfe` com a mesma origem no mesmo instante (duas abas, ou o lote e a avulsa). Saíam as notas 7 e 8 para a mesma receita.
- **Correção:**
  - Dentro da transação da emissão, a origem é travada (`FOR UPDATE`; sempre o orçamento antes da receita, para não travar em cruz) e a conferência é refeita.
  - O "Enviar de novo" só pega a nota com `updateMany` condicionado a `REJEITADO`.
- **Teste:** `nfe-emissao-pg` › "N-2…" (falhava: `[201, 201]`).

### N-3. A NF-e saía pela API com o módulo Financeiro desligado
- **Reproduzir:** desligue o módulo Financeiro. Com Financeiro › Emitir NF-e, `POST /api/fiscal/nfe` emitia (a página e o botão do orçamento já escondiam).
- **Causa:** a permissão `emitirNfe` não pertencia a nenhum módulo, então `exigirPermissao` não conferia o módulo.
- **Correção:** `emitirNfe` entra nas permissões do módulo Financeiro (`lib/modulos/catalogo.ts`), como o botão do orçamento já conferia. Desligado, as rotas respondem 403 e a caixa some da matriz de perfis.
- **Teste:** `nfe-emissao-pg` › "N-3…" (falhava: 201).

### N-4. O prazo de cancelamento passava até 11 horas do real
- **Reproduzir:**
  1. Uma nota é autorizada às 01:00 de 22/12.
  2. O PlugNotas responde só a data ("22/12/2026"), e `autorizadaEm` ficava ao meio-dia.
  3. "Cancelar" ficava liberado até as 12:00 de 23/12, e a SEFAZ recusava.
- **Correção:** `instanteDaAutorizacao` (`lib/nfe/nota-nfe.ts`):
  - Com a hora, vale a hora de Brasília.
  - Só com a data, vale o instante da consulta quando é do mesmo dia (ela vem logo depois da autorização).
  - Senão, vale o início do dia, que nunca passa do prazo.
- **Teste:** `nfe-nota` › "N-4…" (falhava: 15:00Z).

### N-5. A nota em transmissão ficava parada na central
- **Reproduzir:** emita um lote e feche o diálogo antes de 32 s. Na central, as notas seguem "Em transmissão" para sempre, e o motivo de uma recusa nunca chega. O mesmo vale para cancelamento e carta de correção pendentes.
- **Correção:** item "Atualizar situação" no menu da nota em transmissão, ou com cancelamento ou carta pendentes. Ele pergunta ao PlugNotas pela rota que já existia (`GET /api/fiscal/nfe/{id}`) e recarrega a lista.
- **Teste:** `nfe-central-ui` › "N-5…" (falhava: o item não existia).
- **Prints:** `prints/cacada-nfe/{antes,depois}-menu-em-transmissao-{1440,390}.png` (dados fictícios da base de QA).

### N-6. No CSV, o número da nota saía com centavos
- **Reproduzir:** exporte o CSV da central com a nota 15. A coluna NF saía "15,00".
- **Correção:** só a coluna Valor leva os centavos.
- **Teste:** `nfe-emissao-pg` › "N-6…" (falhava: "7,00").
- **Prints:** sem tela (é o arquivo).

## Registrado, sem correção

- **D-xx: qual módulo manda na NF-e de produto.** A central (`/financeiro/notas-fiscais`) exige o módulo NFS-e. O botão do orçamento e agora a API exigem o Financeiro. Com o NFS-e desligado, a NF-e continua saindo pela receita e pelo orçamento, mas a central some.
  - Recomendação: um módulo próprio "NF-e de produto", ou deixar a central sob o Financeiro, com a aba NFS-e sob o NFS-e.
- **"Em aberto" da central:** lista só o orçamento APROVADO, mas a emissão aceita o CONVERTIDA também. Também lista o orçamento cuja nota está com falha, e o Emitir dele responde "envie de novo".
- **Cartões da central sem filtro de ambiente:** hoje só existe homologação. Quando a produção chegar, as duas vão se somar.
- **Arredondamento do item:** `Math.round(q × vu × 100) / 100` em ponto flutuante (3 × 1,005 dá 3,01).
- **Quem só tem Emitir NF-e não abre a central:** a página pede Financeiro › Fiscal, e as rotas aceitam Emitir NF-e.
