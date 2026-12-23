# Caçada de defeitos: Fiscal (NF-e de produto) e Relatórios, 3ª volta

Esta volta cobriu a NF-e de produto (emissão, lote, reenvio, cancelamento, carta de correção, série e numeração, central, exportar e a configuração) e os relatórios que ainda não tinham sido varridos:
- Impostos por nota;
- Vendas por cliente e por vendedor;
- Compras por categoria;
- Situação dos orçamentos e dos contratos;
- Baixas;
- Análise por centros;
- Gráfico por categoria;
- DRE por centro de custo;
- Margem.

Procurei permissão furada e outra empresa, duplo clique, total que não bate, fuso, filtro, valores fora da coluna e clique que não faz nada.

Os prints usam a base de QA com dados fictícios da Polar Climatização, com hoje em 22/12/2026. O roteiro cria um cliente "Aurora Hotel (QA FC3)" com três contratos e a série 1 com próximo número 42, e apaga tudo no fim.

**Já corrigidos no #1389 (Caçada NF-e de produto), por isso não estão aqui:**
- nota em dobro entre o orçamento e a receita (N-1);
- duas emissões juntas (N-2);
- a NF-e pela API sem o módulo (N-3);
- o prazo de cancelamento pela hora da autorização (N-4);
- o número da nota no CSV (N-6).

## FC3-3: baixar o "Próximo número" da série travava toda emissão

**O que acontecia:**
- A edição da série aceitava qualquer número a partir de 1, inclusive um já usado.
- Na emissão seguinte, a nota batia no índice único (série + número) e a rota respondia erro 500.
- A reserva do número era desfeita junto com a transação, então o próximo continuava no número usado e toda emissão seguinte falhava. No lote, cada linha mostrava "Não foi possível emitir esta nota."

**Como reproduzir:**
1. A série 1 já emitiu até a nota 41, e o próximo é 42.
2. Em Configurações › NF-e de produto › Série e numeração › Série 1 › Editar, ponha o próximo número em 40 e salve.
3. Antes, a gravação era aceita.

**Correção:**
- Editar ou criar a série com o próximo número igual ou abaixo do maior já usado é recusado (422) com "A série 1 já usou até o número 41: o próximo precisa ser 42 ou mais.".
- Trocar o número da série faz a mesma conferência na série nova.

**Teste:** `tests/unit/cacada-fiscal3-pg.test.ts` › FC3-3. No master, a gravação respondia 200.

**Prints:** `antes|depois-serie-proximo-usado-{1440,390}.png`.

## FC3-6: Situação dos contratos mostrava "Pago" para o contrato que não pagou

**O que acontecia:**
- A cobrança dada como perda, e a cobrança renegociada, ficam com saldo zero. A renegociação cria uma conta nova sem o contrato.
- A situação só olhava vencido e em aberto, então o contrato caía em "Pago", com Recebido 0,00, e contava no cartão "Pago".

**Como reproduzir:**
1. Pegue um contrato com uma mensalidade de R$ 1.000.
2. Informe a perda dela, ou renegocie a mensalidade.
3. Abra Relatórios › Situação dos contratos.

**Correção:**
- Entra a situação "Perda ou renegociado", com seu cartão e seu filtro, na ordem entre Em aberto e Pago.
- O valor dela é a perda mais o saldo levado para a renegociação.
- "Pago" fica só para o contrato que recebeu o que cobrou.

**Teste:** `cacada-fiscal3-pg` › FC3-6, e `posicao-situacao` com o caso novo. No master, os dois contratos saíam como Pago.

**Prints:** `antes|depois-situacao-contratos-perda-{1440,390}.png`.

## FC3-8: "Exportar" no "Em aberto" baixava as notas, não o que está na tela

**O que acontecia:** o "Em aberto" (Nova › Venda) lista os orçamentos aprovados sem nota. O Exportar ignorava essa situação e baixava todas as notas do período.

**Correção:** no "Em aberto", "Exportar planilha" e "Exportar CSV" ficam apagados, com o porquê: "Em aberto lista orçamentos, não notas: escolha outra situação para exportar as notas.".

**Teste:** `tests/unit/cacada-fiscal3-ui.test.ts` › FC3-8. No master, o item ficava liberado.

**Prints:** `antes|depois-exportar-em-aberto-{1440,390}.png`.

## FC3-9: "Abrir as regras fiscais" e "Abrir Série e numeração" abriam Naturezas

**O que acontecia:** os atalhos das pendências da emissão levam a `/configuracoes/nfe-produto?aba=regras` e a `?aba=series`. O redirecionamento descartava a aba, porque o `?aba=` da página de Configurações é a aba dela. A tela da NF-e sempre começava em Naturezas.

**Correção:** os atalhos das pendências apontam direto para a gaveta, com a aba em `&nfe=regras` (ou `series`), e a tela da NF-e abre nela. A rota antiga continua só redirecionando, como as outras de Configurações (regra conferida por `navegacao-configuracoes`).

**Testes:** `cacada-fiscal3-pg` › FC3-9 (o link que a pendência gera) e `cacada-fiscal3-ui` › FC3-9 (a gaveta abre na aba).

**Prints:** `antes|depois-aba-regras-fiscais-{1440,390}.png`.

## FC3-10: valores enormes na emissão davam erro 500

**O que acontecia:** frete de 1e10, quantidade de 1e8 ou 3 bilhões de volumes passavam pela prévia sem pendência. A emissão caía com erro 500, por estouro do campo no banco.

**Correção:** a validação limita valor, quantidade, volumes (inteiro até 999.999), peso e o total da nota ao tamanho das colunas, com a mensagem "Valor alto demais para a nota: confira os números.".

**Teste:** `cacada-fiscal3-pg` › FC3-10. No master, a validação passava.

**Prints:** não tem, porque a diferença é a resposta da API.

## Registrado, sem correção neste PR

**Suspeitas, não confirmadas:**
- O orçamento CONVERTIDO pode emitir NF-e, mas fica fora do "Em aberto", que só traz os APROVADOS. Pode ser de propósito.
- Com cartas de correção recusadas, a sequência pode passar de 20, e o limite só conta as aceitas. A resposta da SEFAZ é externa.
- O "Impostos por nota" conta a NFS-e emitida em homologação. É a mesma família do D-xx "Nota de homologação tem efeito de nota real" (cacada-fiscal.md).
- Os cartões da central de NF-e ignoram a busca. É o mesmo padrão do Contas a receber, de propósito.
- Na Análise por centros, o período "Até X" começa em 1º de janeiro do ano de X.

## Conferido sem defeito

- **Rotas da NF-e** (emitir, proposta, lote, conferir lote, reenviar, cancelar, carta de correção, e-mail, arquivo, exportar, regra): todas têm a guarda e filtram pela empresa da sessão. Natureza, série e produto também são conferidos pela empresa.
- **Número da nota:** a reserva é atômica (UPDATE … RETURNING) e desfaz junto com a transação.
- **Cancelar e carta de correção:** o cancelar tem atualização condicional, e a carta tem índice único na sequência. Os botões travam o duplo clique.
- **Central:** o período (horário de Brasília) e os limites de data estão certos. A lista, os cartões e a planilha batem, fora o FC3-8.
- **Relatórios:** as 11 páginas e as exportações pedem a mesma permissão e o mesmo módulo.
  - Impostos por nota: soma em centavos, datas de Brasília, só nota autorizada.
  - Vendas por cliente e por vendedor: competência, retenções e parcelas contadas uma vez.
  - Compras por categoria: só nota lançada.
  - Situação dos orçamentos: respeita o "ver só os próprios".
  - Baixas: tira o estorno, a cancelada e a excluída.
  - Análise por centros, Gráfico por categoria, DRE por centro e Margem: datas de Brasília, soma em centavos.
