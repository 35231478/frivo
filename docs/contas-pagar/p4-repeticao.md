# P4. Repetição no módulo comum, sempre com fim

Quinto PR da fase 2 (`proposta.md`, seções 1.5 e 1.6). Liga a despesa na peça que o PR 4 do contas a receber
entregou (#701): o módulo comum `lib/financeiro/recorrencia.ts` e o bloco `components/financeiro/lancamento/bloco-repeticao.tsx`.
A Nova despesa repete igual à Nova receita. O término segue a pergunta 1: **sempre com fim, de 2 a 120 ocorrências**.

Depende do #701. Ordem de merge: #697 (P1), #699 (P2), #698 (rateio do receber), #700 (P3), #701 (repetir do
receber), este.

## O que muda na tela

| Onde | Agora |
|---|---|
| Nova despesa | A chave "Repetir lançamento?" logo acima de Condição de pagamento, a mesma da receita |
| Configurações de repetição | O seletor comum: as usadas por último, os atalhos com fim e o Personalizar (a cada N dias, semanas, meses ou anos; de 2 a 120 ocorrências). Abre em Mensal 12 vezes |
| Cobrar sempre no | Por mês e por ano, o dia do vencimento, como na receita |
| Prévia | "Recorrências previstas (N)", recolhida, com o "n/N" de cada uma |
| Salvar | A regra e todas as contas nascem de uma vez, na mesma transação. Aviso "12 despesas criadas." |
| Com rateio | Cada ocorrência leva as linhas; a categoria e o centro são os da maior |
| Código de referência | A regra guarda o código e cada ocorrência repete |
| Linha digitável | Sai quando repete: o boleto é de uma conta só |
| Lista | O resumo começa com o número no conjunto, "5/12", como nas parcelas |
| Editar "esta e as próximas" | Numa regra antiga sem fim, pede "Termina após N ocorrências, contando esta" |
| Repetir esta conta (Editar e conta avulsa) | Só atalhos com fim e "Termina após N ocorrências"; saem "Sem data para terminar" e "Até um mês" |

## Regras do servidor

- `POST /api/contas-pagar` aceita `repeticao` (o mesmo corpo da receita: unidade, passo, ocorrências, dia e 1º
  vencimento). Não se combina com parcelas. Fora de 2 a 120: "Término: de 2 a 120 ocorrências.".
- `criarRepeticaoPagar` (`lib/financeiro/conta-pagar-recorrencia-server.ts`) grava a regra em
  `contas_pagar_recorrencias` (frequência, passo e 1º vencimento novos; por mês e ano também o passo em meses, o
  início e o número de ocorrências) e cada conta com `recorrencia_numero` 1 a N, o vencimento e a competência dela.
  Por mês e por ano a conta guarda também a competência (`ref_ano`, `ref_mes`): pausar, encerrar e "esta e as
  próximas" funcionam como antes. Por dia e por semana, a ordem é o número.
- O índice único (regra, número) trava a conta em dobro. As contas de antes ficam sem número: a lista calcula pela
  competência.
- A regra nova não gera nada depois (o cron pula): nasceu inteira.
- "Esta e as próximas" numa regra com número de ocorrências: a regra passa a valer da conta editada e o número
  desconta as de antes. O fim não anda.
- Mudar o valor de uma ocorrência com rateio redistribui as linhas, como no P3.
- "Repetir esta conta" numa conta com rateio leva o rateio para a regra.

## As regras sem fim que já existem

- Continuam como estão: o cron segue abrindo as delas, no horizonte de 12 meses. Nenhum UPDATE.
- Ao editar uma delas no "esta e as próximas", a tela pede o término. Gravado, nasce o que falta até o fim e as
  contas em aberto depois do fim são canceladas.
- `scripts/financeiro/recorrencias-sem-fim.ts`, só leitura, conta por empresa as regras sem fim ativas e as contas
  que cada uma já abriu. O resultado vai para o Edione. Quando não sobrar nenhuma, o passo do cron sai num PR próprio.

```
DATABASE_URL=… npx vite-node --config vitest.config.ts scripts/financeiro/recorrencias-sem-fim.ts
```

## O que fica para depois

- **Colaborador (salário, pró-labore) como grupo no seletor de fornecedor**, **Valor a confirmar** e **o Editar no
  formulário comum**: entram com a lista (P6), que mexe no Editar. Até lá, a despesa de colaborador repetida sai
  pelo "Repetir esta conta" da conta já lançada.

## Banco

`prisma/sql/2027-05-22_repeticao_contas_pagar.sql`, só aditivo:

- `contas_pagar_recorrencias`: `rateio` JSONB, `codigo_referencia` VARCHAR(60), `frequencia` TEXT, `passo` INTEGER e
  `primeiro_vencimento` DATE;
- `contas_pagar`: `recorrencia_numero` INTEGER e o único (`recorrencia_id`, `recorrencia_numero`);
- nenhum INSERT, nenhum UPDATE.

Rodar antes do merge, depois dos SQL do P1, do P3 e do PR 4 do receber.

## Testes

- `nova-despesa-pg` (PostgreSQL real): a regra e as 12 contas de uma vez, numeradas, com competência e código; por
  semana; fora de 2 a 120 e com parcelas, 400 e nada gravado; com rateio.
- `conta-pagar-recorrencia-pg`: o "5/12", rateio e código na regra, a regra antiga sem fim e o término pedido no
  "esta e as próximas".
- `sql-repeticao-contas-pagar`: o SQL rodando três vezes, comparado com o Prisma.
- `nova-despesa-ui`, `repetir-lancamento-ui`, `conta-pagar-recorrentes-telas`, `conta-pagar-recorrentes-ui`.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p4-depois-repetir-{1366,390}.png` | Nova despesa com Repetir ligado: o seletor comum e a prévia |
| `prints/p4-depois-personalizar-{1366,390}.png` | Personalizar do bloco comum |
| `prints/p4-depois-lista-{1366,390}.png` | A lista com o "N/12" das ocorrências |
