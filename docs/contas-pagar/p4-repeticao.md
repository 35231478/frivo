# P4. Repetição no módulo comum, sempre com fim

Quinto PR da fase 2 (`proposta.md`, seções 1.5 e 1.6). A repetição passa a ser do módulo comum
`lib/financeiro/recorrencia.ts`, que nasceu de `conta-pagar-recorrencia.ts`: as regras puras (datas, atalhos,
prévia, editar com alcance, validação) servem a despesa e a receita. O arquivo da despesa só reexporta e acrescenta
as mensagens dela. O término segue a pergunta 1: **igual à receita, sempre com fim**.

## O que muda na tela

| Onde | Agora |
|---|---|
| Configurações de repetição | Só atalhos com fim: Mensal 12, 24 e 36 vezes, Trimestral 4 vezes, Semestral 2 vezes, Anual 5 vezes. Abre em Mensal 12 vezes |
| Personalizar | "Repetir a cada N meses" e "Termina após N ocorrências", até 120. Saem "Sem data para terminar" e "Até um mês" |
| Salvar | As contas nascem todas de uma vez, na mesma transação da regra. A prévia mostra todas |
| Nova despesa com rateio | Repetir com o rateio ligado passa: cada ocorrência leva as linhas, e a categoria e o centro são os da maior |
| Código de referência | A regra guarda o código e cada ocorrência repete |
| Fornecedor | Opcional também na repetição, como na Nova despesa (pergunta 4) |
| Lista | O resumo começa com o número no conjunto, "5/12 - Aluguel do galpão — mar/2027", como nas parcelas |
| Editar "esta e as próximas" | Numa regra antiga sem fim, pede "Termina após N ocorrências, contando esta" |

## Regras do servidor

- Regra nova (criar, Nova despesa, "Repetir esta conta"): termina após 1 a 120 ocorrências; sem o número, ou por
  data, é recusada com "Termina após: de 1 a 120 ocorrências.".
- Cada ocorrência grava o número dela (`recorrencia_numero`), 1 a N. O índice único (regra, número) trava a
  repetição do número. As contas de antes ficam sem número: a lista calcula pela competência.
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

- **Colaborador como grupo no seletor de fornecedor** e **o Editar no formulário comum**: seguem com o rádio e o
  formulário de hoje. Entram com a lista (P6), que mexe no Editar.

## Banco

`prisma/sql/2027-05-22_repeticao_contas_pagar.sql`, só aditivo:

- `contas_pagar_recorrencias`: `rateio` JSONB e `codigo_referencia` VARCHAR(60);
- `contas_pagar`: `recorrencia_numero` INTEGER e o único (`recorrencia_id`, `recorrencia_numero`);
- nenhum INSERT, nenhum UPDATE.

Rodar antes do merge, depois dos SQL do P1 e do P3.

## Testes

- `conta-pagar-recorrencia-pg` (PostgreSQL real): nasce tudo de uma vez e numerado, o "5/12", rateio e código na
  repetição, a regra antiga sem fim e o término pedido no "esta e as próximas".
- `sql-repeticao-contas-pagar`: o SQL rodando três vezes, comparado com o Prisma.
- `conta-pagar-recorrentes-telas`, `conta-pagar-recorrentes-ui`, `nova-despesa-ui`: atalhos e Personalizar com fim.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p4-depois-repetir-{1366,390}.png` | Nova despesa com Repetir ligado: os atalhos com fim e a prévia |
| `prints/p4-depois-personalizar-{1366,390}.png` | Personalizar: só "Termina após N ocorrências" |
| `prints/p4-depois-lista-{1366,390}.png` | A lista com o "N/12" das ocorrências |
