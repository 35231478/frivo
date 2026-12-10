# P9. Colaborador no seletor e Editar no formulário comum

Décimo PR da fase 2 (`proposta.md`, o que ficou do P1, P4 e P6 para depois do P8). Entram o colaborador no seletor de
fornecedor da Nova despesa e o Editar da despesa no mesmo formulário da Nova, como no Conta Azul. Também entra o Valor a
confirmar na repetição. Sem SQL: `tecnico_id` e `valor_estimado` já existem nas tabelas do contas a pagar.

## O que muda na tela

| Peça | Antes | Agora |
|---|---|---|
| Fornecedor da Nova despesa | Só os fornecedores | Os fornecedores e, no fim, o grupo **Colaboradores** (salário, pró-labore, adiantamento) |
| Valor a confirmar | Só na tela antiga de regras | Caixa dentro da repetição: cada conta nasce com o valor previsto e marcada a confirmar |
| Editar despesa | Formulário antigo, à parte | **O formulário da Nova despesa**, aberto com a conta: sem parcelamento, sem Repetir, um botão Salvar |
| Conta de uma repetição | Alcance no formulário antigo | O mesmo alcance (só esta, ou esta e as próximas) no alto do formulário; sem rateio nela |
| Conta da nota, do reembolso, da comissão | Fornecedor editável | O seletor fica parado, com o motivo embaixo |
| Anexo no Editar | Aba à parte | A aba Anexo do formulário, gravando na hora |
| Previsão de pagamento e boleto | No formulário antigo | Abaixo da forma de pagamento, conferidos antes de enviar |

## Regras

- **Colaborador.** O valor do seletor é `colaborador:<id>`. Na gravação vira `tecnicoId`, com `fornecedorId` vazio, e
  o nome do colaborador fica como favorecido. Fornecedor e colaborador juntos são recusados. Colaborador novo precisa
  estar ativo e ser da empresa; o da conta, mesmo inativo, fica na lista com "(inativo)". Com colaborador não há
  pedido de compra.
- **Contraparte travada.** A conta da nota de compra fica com o fornecedor da nota; a de reembolso (e a da despesa de
  campo) e a da comissão ficam com o colaborador delas. A tela não manda a contraparte e a rota recusa a troca com 409.
  O resto da conta muda normalmente.
- **Obra.** Só com o módulo Projetos e a permissão de ver obras, e só na conta lançada à mão. A da nota, a do
  reembolso e a do colaborador não levam obra.
- **Conta antiga.** O que já faltava (competência, categoria, vencimento) não trava o Salvar. O fornecedor em texto que
  não casou com um cadastro aparece com o aviso "Sem cadastro: escolha o fornecedor"; sem escolha, ele não muda.
- **Rateio.** Pode ligar, mudar ou desligar no Editar (desligar manda `rateio: null`). Na conta de uma repetição, o
  rateio é da regra e não aparece.

## Código

- `components/financeiro/lancamento/editar-despesa.tsx`: o Editar, montado no `FormLancamento` com `edicao` e encaixes.
- `components/financeiro/lancamento/form-lancamento.tsx`: o modo edição (PUT, um Salvar, sem parcelamento e Repetir).
- `components/cadastros/seletor-cadastro.tsx`: `adicionais` (o grupo Colaboradores).
- `lib/financeiro/lancamento.ts`: `contraparteDaDespesa`, `contraparteDaConta`, `opcoesColaboradores`,
  `aceitaObraNoEditar`, `motivoContraparteTravada`.
- `app/api/contas-pagar` (POST e PUT): `tecnicoId`, `valorEstimado` e a trava.
- Saiu `components/financeiro/conta-pagar-form.tsx`, que não tinha mais uso.

## Testes

- `editar-despesa-ui` (DOM): o grupo Colaboradores, o Valor a confirmar, o Editar com PUT e aviso, o alcance, a
  contraparte travada, a conta antiga, o rateio, a obra, o boleto e o anexo.
- `editar-despesa-pg` (rotas e PostgreSQL reais): colaborador na Nova e no Editar, os dois juntos, outra empresa,
  inativo, Valor a confirmar na regra e nas contas, a trava com 409.
- Os testes do formulário antigo foram para a Nova despesa e o Editar (`conta-pagar-recorrentes-ui`,
  `projetos-custo-real-ui`, `estoque-e21-ui`, `padronizacao-leva8a`).
