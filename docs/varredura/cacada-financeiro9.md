# Caçada do financeiro, 9ª volta: o número digitado e o centavo do meio

Base: a branch da 8ª volta (`claude/cacada-financeiro8`). Sem SQL.

| Item | Gravidade | Onde | O que acontecia | Agora |
|---|---|---|---|---|
| F9-1 | Média | NF-e, compras, cotação, planilha da obra, material de campo, estoque, fatura | Quantidade quebrada × preço saía um centavo menor que no orçamento, em cerca de 1% dos itens | Uma conta só (`lib/arredondar.ts`) |
| F9-2 | Alta | Campos de valor e quantidade de várias telas | O mesmo texto valia números diferentes conforme a tela | Uma leitura só (`numeroDigitado`) |
| F9-3 | Alta | NF-e pela receita, quantidade | Digitar "2,5" gravava 25 | A vírgula fica |
| F9-4 | Média | Desconto da fatura, faturar parte, multa e juros, percentual da renegociação, prazo do modelo | Com o navegador em inglês, "12,5" virava 125 | Vale a vírgula e o ponto em qualquer navegador |

## F9-1

Como reproduzir: compre 55,3 m a R$ 1.391,85. O total certo é R$ 76.969,31; a compra mostrava R$ 76.969,30, e o orçamento do mesmo item, R$ 76.969,31.

A conta 55,3 × 1.391,85 dá 76.969,305, e o computador guarda 76.969,30499…, que arredonda para baixo. O orçamento já tratava isso; as outras telas, não. Na NF-e, a diferença fazia aparecer o aviso de que o total da nota é diferente do valor da receita. A cotação e a tela da Nova fatura ainda somavam as linhas sem arredondar cada uma: três linhas de 0,5 × R$ 0,67 davam R$ 1,01 na tela e R$ 1,02 na fatura gravada.

O mesmo erro existia em percentual: 370,00 × 0,65% dá 2,405 e saía 2,40. Corrigido na multa e nos juros sugeridos em Informar recebimento, na multa de rescisão do contrato, na regra da tabela de preço e no reajuste de preços. A retenção, o ISS e a comissão já faziam certo.

Teste: `arredondar.test.ts` compara com a conta em números inteiros e confere que orçamento, fatura, NF-e, devolução, compra, cotação, obra e estoque dão o mesmo total.

## F9-2

O ponto era lido de dois jeitos errados:

| Digitado | Virava | Onde |
|---|---|---|
| 150.50 | R$ 15.050,00 | Preço do serviço adicional da OS, reajuste de preços, preço da variação, salário da admissão, bônus do desempenho, BDI |
| 2.5 | 25 | Separação da OS, material de campo, devolução da NF-e |
| 1.500 | R$ 1,50 | Frete e preço ao receber a compra, resposta da cotação (também pelo link do fornecedor), despesa do técnico, custo por km e por visita |
| 1.500 | 1,5 | Contagem do estoque (na tela e pela planilha), transferência para o veículo |
| 5.000 | R$ 5,00 | Limite da regra de retenção na fonte: quase toda nota passaria a reter |

Como reproduzir: na OS com serviço adicional, clique em Cobrar e digite 150.50. O preço a cobrar ficava R$ 15.050,00.

Agora "1.500" é mil e quinhentos e "2,5" e "2.5" são dois e meio, em todas elas.

## F9-3

Como reproduzir: Contas a receber, abra uma receita, NF-e de produto, Emitir NF-e e digite 2,5 em Qtd. O campo ficava com 25.

O campo guardava só o número: "2," virava 2, a vírgula sumia e o 5 seguinte entrava colado. O campo novo (`components/ui/input-numero.tsx`) guarda o texto enquanto a pessoa digita.

## F9-4

Como reproduzir: com o navegador em inglês, abra Nova fatura e digite 12,5 em Desconto (%). O campo ficava com 125.

O campo de número do navegador segue o idioma dele, não o do Frivo: em inglês, a vírgula some. Em português, o desconto da fatura tinha o defeito contrário: 12.5 ficava 05. Agora são campos de texto com a leitura de F9-2.

Ficou de fora: o reajuste e a multa de rescisão do contrato, da sessão Contratos, que foi avisada, e o custo do veículo e a regra da tabela de preço, que só erram com o navegador em inglês.

Teste de F9-2, F9-3 e F9-4: `numero-digitado-ui.test.ts`.

## Conferido sem defeito

- 108 telas do financeiro e das configurações, em duas empresas, em 1440 e 390: sem erro de tela ou de console e sem rolagem para o lado.
- Listas paginadas: a ordem sempre desempata, nenhuma linha se repete nem some entre páginas.
- Consultas com limite de linhas: os totais somam tudo, e a tela avisa quando mostra só uma parte.
- Fechamento do mês e notas recebidas.
