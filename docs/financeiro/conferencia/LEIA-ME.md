# Conferência contra o Conta Azul, refeita por um robô

O robô abre cada tela do Frivo, clica como a pessoa e confere, uma a uma, as linhas de `../diferencas-conta-azul.csv`.
Serve para saber em minutos se algo já corrigido voltou atrás. Só roda em banco e servidor locais, com dados fictícios.

## Rodar

1. Banco novo, dados fictícios, compilação e servidor (porta 3300; precisa do PostgreSQL local, com usuário que cria banco, e de `npm ci`).
   O banco `frivo_conferencia` é apagado e refeito a cada preparo; para refazer só ele, `preparar.sh --banco`:

   ```bash
   bash docs/financeiro/conferencia/preparar.sh
   ```

2. Em outro terminal, a conferência:

   ```bash
   npm run conferencia
   ```

Só uma tela: `npm run conferencia -- contas-a-receber`. Só algumas linhas: `npm run conferencia -- --linhas 1,2,313`.
Uma tela leva de segundos a poucos minutos; a rodada inteira, cerca de 40 minutos. Entre uma rodada inteira e outra, refaça o banco.
A tabela com a data e o resultado: `npm run conferencia -- --resultado docs/financeiro/conferencia/resultado.csv`.

## Ler a saída

| Marca | O que quer dizer |
|---|---|
| `✗ 12 tela: …` | A linha 12 não confere. O texto diz o que a tela mostra no lugar. |
| `~ tela 1440: …` | O retrato mudou: bloco, coluna, botão, menu, clique, parte presa ao rolar ou estado ao voltar. |
| `✓ 12 …` | Uma linha marcada como aberta já confere: tire o campo `aberta`. |

O robô termina com erro quando há `✗` ou `~`.

Na tabela: `igual`, `diferente`, `aberta` (falta fazer, com o motivo), `decisão` (o Edione decidiu diferente do Conta Azul e a tela
segue a decisão) e `fora do robô` (depende de serviço de fora; não foi conferida na tela).

## Quando a mudança é de propósito

- Retrato: olhe a tela contra a régua (`../regua-das-telas.md`) e aceite com `npm run conferencia -- <tela> --gravar`.
- Linha: ajuste a conferência em `telas/`, e a linha da tabela de diferenças junto.

## Onde está cada coisa

| Arquivo | O que é |
|---|---|
| `telas/*.mjs` | As telas: rota, retrato e a conferência de cada linha. |
| `retratos/*.json` | O retrato aceito de cada tela, em 1440 e 390. |
| `sementes/*.ts` | Os dados fictícios que as telas precisam, além da empresa de demonstração. |
| `resultado.csv` | A última conferência: a data e o resultado de cada linha. |
| `robo.mjs`, `tela.mjs`, `retrato.mjs` | O robô. |

`tests/unit/conferencia-robo.test.ts` reprova linha da tabela sem conferência no robô.
