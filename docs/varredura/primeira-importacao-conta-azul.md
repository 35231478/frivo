# Primeira importação de quem vem do Conta Azul (30/12/2026)

Ensaio com uma empresa fictícia inteira, na base local de teste, pelas telas e rotas reais. Nada rodou no banco de
produção, e nenhum arquivo de verdade foi usado. Prints em `prints/primeira-importacao/` (1440 e 390).

A base sai de `tests/unit/apoio/base-conta-azul.ts`, em dois tamanhos. Tem contas bancárias com saldo, categorias,
centros de custo, clientes, fornecedores e dois anos de lançamentos: recorrentes, parcelados, pagos, pagos em parte,
vencidos, em aberto e cancelados. O ensaio é o teste `primeira-importacao-pg`, com 997 lançamentos; `TAMANHO=9` roda com
8.097.

## O que foi conferido

| Passo | Resultado, com 997 lançamentos |
|---|---|
| Cadastros | entram; a mesma planilha de novo não cria nada |
| Totais da prévia contra a planilha | iguais, em quantidade e em centavos, nos dois lados |
| Conferência da mudança | a receber, a pagar e vencidos iguais à planilha |
| Linha com erro | a planilha inteira espera; nada entra pela metade |
| Corrigida na "Planilha com os erros" | entra inteira, com os mesmos totais |
| Enviar de novo, a original e a corrigida | nenhuma conta criada |
| Saldo das contas bancárias | igual antes e depois de importar as contas pagas |
| E-mail ao cliente | nenhum na importação; a régua não cobra conta paga |
| Desfazer | tira tudo, o saldo volta igual, e a planilha entra de novo |

## O que falhava e foi corrigido

### P-1. A parcela paga em parte entrava em dobro
- **Reproduzir:** importar uma parcela de R$ 1.000,00 com R$ 400,00 em aberto; pagar o resto no Conta Azul, tirar o
  relatório de novo e importar. O Frivo criava outra conta, de R$ 1.000,00.
- **Correção:** o valor inteiro da parcela fica no histórico da conta, e a parcela é reconhecida por ele.

### P-2. A conta adiada no Frivo entrava em dobro
- **Reproduzir:** importar, mudar o vencimento no Frivo e enviar a planilha de novo.
- **Correção:** a conta também é reconhecida pelo vencimento original.

### P-3. A conta paga depois ficava calada em aberto
- **Reproduzir:** importar em aberto, receber no Conta Azul e enviar o relatório novo. A linha ficava de fora como "Já
  lançada", sem dizer que a baixa faltava no Frivo.
- **Correção:** a linha avisa e informa a conta em que falta registrar a baixa, ou a diferença.

### P-4. A conta mudada ou cancelada no Frivo voltava sem aviso
- **Correção:** a linha nova parecida com uma conta do Frivo avisa qual é. A igual a uma conta cancelada ou excluída
  também avisa.

### P-5. Duas contas iguais no mesmo dia: a mensagem levava a perder uma
- **Reproduzir:** duas tarifas de mesmo valor no mesmo dia. O erro pedia para apagar uma das duas.
- **Correção:** as duas entram, com aviso (D-71, no fim deste documento).

### P-6. Parcela paga sem data entrava em aberto
- **Reproduzir:** planilha com a situação "Quitado", sem a data e sem o valor em aberto.
- **Correção:** é erro na linha. A paga em parte, sem a coluna do que falta, entra com aviso.

### P-7. Conta paga antiga mudava o saldo da conta sem saldo inicial
- **Reproduzir:** contas pagas ligadas a uma conta cadastrada sem a data do saldo.
- **Correção:** a conferência avisa antes de importar. Informar o saldo e a data, antes ou depois, acerta o saldo.

### P-8. A planilha de erros grande não voltava
- **Reproduzir:** 4.500 linhas com um erro; baixar a "Planilha com os erros" e enviar de volta sem passar pelo Excel. O
  arquivo saía com mais de 5 MB, e o Frivo recusava pelo tamanho.
- **Correção:** a planilha grande sai comprimida, com menos de um décimo do tamanho.

## Tempo

| O quê | Tempo |
|---|---|
| Importar 994 contas, 593 já pagas, banco na mesma máquina | 15 s |
| O mesmo, com 2 ms de rede até o banco | 45 s |
| Importar 4.500 contas, banco na mesma máquina | 62 s |
| Desfazer 4.500 contas | 1 min 40 s, em partes de 30 s |

Pela medida com a rede, 5 mil linhas levariam perto de 4 minutos, e a gravação para em 4 minutos e meio. Passou disso,
nada entra e a tela pede para dividir. Por isso o roteiro pede até 2 mil linhas por planilha.

## Limites conhecidos
- A planilha imita o relatório do Conta Azul. O primeiro arquivo real deve ir só até a prévia, antes do dia.
- A linha que ganhou um código de referência depois de importada sem ele entra como nova, com o aviso de parecida.
- A conta em aberto que já teve lembrete da régua não sai no desfazer, porque o cliente recebeu o e-mail.
- A repetição mensal não vem na planilha: entram os lançamentos, e a repetição se recria no Frivo.

## D-71: contas iguais na mesma planilha

Decidida como recomendado: as iguais entram com aviso, e no reenvio entra só a que faltar.

| Planilha | Prévia | Gravação |
|---|---|---|
| Duas iguais, nada no Frivo | as duas entram; a segunda avisa "Igual à linha 2: entra também" | 2 |
| A mesma de novo | as duas de fora, cada uma com o número da sua conta | 0 |
| A mesma com uma a mais | só a terceira entra, com o número da que já está lançada | 1 |

- **Como não dobra:** cada conta do Frivo responde por uma linha da planilha, no máximo. A ordem das linhas não muda o
  resultado. O sorteio de 1.500 casos é conferido contra a busca de todas as combinações.
- **Clique duplo ou dois usuários:** a gravação relê as contas com a trava da importação. A que apareceu depois da
  conferência barra a planilha, e nada entra.
- **Uma paga e outra em aberto:** a linha paga fica com a conta paga. O aviso de baixa vai para a conta certa.
- **Mesmo código de referência:** com tudo igual, entra com aviso. Com descrição ou valor diferente, continua erro.
- **Limite:** a conferência é por arquivo. Se as duas iguais vierem em arquivos separados, a segunda fica de fora como já
  lançada. Para lançar, basta um código de referência na linha.

**Achado na conferência: o clique repetido pulava a conferência.** "Importar" aparece no lugar do "Continuar". Clicar
mais de uma vez em "Continuar" gravava a planilha sem mostrar os avisos. Agora o clique que sobra não importa: é preciso
ficar 1 segundo sem clicar.

Prova: `tests/unit/contas-iguais-pg.test.ts` (PostgreSQL), `tests/unit/contas-iguais.test.ts` e o ensaio completo em
`tests/unit/primeira-importacao-pg.test.ts`. Prints em `docs/varredura/prints/contas-iguais/`.
