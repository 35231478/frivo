# 200 equipamentos de verdade: 12 lojas, OS, agenda, app, portal e PDF

Base de QA local: um cliente com 12 lojas e 200 equipamentos, uma OS com os 200, 180 atendidos, 720 fotos e 12 planos de PMOC.
Medido no build de produção local, em 1440 e 390.

## Primeiro lote: o que ficou ruim e o que mudou

| # | Onde | Antes | Depois |
|---|---|---|---|
| 1 | Relatório da OS em PDF | A impressão abria em 1,2 s e a maioria das fotos saía em branco | Espera todas as fotos e mostra "Carregando fotos: 120 de 360" |
| 2 | Impressão dos links públicos | Teto fixo de 20 s: numa rede lenta, as fotos do fim saíam em branco | O limite de 20 s conta desde a última foto que chegou |
| 3 | Relatório da OS e PDF | "Sala 01" doze vezes, sem dizer a loja | "Sala 01 · Loja 03", com as lojas em sequência |
| 4 | App: equipamentos da OS | Lista única com 200 linhas | Um grupo por loja, com "2 de 17"; abre só o da próxima máquina |
| 5 | App: próximo equipamento | Não dizia a loja | Diz a loja |
| 6 | App: pesquisa da OS | Não achava pela loja | Acha pela loja e abre todos os grupos |
| 7 | App: seletor de equipamento | Lista única | Os mesmos grupos por loja |
| 8 | OS: atendimento | 200 cartões de uma vez, sem a loja | 25 por vez, com pesquisa, contagem e loja |
| 9 | OS: Anexos | 720 fotos de uma vez | 24 fotos por vez |
| 10 | OS: Anexos | Foto sem o nome do equipamento | Nome do equipamento em cada foto |
| 11 | OS: Anexos | Pesquisa não achava "Loja 03 Sala 01" | Acha palavra por palavra |
| 12 | OS: Formulários | "Sala 01" sem a loja | Diz a loja |
| 13 | Portal: Equipamentos | 200 cartões de uma vez | 25 por vez, guardado no endereço da página |
| 14 | Portal: Documentos | 12 planos abertos, 7 a 11 telas | Uma linha por plano, com o que pede atenção à vista |
| 15 | Contrato | 12 cronogramas buscados ao abrir a tela | Buscado só quando o plano é aberto |
| 16 | Página da OS | 957 consultas ao banco por abertura, quatro por equipamento | 180 consultas, o mesmo de uma OS com 17 equipamentos (181) |
| 17 | OS: salvar a execução | O plano e a ocorrência eram lidos um equipamento por vez | Lidos de uma vez só |
| 18 | OS: aviso do que falta | Um texto de 175 KB com os 200 equipamentos | Os 4 primeiros e "e mais 196 equipamentos" |
| 19 | OS: Executar | 200 cartões e todas as pendências, sem a loja | 25 por vez, com a loja |
| 20 | Portal: Chamados, visitas programadas | A visita mais distante (nov/2027) vinha primeiro | A próxima visita vem primeiro |
| 21 | Portal: Chamados | 143 visitas de uma vez, 15 telas no celular | 25 por vez |

Com uma loja só, ou até 25 equipamentos, as telas continuam como eram.

## Medição

| Onde | Antes | Depois |
|---|---|---|
| Página da OS: consultas ao banco | 957 | 180 |
| Página da OS: resposta do servidor | 0,95 a 1,1 s | 0,32 a 0,36 s |
| OS, Anexos: imagens na tela | 720 | 70 |
| OS, Atendimento: elementos na tela | 7.584 | 3.546 |
| OS, Executar: elementos na tela | 2.789 | 1.051 |
| App, OS aberta: elementos na tela | 3.455 | 605 |
| Portal, Equipamentos: elementos na tela | 11.451 | 2.004 |
| Portal, visitas programadas: elementos na tela | 4.290 | 989 |
| Contrato: buscas ao abrir | 12 | 0 |
| Relatório da OS impresso: fotos em branco | 318 de 360 | 0 de 360 |
| Relatório da OS impresso: páginas | 68 | 59 |
| Relatório da OS impresso: espera até abrir a impressão | 3,5 s, com fotos faltando | 12 a 15 s, com todas |
| O mesmo em 4G ruim | Não medido com estas fotos | 48 s, com todas |

Sem mudança, já estavam bons: PDF do relatório pelo link público (360 fotos, 3,6 MB, 4 a 5 s), PDF mensal do PMOC com 201
equipamentos (0,25 s) e documento do PMOC (até 1 s).

## Conferido e sem defeito

Agenda, Linha do tempo, Mapa, lista de OS, cliente, equipamentos do escritório, lista de PMOC e documento do PMOC.

## Decisão para o Edione

**D-32.** A tela de Anexos da OS grande mostra "360/20" ao lado de "Até 20 anexos por OS", mas o sistema não trava em 20
(decisão anterior do Edione). O texto promete um limite que não existe. Recomendação: mostrar só a contagem, "Lista de
anexos (360)", e tirar a frase do limite. Nada mudou.

## Testes

- `tests/unit/lista-grande-200.test.ts`: regras (lotes, loja, pesquisa, ordem).
- `tests/unit/lista-grande-200-ui.test.ts`: telas (grupos do app, portal, contrato, impressão e relatório).
- `tests/unit/execucao-os-ui.test.ts`: Executar com 200 equipamentos em 12 lojas.

## Prints

Em `docs/varredura/prints/cobertura-operacional/`, com o começo `eq200-`, antes e depois, em 1440 e 390 (dados fictícios).
