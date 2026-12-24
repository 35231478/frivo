# PDFs do Frivo: um padrão só

Regra do Edione: aparência profissional, sem cara de IA nem de modelo pronto, sem página vazia, sem quebra de página ruim, sem cabeçalho cortado e sem coluna com abreviação bagunçada.

## O padrão

| Item | Regra |
|---|---|
| Folha | A4, margem de 1,5 cm |
| Cabeçalho | Logo e dados da empresa à esquerda; documento, número e emissão à direita; título no centro |
| Logo | Ocupa a altura do cabeçalho, com largura até o limite. A larga e a alta ficam legíveis |
| Letra | Inter. Corpo 12, tabela 11, título de seção 13 em negrito, total 16 |
| Título de seção | Nunca sozinho no pé da folha |
| Tabela | Nome da coluna por extenso; cabeçalho repetido em cada folha; a linha não parte (só a de mais de 900 letras) |
| Valores | À direita, com 2 casas; o R$ fica no nome da coluna |
| Total | Sempre na folha da última linha |
| Rodapé | Em toda folha: documento, empresa e CNPJ à esquerda; "Página X de Y" à direita |
| Data e moeda | 23/12/2026 e R$ 1.234,56 |

O que a norma exige no PMOC e no laudo não muda.

Os documentos que saem pela impressão do navegador usam `components/documento/estilo-documento.tsx` e `timbre-empresa.tsx`. Os que o servidor monta usam `lib/pdf/timbre.ts` e `lib/pdf/desenho.ts`.

## Como conferir

```bash
node tests/pdfs/gerar.mjs --saida /tmp/pdfs --imagens
```

Gera cada documento com dados fictícios em 7 arquivos: 1 item, 40 itens, nome e endereço muito longos, sem logo, logo larga, logo alta e texto de 3 páginas. Avisa folha vazia ou quase vazia, título no pé da folha, total separado da última linha, texto fora da folha e folha sem numeração.

```bash
node tests/pdfs/gerar.mjs --saida /tmp/pdfs --itens 1-75 --so medicao
```

Gera um arquivo por quantidade de itens e acha a quebra ruim que só aparece numa delas. O gerador não roda na CI.

## Documentos

| Documento | Como sai | Lote | Situação |
|---|---|---|---|
| Orçamento | Navegador | 1 | Pronto |
| Proposta de contrato | Navegador | 1 | Pronto |
| Medição | Navegador | 1 | Pronto |
| Fatura | Navegador | 1 | Pronto |
| Pedido de compra | Navegador | 1 | Pronto |
| Recibo de conta a receber | Navegador | 2 | Pronto |
| Recibo de conta a pagar | Navegador | 2 | Pronto |
| Proposta de licitação | Navegador | 2 | Pronto |
| Extrato, fluxo de caixa e competência | Navegador | 3 | Pronto |
| Contas a pagar e a receber (impressão da lista) | Navegador | 3 | Pronto |
| Documentos por modelo (ficha de EPI, termo, advertência, aditivo e outros) | Servidor | 4 | Pronto |
| Carta de reajuste | Servidor | 4 | Pronto |
| Relatório mensal do contrato | Servidor | 4 | Pronto |
| Relação de contas e relatórios em tabela | Servidor | 4 | Pronto |
| Cumprimento de prazos | Servidor | 4 | Pronto |
| Obra: termo de entrega | Servidor | 5 | Pronto |
| Obra: aditivo | Servidor | 5 | Pronto |
| Obra: boletim de medição | Servidor | 5 | Pronto |
| Obra: relatório | Servidor | 5 | Pronto |
| Obra: diário (parte do relatório e do boletim) | Servidor | 5 | Pronto |
| PMOC, com o laudo | Servidor | 6 | Pronto |
| Relatório mensal do PMOC | Servidor | 6 | Pronto |
| Ficha de admissão, com o contrato de trabalho | Servidor | 6 | Pronto |
| Ficha do cliente | Navegador | 8 | A fazer |
| Etiquetas de equipamento e de produto | Navegador | 8 | A fazer |
| Relatório da OS | Navegador e servidor | 7 | Depois do #1352 e do #1462 |
| Relatório da atividade | Navegador e servidor | 7 | Depois do #1352 e do #1462 |
| Relatórios anexos à medição | Navegador | 7 | Depois do #1352 e do #1462 |
| Boleto | Servidor | Fora | Formato do banco |
| DANFE | Servidor | Fora | Formato da Receita |

**Recibo de comissão:** não encontrei um documento com esse nome no sistema. O pagamento de comissão que vira conta a pagar usa o recibo de conta a pagar.

## Etiquetas

Etiqueta não leva cabeçalho nem página X de Y: o papel é recortado ou adesivo. O que vale é a posição na folha e o código legível.

| Etiqueta | Problema | Correção |
|---|---|---|
| Produto, folha adesiva de 14 e de 21 | A primeira folha saía 0,5 cm mais baixa que o papel adesivo e abria uma folha em branco depois dela | Todas as folhas começam no mesmo ponto; nenhuma em branco |
| Produto, código de barras | Números esticados; barras com até 9,2 cm de largura | Números na proporção certa; barras com até 5,6 cm, dentro da faixa do EAN-13 |
| Produto | O preço mudava de altura conforme o nome tinha uma ou duas linhas | Preço e barras no mesmo lugar em todas |
| QR Code | Nome longo e logo aumentavam a etiqueta além da conta da folha; logo larga passava da borda | Nome em até duas linhas; a conta usa os textos e a logo de verdade; logo dentro da etiqueta |
| QR Code e avulsas | O tamanho do papel ficava por conta da impressora | A4 em pé |
| QR Code | A prévia "em tamanho real" acompanhava a largura da tela | A prévia é a folha A4, com a margem |

## Lote 1

| Defeito | Antes | Depois |
|---|---|---|
| Total em folha separada dos itens, na medição (1 a 75 itens) | 12 de 75 | 0 |
| Total em folha separada dos itens, no orçamento (1 a 90 itens) | 11 de 90 | 0 |
| Última folha só com a linha do rodapé | Medição 6 de 75, pedido 5 de 75, orçamento 7 de 90, proposta 6 de 90 | 0 |
| Logo larga (6 para 1) | 2,1 × 0,4 cm | 4,2 × 0,7 cm |
| Colunas "Qtd", "Unitário" e "Total" | Diferentes em cada documento | Quantidade, Valor unitário (R$), Valor total (R$) |
| Medição e fatura | Outra tabela, outra letra, total em verde | Iguais ao orçamento |
| Pedido de compra | "Referente a:" partido e colunas em duas linhas | Uma linha |
| CEP e CNPJ do rodapé | Partiam no fim da linha | Inteiros |

Imagens das páginas em `docs/varredura/pdfs`, uma pasta por lote, com o nome do documento, o grupo de casos (`itens`, `longo`, `logo`) e `antes` ou `depois`.

## Lote 2

| Defeito | Antes | Depois |
|---|---|---|
| Última folha só com a assinatura, no recibo (1 a 75 recebimentos) | 21 de 75 | 0 |
| Última folha só com a assinatura, na proposta de licitação (1 a 75 itens) | 14 de 75 | 0 |
| Última folha só com uma linha | Recibo 6 de 75, licitação 5 de 75 | 0 |
| Colunas da licitação | "Un.", "Qtd.", "Preço unitário", "Total" | Unidade, Quantidade, Valor unitário (R$), Valor total (R$) |
| Documento de quem assina o recibo de pagamento | "CPF/CNPJ" | CPF ou CNPJ |
| BDI | Dez linhas numa coluna estreita | Duas colunas |

## Lote 3

| Defeito | Antes | Depois |
|---|---|---|
| Listas de contas a pagar e a receber | Sem a empresa, sem data de emissão e sem página | Cabeçalho com a logo, emissão e página X de Y |
| Cabeçalho da tabela nas listas, da 2ª folha em diante | Faixa em branco | Nome de cada coluna |
| Linha partida entre duas folhas, nas listas | Acontecia | 0 (1 a 40 contas) |
| Total nas listas | Só no quadro do alto | Também junto da última linha |
| Extrato, fluxo de caixa e competência | Cabeçalho próprio, sem logo | O dos outros documentos |
| Extrato, fluxo de caixa e competência em 390 | De 24 a 292 px para fora da tela | A tabela rola dentro dela |

O nome da coluna saía em branco porque, na lista, ele é um botão de ordenar, e o Chrome não repete botão no cabeçalho das folhas seguintes. No papel ele vai como texto. O acerto está na tabela de todas as listas do sistema.

O gerador não cobre as duas listas, que são telas. Elas foram impressas pelo sistema, em banco local com dados fictícios. Lista não tem texto livre: o caso do texto de 3 páginas não se aplica.

## Lote 4

| Defeito | Antes | Depois |
|---|---|---|
| Logo e dados da empresa | Sem logo em quatro dos seis geradores, sem endereço nem contato em cinco | Cabeçalho completo em todos |
| Letra | Helvetica, em tamanhos diferentes | Inter, nos tamanhos do padrão |
| Nome da empresa no rodapé | Cortado com reticências | Inteiro, com o CNPJ |
| Data sozinha no pé da folha, na relação de contas | Acontecia | Vai com a primeira conta |
| Resumo do cumprimento de prazos | Passava da margem | Dentro da folha |
| Prova da assinatura e legenda dos relatórios | Partiam entre folhas | Inteiras |
| Seção vazia nos relatórios em tabela | Podia abrir uma folha só para ela | Fica com a tabela de antes |
| Cartas de vários contratos num arquivo | Uma numeração para todas | Cada carta com a sua |
| Carta de reajuste | Sem total na tabela | Total com o último serviço |

Relação de contas com 40 contas passou de 3 para 4 folhas, porque a letra cresceu de 7,5 para 8,25 pontos, a mesma dos outros documentos.

De 1 a 60 itens, nos seis geradores: 0 avisos.

## Lote 5

| Defeito | Antes | Depois |
|---|---|---|
| Cabeçalho | Faixa colorida no topo, com outra letra e outros tamanhos | O cabeçalho dos outros documentos |
| Coluna abreviada | "Un.", "Qtd.", "Preço unit.", "Nova qtd.", "Qtd. período", "Acum. %" | Por extenso |
| Valor nas tabelas | R$ repetido em cada linha | R$ no nome da coluna |
| Aditivo | Tabelas sem total | Total dos itens novos e das alterações, com o último item |
| Assinatura do cliente | Sozinha na última folha do aditivo e do termo | Com o valor e o prazo, ou com a garantia |
| Título "Assinatura do cliente" no termo | Sozinho no pé, com a assinatura na folha seguinte | Junto da assinatura |
| Atividade do diário | As fotos iam para outra folha | Atividade e fotos na mesma folha |
| Nome e endereço compridos da empresa | Endereço e rodapé cortados, e-mail partido no meio | Inteiros |

A situação ("Aguardando aprovação", "Para assinatura") continua no topo, à direita.

De 1 a 60 itens, nos quatro documentos: nenhuma folha vazia, título no pé ou total separado. O aviso que resta é no relatório: quando o último dia do diário não cabe na folha, ele vai inteiro, com as fotos, para a seguinte.

## Lote 6

| Defeito | Antes | Depois |
|---|---|---|
| Cabeçalho | PMOC, relatório mensal, ficha e contrato de trabalho com um desenho cada; a ficha e o contrato sem a logo | O cabeçalho dos outros documentos |
| Folhas do PMOC | Em pé e deitadas, com folhas paradas no meio | Todas em pé, uma seção depois da outra. Com 6 equipamentos, 5 folhas no lugar de 6; com 40, 9 no lugar de 13 |
| Primeira folha do relatório mensal | Parava na metade | As manutenções começam nela |
| Nome e local do equipamento no cronograma | Cortados com reticências | Inteiros |
| Coluna abreviada | "Cód.", "Equip.", "OS", "Sal. família", "IRRF" | Por extenso |
| Assinaturas do PMOC e do relatório mensal | Podiam ficar sozinhas na última folha | Com as recomendações, ou com a última pendência |
| Prova da assinatura no contrato de trabalho | Partia entre folhas | Inteira |

O que a norma pede no PMOC e no laudo não mudou: as seções, a ordem delas, os textos, o responsável técnico, a ART e os limites da RE 9 são os mesmos. Por isso o PMOC e o relatório mensal continuam com as seções numeradas.

De 1 a 60 itens, nos quatro documentos: 0 avisos. Antes eram 17, só nos seis casos.

## Última folha

Quando a última folha fica com menos de um terço de conteúdo, o documento aperta os espaços entre os blocos, nunca a letra, até caber em uma folha a menos. Os espaços ficam entre 80% e 40% do normal, no primeiro grau que resolve; o lugar de assinar não passa de 70%. Se nem assim couber, os espaços voltam ao normal e o bloco que desce leva outro junto. Vale para todos os documentos desta tabela já no padrão.

- PDFs do servidor: `lib/pdf/folhas.ts`. O documento é gerado de novo só quando a última folha fica curta.
- Impressão do navegador: `lib/documentos/folhas-impressao.ts`. O documento é medido em um quadro escondido, com as regras da impressão, antes de a janela de imprimir abrir. O elemento medido leva `data-folhas`.
- `tests/pdfs/gerar.mjs` avisa quando a última folha fica abaixo do terço. `--sem-ajuste` mostra como sairia sem a regra.

| Conferência | Avisos antes | Avisos depois | Folhas a menos |
|---|---|---|---|
| Seis casos de prova, 25 documentos | 45 | 0 | 17 |
| De 1 a 30 itens, 25 documentos | 214 | 9 | 80 |

Dos 9 avisos que restam, 6 são do relatório da obra, em que a última folha tem fotos e a conferência conta só o texto. Os outros 3 (orçamento de 24 itens e proposta de 29 e 30) ficam com 23% e 24%.

## Ficha do cliente

"Imprimir", em Mais ações do cadastro, abria a janela de impressão da própria tela. Agora abre `/clientes/[id]/ficha`, uma folha com o mesmo padrão dos outros documentos. Só o cadastro: nenhum valor do financeiro.

| Documento | Problema | Correção |
|---|---|---|
| Ficha do cliente | Saía a tela, com abas, botões ("Editar", "Inativar", "Novo local") e o topo cortado | Folha própria: cabeçalho com a logo, título, seções e rodapé com página X de Y |
| Ficha do cliente | Contatos só com o nome | Tabela com nome, cargo, telefone e e-mail |
| Ficha do cliente | Locais em cartões, sem repetir cabeçalho | Tabela com cabeçalho repetido em cada folha; a linha não parte |
| Ficha do cliente | Sem o nome da empresa no papel e sem nome de arquivo | Timbre da empresa; o PDF sai como "Ficha do cliente - Nome" |

Conferência: seis casos de prova e de 1 a 30 locais, nenhum aviso.

## Depois

- Relatório da OS, relatório da atividade e anexos da medição (lote 7).

## Espera decisão do Edione

- **Sem logo cadastrada:** a medição e a fatura mostram só o nome; os outros mostram um quadrado com as iniciais (PROP-D4). Ficou como estava.
