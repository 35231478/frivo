# Um dia de quem vende, no celular e no computador

Doze casos do vendedor, em 390 × 844 (na rua) e 1440 × 900 (depois, no escritório). Empresa de demonstração, dados fictícios. Nenhuma
mensagem, e-mail ou boleto foi enviado: o WhatsApp abriu numa página simulada. "Antes" é a master `6880f31fb`; "depois", a master
`03548ef22` com os PRs do vendedor e o [#2118](https://github.com/35231478/frivo/pull/2118) juntos.

Perfil Vendas de fábrica. Cada caso começa no Início. "Telas" são as trocas de tela e as janelas abertas. Os segundos
incluem digitar, no ritmo de uma pessoa (0,8 s por toque e 0,06 s por letra). Foi uma medição de cada: diferença de 1 ou 2 segundos não quer dizer nada.

## No celular, 390

| Caso | Antes: toques, letras, telas, tempo | Depois |
|---|---|---|
| Cadastrar o cliente novo | 9 · 57 · 3 · 20 s | 9 · 57 · 3 · 20 s |
| Vistoria com fotos, medidas e carga térmica | Não havia ¹ | 16 · 25 · 8 · 42 s |
| Orçamento: três splits, tubulação por metro e mão de obra | 17 · 38 · 4 · 39 s | 18 · 27 · 6 · 37 s ² |
| Desconto de 5% e de 30% | 13 · 11 · 8 · 30 s | 11 · 11 · 8 · 27 s |
| Mandar pelo WhatsApp e saber que o cliente abriu | 16 · 16 · 11 · 37 s | 12 · 16 · 11 · 33 s |
| Mudar um item e ver a versão anterior | 11 · 9 · 5 · 23 s | 9 · 9 · 7 · 21 s |
| Aprovar e assinar na hora | 14 · 29 · 5 · 31 s | 11 · 29 · 6 · 28 s |
| Ver a OS do aprovado | 7 · 8 · 4 · 15 s | 5 · 8 · 4 · 12 s |
| Sem resposta há 7 e 15 dias | Só com filtro e leitura das datas | 3 · 0 · 1 · 10 s |
| Registrar a recusa | 8 · 8 · 5 · 18 s, sem motivo | 10 · 8 · 8 · 26 s, com o motivo e o relatório dos perdidos |
| Vendido no mês e comissão | 3 · 0 · 2 · 9 s | 0 · 0 · 0 · 1 s |
| Salvar sem sinal | 10 · 15 · 4 · 38 s, sem salvar ³ | 9 · 15 · 5 · 26 s, salvo sozinho |

## No computador, 1440

| Caso | Antes: toques, letras, telas, tempo | Depois |
|---|---|---|
| Cadastrar o cliente novo | 8 · 57 · 4 · 19 s | 8 · 57 · 3 · 19 s |
| Vistoria com fotos, medidas e carga térmica | Não havia ¹ | 15 · 25 · 4 · 41 s |
| Orçamento: três splits, tubulação por metro e mão de obra | 16 · 38 · 4 · 38 s | 17 · 27 · 5 · 36 s ² |
| Desconto de 5% e de 30% | 10 · 11 · 7 · 27 s | 10 · 11 · 9 · 27 s |
| Mandar pelo WhatsApp e saber que o cliente abriu | 10 · 16 · 10 · 32 s | 11 · 16 · 10 · 33 s |
| Mudar um item e ver a versão anterior | 8 · 9 · 7 · 20 s | 8 · 9 · 5 · 21 s |
| Aprovar e assinar na hora | 11 · 29 · 4 · 28 s | 10 · 29 · 5 · 28 s |
| Ver a OS do aprovado | 4 · 8 · 4 · 11 s | 4 · 8 · 4 · 12 s |
| Sem resposta há 7 e 15 dias | Só com filtro e leitura das datas | 3 · 0 · 1 · 10 s |
| Registrar a recusa | 5 · 8 · 4 · 15 s, sem motivo | 9 · 8 · 7 · 25 s, com o motivo e o relatório dos perdidos |
| Vendido no mês e comissão | 1 · 0 · 2 · 7 s | 0 · 0 · 0 · 1 s |
| Salvar sem sinal | 9 · 15 · 6 · 37 s, sem salvar ³ | 8 · 15 · 4 · 25 s, salvo sozinho |

¹ Não havia onde medir o ambiente: a vistoria era só do aplicativo do técnico.

² O orçamento de depois inclui a instalação, os metros a mais e a carga térmica, que o de antes não tinha.

³ Parava em "Sem conexão. Tente de novo.". A pessoa precisava voltar à tela e salvar. O tempo de antes
inclui recarregar a tela sem sinal; a volta dessa tela, no depois, foi conferida à parte.

## O que mudou

- **Medir ambiente**, dentro do orçamento: medidas, uso, fotos e tubulação de cada ambiente viram o aparelho, a instalação e os metros.
- **Sem sinal:** o salvar espera e sai sozinho quando o sinal volta. Os materiais do kit também esperam, para os metros a mais entrarem no preço.
- **Assinar agora:** o cliente assina no aparelho do vendedor. O histórico registra de quem é o aparelho.
- **Proposta aberta:** aviso no sino e no celular do vendedor, na hora.
- **Sem resposta há 7 e 15 dias:** atalho com a contagem na lista de orçamentos.
- **Recusa com motivo:** quem registra escolhe ou escreve o motivo. A Situação dos orçamentos soma os motivos, e o vendedor a abre.
- **Vendas do mês e comissão** no Início de quem vende.
- **Orçamentos** na barra de baixo do celular de quem vende.

## O que já estava bom

- A versão nova não perde a antiga: o histórico guarda o que mudou, com o valor de antes e o de depois.
- Aprovado com assinatura, a OS sai sozinha, sem digitar de novo.
- O orçamento em edição fica guardado no aparelho e volta ao abrir a tela.

## Comparação com o Field

| Tela | No Frivo | Diferença |
|---|---|---|
| Lista de orçamentos | Pesquisa, período, filtros, colunas, exportar e novo | A mais: totais por situação e os sem resposta. O Field tem o botão Atualizar |
| Orçamento aberto | Painel sobre a lista, com os dados do orçamento à esquerda e os do cliente à direita, e as abas Geral, Itens, Anexos e Histórico | A mais: Ordem de serviço e Cobrança |
| Orçamento vencido | Situação Vencido, com reabrir | O Field avisa no rodapé que não pode mais ser editado |

## Limites

- As fotos das medidas ficam na tela até salvar. Se a página for recarregada antes, os campos voltam e as fotos não.
- Sem sinal, a tela precisa já estar aberta: abrir um orçamento novo pede conexão. E a tela Sem conexão só aparece depois que o
  navegador guardou a cópia dela, segundos após a primeira entrada no sistema.
- A carga térmica é a da calculadora do site: 600 BTU/h por m² em quarto, com acréscimos por pessoa, aparelho, sol e último andar.

## Para decidir

- **Alçada de desconto.** Não existe: 30% passa como 5%, sem aviso. Recomendação: limite por perfil e aprovação de quem gerencia acima dele.
- **Virar contrato.** O perfil Vendas não converte a proposta em contrato nem gera a OS à mão. Recomendação: continuar com o escritório.
- **Nome do orçamento.** O automático começa pelo serviço. Recomendação: começar pelo ambiente ou pelo aparelho.
