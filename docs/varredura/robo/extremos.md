# Robô: dados extremos

Rodada **completo** de 2026-12-18 23:24 (UTC), 1 min. Gerado por `tests/robo/extremos.mjs`: não editar à mão.

Entradas que o usuário digita e ninguém testa: nome de 200 letras com acentos e emoji, valor zero, centavos e 99.999.999,99 no mesmo orçamento, valor negativo, 29/02 em ano bissexto e em ano comum, e o registro só com o obrigatório. Cada uma tem de ser aceita e voltar igual (API e tela) ou recusada com mensagem, nunca erro 500.

A lista com 1.000 linhas usa a empresa B: o robô importa 1.000 clientes pela importação de verdade e confere o total, a última página, a busca, a exportação e o tempo de cada tela (até 3 s). O que o robô cria na empresa de demonstração é excluído no fim.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| texto extremo | 5 | 4 | ROBO-05 |
| valores | 3 | 3 | — |
| datas | 2 | 1 | ROBO-04 |
| só o obrigatório | 1 | 1 | — |
| 1.000 linhas | 6 | 6 | — |

## Achados

| Código | Severidade | Grupo | Etapa | O que aconteceu |
|---|---|---|---|---|
| ROBO-05 | Baixa | texto extremo | nome com 5.000 letras | aceito sem limite (devia recusar com mensagem) |
| ROBO-04 | Baixa | datas | 29/02/2027 (não existe) | a API aceita calada e grava "2027-03-01" (a tela usa o seletor de data, que não deixa digitar) |

## Todas as verificações

### texto extremo

- ok · o nome volta igual pela API: acentos e emoji intactos
- ok · ficha em 1440: nome inteiro, sem rolagem lateral
- ok · ficha em 390: nome inteiro, sem rolagem lateral
- ok · lista em 390: a busca com acento acha, sem rolagem lateral
- falhou **ROBO-05** · nome com 5.000 letras: aceito sem limite (devia recusar com mensagem)

### valores

- ok · o total na API: R$ 100.000.000,02 exato
- ok · o total na ficha: "100.000.000,02" na tela
- ok · valor negativo: recusado com a mensagem no campo servicos.0.valorUnitario: "Valor não pode ser negativo"

### datas

- ok · 29/02/2028 volta igual: 2028-02-29
- falhou **ROBO-04** · 29/02/2027 (não existe): a API aceita calada e grava "2027-03-01" (a tela usa o seletor de data, que não deixa digitar)

### só o obrigatório

- ok · a ficha abre: sem valor vazado

### 1.000 linhas

- ok · importar 1.000 clientes: 0 criados, 1000 atualizados, 0 com erro, em 0.9 s
- ok · a lista mostra o total: 1001 clientes
- ok · tempo da lista: 0.3 s
- ok · a última página: página 21: 1 linha(s) em 0.3 s
- ok · a busca: achou em 0.4 s
- ok · a exportação: 1001 linha(s)

