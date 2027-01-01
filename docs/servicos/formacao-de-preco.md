# Formação de preço do serviço

Seção do cadastro do serviço, para uma unidade dele. Regras em `lib/servicos/formacao-preco.ts`.

```
custo = hora da equipe + materiais inclusos + deslocamento
preço sugerido = custo ÷ (1 − margem − impostos)
```

| Parte | Conta | De onde vem |
|---|---|---|
| Hora da equipe | tempo × pessoas × custo da hora | serviço; custo da hora informado ou média do Custo de pessoal |
| Materiais inclusos | custo × quantidade | custo médio do estoque; sem ele, última nota; sem os dois, Custo informado |
| Deslocamento | visitas × (fixo + km × custo por km) | Configurações › Orçamentos e propostas › Formação de preço |
| Impostos e margem | % do preço | a mesma tela |

## Regras

- Falta um custo: o preço fica em branco, com a lista do que falta. Nenhum valor de mercado entra.
- Margem zero conta como não informada. Zero em custo por visita é resposta: a empresa não tem esse custo.
- Impostos em zero não travam o preço (há empresa sem imposto sobre a venda): a conta avisa que ficaram fora.
- O Valor de venda só muda com Usar preço sugerido e Salvar.
- A conta usa o material de uma unidade, o do cadastro. A quantidade vendida multiplica só na linha do orçamento e da OS.
- Peça cobrada à parte fica fora da conta.
- Visitas em branco = 1. Quatro unidades por visita = 0,25. Zero tira o deslocamento.
- Só quem vê custo de compra vê a conta. O servidor também não manda nem grava o Custo informado sem essa permissão.
- O Custo informado não entra em valor do estoque, custo da OS nem margem dos relatórios.

SQL: `prisma/sql/2027-07-26_formacao_de_preco.sql`, 4 colunas vazias. Depende de `2027-07-25_biblioteca_climatizacao.sql`.
