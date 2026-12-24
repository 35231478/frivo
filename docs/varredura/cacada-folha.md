# Caçada de defeitos: Custo de pessoal (11ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Telas varridas: Custo de pessoal, ficha financeira do colaborador, Lançamentos do mês, Fechar e reabrir o mês, Lançar no financeiro, Configurar o lançamento, Encargos e Importar planilha, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| F1 | Diarista sem "Horas no mês" gravava 220 h, enquanto o campo vazio mostrava 80. O custo-hora saía a um terço do certo e entrava assim na margem por OS e no custo da obra | Ficha financeira › Diarista, R$ 200, 10 dias, horas em branco › Salvar. Custo-hora: R$ 9,09 | Grava dias × 8 h: R$ 25,00. Vale na planilha. Horas digitadas ficam, com a conta embaixo do campo |
| F2 | Fechar um mês passado incluía quem só foi admitido depois. A pessoa entrava no custo do mês e virava salário a pagar em Lançar no financeiro | Admissão em 07/12 › Fechar outro mês › novembro › Lançar no financeiro | Só entra quem já tinha sido admitido até o fim do mês |
| F3 | Fechar um mês passado deixava de fora quem trabalhou o mês todo e foi demitido em seguida: custo a menos e salário que não era lançado | Demissão em 04/12 › Fechar outro mês › novembro | Entra: a demissão é posterior ao mês |
| F4 | Refazer um mês em que ninguém trabalhava trocava a foto por nada | Fechar um mês anterior a todas as admissões | Recusa com o motivo; a foto que existe fica |
| F5 | Ficha de folha salva sem salário entrava com custo zero e sem aviso; quem só tinha bônus no mês entrava no total e não entrava em "Por função" | Salvar a ficha sem salário › Custo de pessoal | O aviso de pendentes lista a pessoa. O total é a soma dos grupos |
| F6 | Hora extra, bônus ou desconto em colaborador inativo era aceito e não contava em lugar nenhum | Ficha de um inativo › Lançamentos do mês › Lançar | A tela diz por que não entra e o servidor recusa |
| F7 | Lançar no mesmo instante em que outra pessoa fecha o mês: o lançamento ficava gravado e fora da foto | Quatro lançamentos e um fechamento juntos | Uma coisa por vez: ou entra na foto, ou é recusado |
| F8 | Sem conexão, a ficha mostrava "Failed to fetch", sem saída | Abrir a ficha com a rede desligada | "Sem conexão. Os dados financeiros não foram carregados." e Tentar de novo |
| F9 | "Fechar outro mês" sem conseguir ler os meses fechados tratava todos como abertos e trocava a foto antiga sem avisar | Falha na leitura dos meses fechados | O botão espera, com Tentar de novo |

Testes: `tests/unit/cacada-folha-pg.test.ts` (rotas reais no PostgreSQL) e `tests/unit/cacada-folha-ui.test.ts`.

## O que confere depois de publicar

- Diarista já cadastrado pode estar com 220 h gravadas. A ficha dele agora mostra a conta embaixo do campo ("10 dias × 8 h = 80 h"): apagar as horas e salvar acerta. A planilha importada de novo acerta sozinha.
- Mês passado já fechado não muda. Se alguém entrou ou saiu perto dele, "Refazer fechamento" tira a foto certa.

## Decisão do Edione

**D-42. Quem é demitido no meio do mês entra na folha daquele mês. Aprovado e feito.** Entra na foto com a marca "demitido
neste mês" e a hora extra lançada antes, e vem desmarcado em Lançar no financeiro, porque o acerto dele é pago na rescisão.
Hora extra com data depois da demissão é recusada. Mês já fechado só muda com "Refazer fechamento".

## Decisões para o Edione

- **Valor do mês de quem saiu.** Entra o salário cheio, como já acontece com quem é admitido no meio do mês. O proporcional aos dias mudaria os dois casos.
- **Guias e benefícios.** FGTS, INSS, vale-transporte e os outros benefícios são uma conta só da empresa, que continua somando a parte de quem saiu. A linha diz quantos demitidos tem. Tirar a parte dele é ajuste à mão, no lápis.
