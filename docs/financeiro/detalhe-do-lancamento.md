# Detalhes do lançamento igual ao Conta Azul (Contas a receber e Contas a pagar)

Pedido do Edione (10/12, 19:56): o jeito de entrar numa conta a receber ainda não está igual ao Conta Azul. Ele quer
o mesmo cuidado no Contas a pagar: entrar na conta, sair dela e ver os detalhes, com tudo igual ao Conta Azul.

Regra fixa (doc do projeto `claude/regra-cada-clique-funciona.md`): copiar o desenho não basta. Cada botão tem que
funcionar de verdade. Cada parte traz uma tabela "o que cada clique faz", e nenhum botão fica sem ação.

Os prints do Conta Azul servem só para olhar. Não entram no repositório nem no PR.

> Gravado como veio no pedido. Só os números de documento e de conta dos prints, que são dados reais, viraram
> "N" ou "…".

## Como o Conta Azul faz (olhado em 10/12 à noite)

### Entrar e sair

- **Clique na linha.** Abre o detalhe por cima da tela inteira, que é um painel de largura total e não uma gaveta
  lateral estreita. O clique vale para qualquer ponto da linha, menos a caixa de seleção e o menu de ações.
- **O que fica por baixo.** A lista continua montada. O endereço ganha só um parâmetro na consulta e não navega para
  outra página.
- **Formas de sair.** Botão "Voltar" (rodapé, à esquerda), X no canto superior direito ou tecla Esc.
- **Ao voltar.** A lista volta exatamente como estava: mesmo período, mesmos filtros, mesma busca, mesma página e
  mesma posição de rolagem. Nada recarrega do zero.
- **Dica no resumo.** Passar o mouse no "Resumo do lançamento" mostra uma dica com o documento (Venda N), a categoria
  e o cliente.
- **Período lembrado.** O Conta Azul guarda o último período escolhido em cada lista. No Contas a pagar, abriu com o
  período usado antes.

### Detalhe de uma conta sem parcelas ("Detalhes da receita", com "Venda: N" ao lado do título)

1. **Informações de lançamento.**
   - Cliente: link azul para o cadastro.
   - Tipo de receita (Venda).
   - Data de competência.
   - Categoria: com o lápis para editar ali mesmo; com rateio, mostra "2 informadas".
   - Centro de custo: com lápis.
   - Código de referência: com o ícone "?".
   - Vencimento.
   - Descrição: com lápis.
   - Valor total: grande, à direita.
2. **Informações detalhadas do recebimento.** Uma tabela com uma linha por recebimento.
   - Colunas: Vencimento, Forma de pagamento, Conta, Valor R$, Juros/Multa R$, Desconto/Tarifas R$ e Situação.
   - No fim da linha, o ícone do boleto (quando há boleto) e o botão "Ações ▾".
   - Ações da conta em aberto: Gerar cobrança, Informar recebimento, Editar, Marcar como perda, Renegociar.
   - Ações da conta recebida: Acessar cobrança, Enviar cobrança, Editar recebimento, Desfazer conciliação (no Frivo,
     "Estornar recebimento"), Emitir recibo.
   - Abaixo da linha, um quadro que abre e fecha com "Valor em aberto (R$)" e "Valor recebido (R$)" lado a lado,
     detalhados por Parcelas, Descontos, Juros, Multas e Tarifas.
3. **Observações**, com o botão "Inserir observação". Abre e fecha.
4. **Anexos**, com o botão "Inserir anexos". Abre e fecha.
5. **Informações de categoria e centro de custo.** Abre e fecha, e mostra o rateio.
6. **Rodapé fixo.**
   - À esquerda: "Voltar".
   - À direita: "Editar" e a ação principal em verde, que muda com a situação. Em aberto, a ação é "Informar
     recebimento"; recebida, é "Emitir recibo".

### Detalhe de uma parcela ("Detalhes da parcela 2/3", com "Venda: N")

1. **Informações sobre a competência.**
   - A frase "Esta é a parcela 2/3. Para mais detalhes e ações relacionadas à competência, acesse diretamente a
     venda", com um link que abre o lançamento inteiro.
   - Cliente, Categoria (lápis), Centro de custo (lápis), Data de competência e Recorrente (Sim/Não).
2. **Informações detalhadas do recebimento.**
   - Parcela (2/3), Vencimento, Descrição (lápis) e "Valor da parcela" grande à direita, com o ícone "?".
   - Depois, a mesma tabela e o mesmo quadro de valores da conta sem parcelas.
3. **Rodapé.**
   - Voltar.
   - "Outras ações ▾", em dois grupos: "Ações da parcela" (Adicionar anexos, Adicionar observação) e "Outras ações"
     (Visualizar lançamento, Editar lançamento).
   - A ação principal em verde: Emitir recibo ou Informar recebimento.

### Contas a pagar

O mesmo desenho, com "Detalhes da despesa" ou "Detalhes da parcela 6/12" e "Compra: …" ao lado do título.

- Fornecedor no lugar de Cliente.
- "Informações detalhadas do pagamento", com o botão "Vincular a um boleto DDA". No Frivo, o DDA não existe, então
  esse botão não entra.
- Colunas da tabela: Desconto R$ (sem Tarifas). Valor em aberto e "Valor pago".
- Situação "Em aberto" com o ícone de relógio quando está agendado.
- Ações da parcela em aberto: Informar pagamento, Desmarcar (ou Marcar) como agendado, Editar.
- Rodapé: Voltar, Outras ações ▾ e "Informar pagamento" em verde.

## Como o Frivo está hoje (produção, 10/12)

- **Contas a receber.**
  - Clicar na linha abre uma gaveta estreita à direita, de um terço da tela, com outro desenho: um topo com o número
    (CR-…) e o cliente, depois Origem, Dados da conta em duas colunas, Recebimentos, Documentos e Histórico.
  - O rodapé tem só Voltar e Editar. Não há ação principal (Informar recebimento ou Emitir recibo), não há "Ações" na
    linha do recebimento e não há o quadro de valores em aberto e recebido.
  - O "Ver detalhes" do menu ⋮ abre a mesma gaveta.
- **Contas a pagar.** No P6, "Ver detalhes" leva a outra página (`/financeiro/contas-pagar/[id]`). Ou seja, os dois
  lados não entram do mesmo jeito.

## O que fazer

1. Um componente só para os dois lados, "Detalhe do lançamento", com as variações receita/despesa e conta/parcela. É
   painel de largura total por cima da lista, como no Conta Azul, com a lista intacta por baixo. Usar um parâmetro na
   URL (por exemplo, `?conta=ID`), para funcionar o voltar do navegador, o link direto e o recarregar. A página
   `/financeiro/contas-pagar/[id]` e a do receber, se existir, passam a abrir a lista com o painel aberto, para os
   links antigos continuarem funcionando.
2. Seções, ordem e rótulos iguais aos do Conta Azul descritos acima. Lápis só onde o Conta Azul tem lápis (categoria,
   centro de custo e descrição), editando ali mesmo, com as mesmas regras e permissões do Editar.
3. "Ações ▾" em cada linha de recebimento ou pagamento, com os itens do Conta Azul na ordem dele. Cada item chama o
   fluxo que já existe no Frivo (Informar recebimento, Gerar/Enviar cobrança, boleto do Inter, Renegociar, Marcar
   como perda, Estornar, Emitir recibo, Agendado). Nada novo sem ligação.
4. Rodapé fixo: Voltar | Editar ou Outras ações ▾ | a ação principal em verde, conforme a situação.
5. Voltar, X e Esc devolvem a lista exatamente como estava: período, filtros, busca, página, rolagem e linhas
   selecionadas. Medir isso com teste.
6. Dica ao passar o mouse no resumo da linha: documento, categoria e cliente.
7. Lembrar o último período escolhido em cada lista (por usuário). Ver se já existe.
8. O que só o Frivo tem fica no lugar natural, sem tomar o lugar de um bloco do Conta Azul.
   - Origem (OS, contrato, PMOC, fatura) vira um link no topo, ao lado do documento ("Venda: N" → "OS 1220",
     "Contrato …").
   - Documentos (boleto PDF, NFS-e) entram pelo ícone do boleto e pelas Ações da linha.
   - O Histórico vira uma seção que abre e fecha, depois de Anexos.
9. Celular (390): o painel ocupa a tela, as seções empilham e o rodapé continua fixo.
10. Ligação com o operacional, que é o Frivo nativo. Quando a conta veio de uma OS, o link da origem abre a OS. Na OS,
    a aba Cobrança abre este mesmo painel. Um componente só, nos dois lugares.

Entregar em PR com os prints antes e depois (1366 e 390), com dados fictícios da base de demonstração, e com a tabela
"o que cada clique faz". Começar pelo receber, depois o pagar, num PR cada, ou num só se ficar pequeno. SQL, se
precisar, deve ser só aditivo, num arquivo em `prisma/sql`.

## Complemento (10/12, depois de mais 5 prints do Conta Azul, só para referência)

- **(a) Os painéis do Conta Azul empilham.** Da lista, abre Detalhes; do Detalhes, abre Informar recebimento ou
  Editar lançamento por cima. Cancelar, Voltar e Esc voltam um nível só (do Editar para o Detalhes, do Detalhes para a
  lista). O endereço guarda cada nível num parâmetro. Faça igual.
- **(b) Informar recebimento** (r09, r10): painel "Informações do recebimento", com a frase sobre recebimento total ou
  parcial. Campos: Valor da parcela (travado), Data do recebimento\*, Forma de recebimento, Conta\*, Valor recebido\*
  (?), Juros\*, Multa\*, Desconto\*, Tarifa\*, e "Total Recebido" grande à direita. Depois, Observações e Anexos (abre e
  fecha). Rodapé: Cancelar | Outras ações (Confirmar e emitir recibo) | Confirmar recebimento, em verde. No pagar é o
  mesmo, com "pagamento".
- **(c) Editar lançamento** (r11, r12): Informações do lançamento (Cliente, Competência, Descrição, Valor; o que veio
  de venda fica travado), Habilitar rateio + Categoria + Centro de custo + Código de referência, e "Saldo em aberto" à
  direita. Depois, a tabela de rateio, Condição de pagamento (Parcelamento, Vencimento, Forma, Conta de recebimento,
  Recebido), Previsão de recebimento (Vencimento previsto, Juros, Multa, Desconto, Tarifa, Valor a receber) e as abas
  Observações/Anexo. Rodapé: Voltar | Salvar ▾. Compare com o Editar do Frivo e iguale o que faltar, usando o
  formulário comum que já existe.
- **(d) r08:** dica ao passar o mouse no resumo da linha da lista.

**Pedido novo do Edione (20:04):** não se limite ao que ele aponta. Varra todas as telas e funcionalidades do Contas
a receber e do Contas a pagar (lista, detalhe, nova, editar, informar, lote, filtros, colunas, relatórios, importar,
imprimir), clicando em tudo, entrando e saindo. Liste no documento cada diferença com o Conta Azul e corrija.

## Como ficou (PR A — receber)

### O que mudou

- **Painel "Detalhe do lançamento"** (`components/financeiro/detalhe/`): largura total por cima da lista (no celular,
  a tela inteira), no lugar da gaveta estreita. A gaveta antiga (`conta-receber-detalhes.tsx`) saiu.
  - `painel-detalhe.tsx`: a moldura, que não sabe de receita nem de despesa. Tem o cabeçalho (título, documento ao
    lado e o X), o miolo que rola, o rodapé fixo, os blocos, as seções que abrem e fecham, a tabela do movimento e o
    quadro de valores.
  - `detalhe-conta-receber.tsx`: o receber. Busca a conta sozinho (`GET /api/contas-receber/[id]`), então abre por
    cima da lista e fora dela.
  - `editor-inline.tsx`: o lápis.
  - `use-detalhe-na-url.ts`: o `?conta=` no endereço.
  - `lib/financeiro/detalhe-lancamento.ts`: as regras puras (rótulos receita/despesa, título, "Tipo de receita",
    endereço, quadro de valores, dica do resumo). Os rótulos de despesa já estão lá para o PR C.
- **Endereço.** Abrir põe `?conta=ID` com `history.pushState`, sem ir ao servidor. O Next 15 acompanha o endereço
  (`useSearchParams`) sem buscar a página de novo.
  - Fechar (Voltar, X, Esc) volta essa entrada do histórico. O voltar do navegador também fecha.
  - Link direto e recarregar continuam funcionando: a página do servidor lê o `conta`. Ao fechar um painel que abriu
    assim, o `conta` sai do endereço no lugar, sem voltar para a página anterior.
  - Trocar de conta dentro do painel (parcela → lançamento, parcela irmã, renegociação) troca o endereço no lugar.
    Continua um nível só, e um voltar fecha o painel.
  - O painel é uma camada (`components/ui/camadas`): Esc fecha só ele, e um modal aberto de dentro dele fecha
    primeiro. A camada não empilha entrada no histórico (o `?conta=` já é a entrada), então não há voltar em dobro.
- **A lista por baixo não muda.** Ficam período, filtros, busca, `pagina` e linhas selecionadas. A rolagem de
  `#conteudo-scroll` é guardada ao abrir e devolvida ao fechar, e a lista fica inerte enquanto o painel está aberto.
  Os testes medem cada um desses pontos.
- **API.** O `GET /api/contas-receber/[id]` passou a mandar o que as ações precisam quando a conta não está na página
  da lista: os campos da conta, os códigos do boleto, a recorrência e o `contexto` (Inter ativo, remetente, conta
  padrão).
  - Sem mudança de banco nem de `ContaReceberRecebimento`.
- **Ações.** As ações do ⋮ viraram o hook `useAcoesContaReceber` (`conta-receber-acoes.tsx`). O menu ⋮ da lista e o
  painel usam os mesmos modais, as mesmas regras (`motivoNao*`) e as mesmas permissões. O menu ⋮ não mudou.
- **Dica do resumo.** O `Dica` (a única implementação de tooltip) ganhou um modo que envolve um elemento.
  - Mouse: abre depois de 250 ms parado em cima.
  - Teclado: abre ao focar. O clique do mouse não abre a dica, porque o clique abre o painel.
  - Vale `aria-describedby`.
  - O `title` nativo do resumo saiu.
- **Filtro lembrado.** A lista de receber passa `navegacao: ["conta"]` ao `useListagemUrl`. O `conta` nunca é
  guardado e não conta para a tela "abrir limpa".

### Decisões

- **Tipo de receita.** O Conta Azul mostra "Venda". O Frivo não tem venda, então o tipo é a origem da conta
  (`tipoDeReceita`):

  | Origem | Tipo de receita |
  |---|---|
  | Fatura avulsa de uma OS | Ordem de serviço |
  | Fatura avulsa sem OS | Fatura |
  | Medição | Medição |
  | Orçamento | Orçamento |
  | Contrato | Contrato |
  | Obra | Obra |
  | Conta nova de uma renegociação | Renegociação |
  | O resto | Lançamento manual |

- **Editar recebimento** e **Enviar cobrança** na conta recebida ficaram de fora.
  - O Frivo não tem fluxo para editar um recebimento: o caminho é estornar e informar de novo. O Informar/Editar
    empilhado com juros, multa, desconto e tarifa é o PR B.
  - A cobrança por WhatsApp ou e-mail do Frivo é aviso de pendência, que não serve para conta paga.
  - Nenhum botão foi posto sem ligação.
- **Juros, Multas e Tarifas no quadro.** "Juros" mostra o `jurosMulta` do recebimento (o Frivo grava os dois juntos).
  "Multas" e "Tarifas" mostram 0,00 até o PR B separar os campos.
  - A coluna "Desconto/Tarifas R$" mostra o desconto.
  - O "Valor em aberto" é o saldo: o Frivo não calcula juros antes do recebimento.
  - O recebido total é o dinheiro que entrou (parcelas + juros − descontos). Estornado não conta.
- **"Editar lançamento" na parcela** virou "Editar parcela". O lançamento parcelado não se edita no Frivo (o servidor
  responde "edite as parcelas"). O "Visualizar lançamento" abre o lançamento no mesmo painel.
- **Lápis.** Só em Categoria, Centro de custo e Descrição.
  - Manda `PUT /api/contas-receber/[id]` só com aquele campo, então valem as travas do servidor (boleto, nota,
    parcelado). O erro aparece embaixo do campo.
  - Some sem a permissão de Contas a receber e no lançamento parcelado.
  - Com rateio, a categoria mostra "N informadas" (o clique abre o bloco do rateio) e o lápis abre o Editar, porque o
    servidor recusa mudar categoria e centro fora das linhas do rateio.
  - O lápis da parcela muda só a parcela (alcance "esta").
- **O que só o Frivo tem** foi para o lugar natural, depois dos blocos do Conta Azul:
  - origem com link ao lado do número, no topo, com os relatórios da medição;
  - avisos de perda, renegociação, cancelamento e retenções dentro do primeiro bloco;
  - previsão de recebimento, NSU e repetição como campos;
  - seções que abrem e fecham: Parcelas (na parcela), Renegociação, Faturas desta venda, Itens, Boleto e notas
    fiscais (PDF, conferir no banco, NFS-e) e Histórico, por último.
- **OS → Cobrança.** O "Abrir" de `ContasReceberVinculadas` abre o mesmo painel ali mesmo, por cima da página. Vale
  na OS, no orçamento, na medição e no contrato.
  - O endereço ganha `?conta=`, e o voltar fecha o painel com a pessoa ainda na OS.
  - Ctrl/⌘ + clique e o botão do meio seguem o link da lista, numa aba nova.
  - A escolha foi abrir no lugar e não levar para a lista, porque o Voltar da lista não voltaria para a OS.
  - O painel só é montado aberto, então a página da OS não busca nada enquanto ninguém abre.
- **Voltar com um modal aberto.** No escritório as camadas não empilham histórico. O voltar do navegador com um modal
  aberto de dentro do painel fecha os dois. Os níveis empilhados (Detalhe → Informar/Editar) são do PR B.
- **Período lembrado.** O Conta Azul guarda o último período de cada lista entre os dias. O `useFiltrosLembrados` do
  Frivo funciona assim, e a regra do mesmo dia não mudou:
  - guarda por usuário e empresa, no navegador, o último filtro inteiro da lista (período, busca, filtros, sem a
    página);
  - devolve só quando a lista abre "limpa" e só no mesmo dia de Brasília;
  - no dia seguinte, a lista abre no mês atual.

  Por causa do `navegacao: ["conta"]`, um link direto `?conta=` numa lista limpa também devolve o filtro de hoje, por
  baixo do painel.

### O que cada clique faz

| Onde | Clique | O que acontece |
|---|---|---|
| Lista (linha, desktop) | Qualquer ponto da linha, menos a caixa e o ⋮ | Abre o painel e empilha `?conta=ID` |
| Lista (linha) | Ctrl/⌘ + clique, botão do meio | Abre a conta numa aba nova (`/financeiro/contas-receber?conta=ID`) |
| Lista (linha) | Caixa de seleção | Marca a linha (não abre) |
| Lista (linha) | ⋮ › Ver detalhes / Ver detalhes do lançamento | Abre o painel (da conta / do lançamento) |
| Lista (celular) | Cartão | Abre o painel |
| Lista | Mouse parado no "Resumo do lançamento" (ou Tab até ele) | Dica: documento, Categoria, Cliente |
| OS / orçamento / medição / contrato | Abrir (conta vinculada) | Abre o mesmo painel ali mesmo (`?conta=`) |
| Painel, topo | Número e links da origem (Medição, OS, Contrato, Orçamento, Obra) | Vai para a origem |
| Painel, topo | X | Fecha |
| Painel | Esc | Fecha (com um modal aberto, fecha só o modal) |
| Painel | Fundo escuro (desktop) | Fecha |
| Navegador | Voltar | Fecha o painel; a lista fica como estava |
| Painel, bloco | Cliente | Cadastro do cliente |
| Painel, bloco | ✎ Categoria / Centro de custo / Descrição | Edita ali; ✓ grava só o campo, ✗ ou Esc cancela |
| Painel, bloco (rateio) | "N informadas" | Abre o bloco "Informações de categoria e centro de custo" |
| Painel, bloco (rateio) | ✎ Categoria / Centro | Abre o Editar (o rateio muda nas linhas) |
| Painel, parcela | "acesse diretamente o lançamento" | Abre o lançamento no mesmo painel |
| Painel, ? | Código de referência, Valor da parcela, Previsão | Dica |
| Tabela, linha em aberto | Ações › Gerar cobrança / Acessar cobrança | Emite o boleto Inter / abre o boleto emitido |
| | Ações › Informar recebimento | Modal Informar recebimento |
| | Ações › Editar | Modal Editar |
| | Ações › Marcar como perda | Modal Perda (apagado com o motivo quando não pode) |
| | Ações › Renegociar | Modal Renegociar |
| | Ações › Download do boleto / Conferir boleto no banco | PDF / consulta o Inter e dá baixa se pago |
| | Ações › Enviar cobrança por WhatsApp / e-mail | Modais de cobrança |
| | Ações › Parcelar / Desfazer renegociação / Cancelar cobrança / Excluir | Os modais de sempre (com o motivo quando apagado) |
| Tabela, recebimento | Ações › Acessar cobrança | Abre o boleto (quando houve boleto) |
| | Ações › Estornar recebimento | Modal Estornar, já com este recebimento |
| | Ações › Emitir recibo | Recibo em aba nova |
| Tabela, perda | Ações › Reverter perda | Modal Reverter |
| Tabela, renegociada | Ações › Ver renegociação | Abre a renegociação no painel |
| Tabela, cancelada | Ações › Excluir | Modal Excluir |
| Tabela, lançamento parcelado | Ações › Ver detalhes da parcela | Abre a parcela no painel |
| Tabela | Ícone do boleto | Abre o boleto emitido |
| Quadro de valores | Seta | Mostra / esconde o detalhe por Parcelas, Descontos, Juros, Multas, Tarifas |
| Observações | Inserir observação | Campo; Salvar manda só `observacao` |
| Anexos | Inserir anexos | Envia arquivos (o mesmo componente do Editar); Concluir relê |
| Seções | Seta (Observações, Anexos, Categoria e centro, Parcelas, Renegociação, Faturas, Itens, Boleto e notas, Histórico) | Abre / fecha |
| Parcelas | Outra parcela | Abre a parcela no painel |
| Renegociação | Conta original | Abre a original no painel |
| Boleto e notas fiscais | Conferir boleto no banco / Boleto (PDF) / NFS-e | Consulta o Inter / PDF / central de notas (todo o período, com canceladas) |
| Rodapé | Voltar | Fecha |
| Rodapé (sem parcelas) | Editar | Modal Editar |
| Rodapé (parcela) | Outras ações › Adicionar anexos / Adicionar observação | Abre Anexos / Observações no modo de inserir |
| Rodapé (parcela) | Outras ações › Visualizar lançamento / Editar parcela | Abre o lançamento no painel / Modal Editar |
| Rodapé | Informar recebimento (em aberto) | Modal Informar recebimento |
| Rodapé | Emitir recibo (recebida) | Recibo em aba nova |
| Rodapé | Reverter perda (perda) | Modal Reverter |

### Prints

Tirados em 11/12 na empresa de demonstração (dados fictícios do seed), com `docs/financeiro/detalhe-prints.mjs`. O
"antes" saiu da master; o "depois", desta branch. O script cria, uma vez, uma receita em 3 parcelas pela API, porque o
seed não tem parcela.

| Tela | 1366 | 390 |
|---|---|---|
| Antes: a gaveta | `detalhe-receber-antes-gaveta-1366.png` | `detalhe-receber-antes-gaveta-390.png` |
| Conta em aberto | `detalhe-receber-depois-conta-1366.png` | `detalhe-receber-depois-conta-390.png` |
| Ações ▾ da linha | `detalhe-receber-depois-acoes-1366.png` | `detalhe-receber-depois-acoes-390.png` |
| Parcela | `detalhe-receber-depois-parcela-1366.png` | `detalhe-receber-depois-parcela-390.png` |
| Outras ações ▾ | `detalhe-receber-depois-outras-acoes-1366.png` | `detalhe-receber-depois-outras-acoes-390.png` |
| Recebida | `detalhe-receber-depois-recebida-1366.png` | `detalhe-receber-depois-recebida-390.png` |
| Dica do resumo | `detalhe-receber-depois-dica-1366.png` | não há: no celular a lista é de cartões, sem passar o mouse |

Ajuste feito ao tirar os prints: no 390, os rótulos do quadro de valores ("Parcelas (R$):") quebravam em duas linhas.
Agora ficam numa linha, com as colunas um pouco mais estreitas no celular.

## Como ficou (PR B — Informar recebimento empilhado, multa e tarifa)

O PR B do pedido ("Informar recebimento e Editar lançamento empilhados") foi dividido em dois, para ficar pequeno:
**PR B** (este) traz os níveis no endereço, o painel "Informar recebimento" e o SQL de multa e tarifa; **PR B2** traz o
"Editar lançamento" empilhado (`&painel=editar`), que usa o mesmo mecanismo.

### O que mudou

- **Níveis empilhados no endereço.** Por cima do detalhe (`?conta=ID`) abre o "Informar recebimento"
  (`?conta=ID&painel=receber`), como no Conta Azul (r09, r10).
  - Do detalhe (rodapé "Informar recebimento" ou Ações ▾ da linha do recebimento): mais uma entrada no histórico.
    Cancelar, X, Esc e o voltar do navegador voltam UM nível, para o detalhe. O próximo Esc fecha o detalhe.
  - Da lista (⋮ ou Ações ▾ › Informar recebimento): uma entrada só com os dois parâmetros. Cancelar volta direto
    para a lista, porque foi de lá que a pessoa veio.
  - Link direto ou recarregar com `&painel=receber`: abre os dois. Cancelar tira só o `painel` no lugar, sem voltar
    para outra página.
  - Um `painel` que não existe (por exemplo `editar`, até o PR B2) é ignorado: abre só o detalhe.
  - O `history.state` leva só as nossas marcas (`frivoDetalhe`, `frivoPainel`), nunca uma cópia do estado interno do
    Next.
- **Painel "Informar recebimento"** (`components/financeiro/detalhe/painel-informar.tsx`), no lugar do modal antigo:
  - Bloco "Informações do recebimento", com a frase do recebimento total ou parcial.
  - Valor da parcela (travado), Data do recebimento\*, Forma de recebimento, Conta\*, Valor recebido\* (começa no
    saldo: baixa total), Juros\*, Multa\*, Desconto\*, Tarifa\* (todos começam em 0,00) e o "Total Recebido" grande.
  - Observações e Anexos, que abrem e fecham. Os anexos são os da conta (o mesmo componente do Editar).
  - Rodapé fixo: Cancelar | Outras ações ▾ (Confirmar e emitir recibo) | Confirmar recebimento.
  - Valor menor que o saldo: aviso "Recebimento parcial: continuam em aberto R$ …". Valor maior, parte com boleto
    emitido, encargo negativo ou desconto + tarifa acima do que entra: o motivo aparece e o Confirmar fica apagado.
  - É genérico (`tipo: "receita" | "despesa"`): o PR C usa o mesmo, com "pagamento", sem Tarifa.
- **Banco: multa e tarifa** (`prisma/sql/2027-05-27_recebimento_multa_tarifa.sql`, só aditivo e idempotente):
  `conta_receber_recebimentos.multa` e `.tarifa`, `DECIMAL(12,2) NOT NULL DEFAULT 0`. O teste
  `tests/unit/sql-recebimento-multa-tarifa.test.ts` roda o SQL num Postgres de verdade, duas vezes, e compara com o
  `prisma db push`.
  - `jurosMulta` continua sendo juros + multa: relatórios e somas antigas não mudam. `multa` é a parte dele que é
    multa.
  - `tarifa` entra a menos no caixa, como o desconto. A conta quita do mesmo jeito.
  - O dinheiro de um recebimento é `valor + jurosMulta − desconto − tarifa` (`dinheiroDoRecebimento`), usado no
    saldo das contas, no extrato, na conciliação, no "recebido no período" e no histórico.
- **API** `POST /api/contas-receber/[id]/recebimentos` aceita `juros`, `multa`, `desconto` e `tarifa` (≥ 0,
  opcionais). Recusa com 400, pela mesma regra da tela (`motivoEncargosRecebimento`), encargo negativo e desconto +
  tarifa acima do que entra. O evento da conta ganhou "menos R$ X de tarifa".
- **Quadro de valores e tabela do detalhe.** "Juros" = `jurosMulta − multa`; "Multas" e "Tarifas" saem do banco
  (antes, 0,00). A coluna "Desconto/Tarifas R$" soma os dois.

### Decisões

- **"Confirmar e emitir recibo"** só fica liberado quando o valor quita a conta, porque o recibo só sai da conta
  recebida (`motivoNaoRecibo`). Na parcial, o item fica apagado com o motivo. A aba do recibo abre já no clique (o
  navegador bloqueia a que abre depois da resposta); se o servidor recusar, ela fecha.
- **Juros, multa, desconto e tarifa obrigatórios** como no Conta Azul, mas começando em 0,00: ninguém precisa
  digitar nada para a baixa simples.
- **"Total Recebido"** = valor recebido + juros + multa − desconto − tarifa: o dinheiro que entra na conta bancária.
- **Da lista, Cancelar volta para a lista** (e não para o detalhe): a pessoa não passou pelo detalhe.
- **O modal antigo saiu.** O ⋮ da lista, as Ações ▾ e o rodapé do detalhe abrem o mesmo painel. Fora da lista (a
  OS, o orçamento, a medição e o contrato, por `ContasReceberVinculadas`), o nível fica no endereço do mesmo jeito.
- **"Editar recebimento"** na conta recebida continua fora: o caminho do Frivo é estornar e informar de novo.

### Interface do componente (estável, para o Extrato e a Competência)

A sessão "Paridade financeira com Conta Azul" usa este painel no Extrato e na Competência. A interface abaixo não
muda sem aviso; o que for novo entra como prop opcional.

```tsx
// O endereço: ?conta=ID e o nível de cima (&painel=receber)
const { id, abrir, fechar, painel, abrirPainel, abrirComPainel, fecharPainel } =
  useDetalheNaUrl({ inicial?, aceitar?, param? });

<DetalheContaReceber
  id={id} onFechar={fechar} onAbrirConta={abrir}
  contaDaLista?={...} categorias?={...} onAlterada?={...} fundo?="[data-lista-x]"
  // PR B (opcionais, os três juntos): o nível empilhado guardado no endereço.
  // Sem eles, o painel guarda o nível sozinho (sem endereço).
  painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} />

// Abrir direto no Informar (da linha de uma lista): uma entrada só; Cancelar volta para a lista
abrirComPainel(contaId, "receber");
```

`PainelInformar` (o painel em si) não sabe gravar: recebe `tipo`, `numero`, `valorParcela`, `saldo`, `inicial`
(`formaPagamento`, `contaBancariaId`), `motivoValor(valor)` (as regras de parcial e boleto), `motivoRecibo?(quita)`,
`anexos?`, `onCancelar` e `onConfirmar(dados, { emitirRecibo })`, que devolve o erro ou `null`.

### O que cada clique faz (PR B)

| Onde | Clique | O que acontece |
|---|---|---|
| Detalhe, rodapé (em aberto) | Informar recebimento | Abre o painel por cima e empilha `&painel=receber` |
| Detalhe, tabela | Ações › Informar recebimento | O mesmo |
| Lista | ⋮ / Ações › Informar recebimento | Abre detalhe + painel numa entrada só (`?conta=ID&painel=receber`) |
| OS / orçamento / medição / contrato | Abrir, depois Informar recebimento no rodapé | O mesmo do detalhe, ali mesmo (o endereço da OS ganha `&painel=receber`) |
| Painel | Cancelar, X, Esc, voltar do navegador | Volta um nível: para o detalhe (ou para a lista, se abriu da lista); nada é gravado |
| Painel | Valor recebido | Menos que o saldo: aviso de parcial; mais: motivo e Confirmar apagado |
| Painel | Juros / Multa / Desconto / Tarifa | Recalcula o "Total Recebido"; negativo ou desconto + tarifa acima do que entra: motivo e Confirmar apagado |
| Painel | Data, Forma, Conta | Vão no recebimento (a conta bancária só vai se mudou) |
| Painel | Observações › Inserir observação | Abre o campo; o texto vai como comentário do recebimento |
| Painel | Anexos › Inserir anexos | Abre os anexos da conta (envia na hora, como no Editar) |
| Painel | Seta de Observações / Anexos | Abre / fecha |
| Painel, rodapé | Confirmar recebimento | `POST /recebimentos` com valor e encargos; toast (total ou parcial); atualiza; volta um nível. Erro: fica no painel |
| Painel, rodapé | Outras ações › Confirmar e emitir recibo | O mesmo, e o recibo abre numa aba nova. Apagado com o motivo quando o valor não quita a conta |
| Detalhe, quadro | Seta | Mostra Juros, Multas e Tarifas separados |

### Conferido (11/12)

- `tsc` limpo.
- Suíte inteira (`npx vitest run --maxWorkers=3`): 969 arquivos, 12.974 testes, e 580 arquivos pulados (os que pedem
  banco). As duas falhas da primeira rodada eram deste PR e foram corrigidas: um toast acima do limite de texto da
  despoluição e o teste da regra da conta obrigatória, que agora olha o painel novo.
- Com Postgres de verdade (`PG_TESTE_URL`): `parcelas-baixa-parcial-pg` (juros, multa, desconto e tarifa pela rota;
  recusas; o dinheiro do dia) e `sql-recebimento-multa-tarifa` (aditivo, idempotente, igual ao `db push`).
- Na tela, com a demonstração: os prints abaixo.

### Antes de publicar

Rodar `prisma/sql/2027-05-27_recebimento_multa_tarifa.sql` no banco de produção ANTES do merge (é só aditivo:
duas colunas com padrão 0).

### Prints (PR B)

| Tela | 1366 | 390 |
|---|---|---|
| Informar recebimento (do detalhe) | `detalhe-receber-informar-1366.png` | `detalhe-receber-informar-390.png` |
| Parcial, com juros e tarifa | `detalhe-receber-informar-parcial-1366.png` | `detalhe-receber-informar-parcial-390.png` |
| Outras ações ▾ | `detalhe-receber-informar-outras-1366.png` | `detalhe-receber-informar-outras-390.png` |

## Como ficou (PR B2 — Editar lançamento empilhado)

### O que mudou

- **O Editar virou o segundo nível empilhado** (`?conta=ID&painel=editar`), como no Conta Azul (r11, r12), no lugar
  do modal. Abre pelo rodapé "Editar" do detalhe, pelo "Editar parcela" das Outras ações, pelo lápis da categoria com
  rateio e pelo ⋮ / Ações ▾ da lista. As regras do endereço são as do Informar (PR B): do detalhe, Voltar, X, Esc e o
  voltar do navegador voltam um nível; da lista, uma entrada só, e Voltar volta para a lista.
- **Os blocos do Conta Azul**, com os campos e as travas que o Editar do Frivo já tinha:
  - "Informações do lançamento": Cliente (em leitura quando a origem trava), Data de competência, Descrição, Valor
    (travado com boleto emitido), Origem com link e, à direita, o **"Saldo em aberto"** grande. Depois, "Habilitar
    rateio", Categoria, Centro de custo e Código de referência.
  - "Informações de categoria e centro de custo" (o rateio), quando ligado.
  - "Condição de pagamento": Vencimento (travado com boleto), Forma de pagamento, Conta de recebimento e NSU.
  - "Previsão de recebimento": a data que o cliente prometeu.
  - As abas Observações/Anexo, e o que só o Frivo tem: Marcar/Desmarcar perda e o alcance da repetição.
- **Rodapé:** Voltar | Mais ▾ (Salvar e informar recebimento) | Salvar.
  - "Salvar" manda só o que mudou (`PUT /api/contas-receber/[id]`), avisa, atualiza e volta para o detalhe.
  - "Salvar e informar recebimento" grava e troca o Editar pelo Informar no mesmo nível (`painel=editar` vira
    `painel=receber` no lugar). Cancelar do Informar volta para o detalhe. Na conta sem o que receber (recebida,
    cancelada, em perda, renegociada), fica apagado com o motivo.
- **Marcar como perda de dentro do Editar:** o modal abre por cima do Editar. Voltar ou Esc fecham só o modal;
  marcar fecha o modal e o Editar, e o detalhe mostra a perda.
- **Endereço:** quando o detalhe abriu pelo `conta` lido pelo servidor (sem o parâmetro no endereço do navegador),
  empilhar um nível primeiro escreve o `conta` na entrada de baixo. Assim, voltar um nível cai no detalhe, e não na
  lista. Isso vale também para o Informar.
- **Interface:** `ContaReceberAcoes` e `useAcoesContaReceber` trocaram o `onInformar()` do PR B por
  `onPainel(p)`, com `p` igual a `"receber"` ou `"editar"`. O `DetalheContaReceber` e o `useDetalheNaUrl` não mudaram.

### Decisões

- **"Recebido" na Condição de pagamento** (o Conta Azul baixa a conta ao salvar) virou "Mais ▾ › Salvar e informar
  recebimento". O recebimento passa pelo mesmo painel do Informar, com data, conta, juros, multa, desconto e tarifa,
  e não sai baixado sem esses dados.
- **Juros, Multa, Desconto, Tarifa e "Valor a receber" previstos** (a Previsão do Conta Azul) ficam de fora. O
  Frivo não guarda encargo previsto na conta: os encargos entram quando o recebimento é informado (PR B). A Previsão
  de recebimento fica só com a data.
- **Parcelamento na Condição de pagamento:** no Frivo, parcelar é a ação "Parcelar", e o lançamento parcelado não se
  edita. O Editar da parcela edita só a parcela.
- **Salvar ▾ do Conta Azul** (salvar e clonar, salvar e nova) é da Nova receita, que já tem. No Editar, o "Mais ▾"
  traz o que serve na edição.

### O que cada clique faz (PR B2)

| Onde | Clique | O que acontece |
|---|---|---|
| Detalhe, rodapé | Editar | Abre o Editar por cima e empilha `&painel=editar` |
| Detalhe, parcela | Outras ações › Editar parcela | O mesmo, com o título "Editar parcela n/N" |
| Detalhe (com rateio) | ✎ Categoria / Centro | O mesmo |
| Detalhe, tabela | Ações › Editar | O mesmo |
| Lista | ⋮ / Ações › Editar | Abre detalhe + Editar numa entrada só (`?conta=ID&painel=editar`) |
| Editar | Voltar, X, Esc, voltar do navegador | Volta um nível (para o detalhe, ou para a lista se abriu da lista); nada é gravado |
| Editar | Cliente | Pesquisa no cadastro (em leitura quando a origem trava, com ⓘ do motivo) |
| Editar | Origem | Vai para a OS, a medição, o contrato, o orçamento ou a obra |
| Editar | Habilitar rateio | Troca Categoria e Centro pelo bloco do rateio (e volta, levando a principal) |
| Editar | ⓘ Saldo em aberto, Conta de recebimento, Previsão | Dica |
| Editar | Observações / Anexo | Abas; os anexos gravam na hora |
| Editar | Marcar como perda / Desmarcar perda | Abre o modal por cima; Voltar fecha só o modal; confirmar fecha os dois e atualiza |
| Editar, rodapé | Salvar | `PUT` só com o que mudou; toast; atualiza; volta um nível. Erro: fica no Editar |
| Editar, rodapé | Mais › Salvar e informar recebimento | Grava e abre o Informar no lugar; apagado com o motivo quando não há o que receber |

### Conferido (11/12)

- `tsc` limpo. Suíte inteira: 969 arquivos (580 pulados, os de PostgreSQL), 12.985 testes, nenhuma falha. Entram os
  10 testes novos do Editar empilhado.
- Na tela, com a demonstração: os prints abaixo.

### Prints (PR B2)

| Tela | 1366 | 390 |
|---|---|---|
| Editar lançamento | `detalhe-receber-editar-1366.png` | `detalhe-receber-editar-390.png` |
| Mais ▾ | `detalhe-receber-editar-mais-1366.png` | `detalhe-receber-editar-mais-390.png` |

## Correção do PR B2: máscara de moeda no Editar do receber

O campo **Valor** do Editar lançamento (PR B2) era um campo de número do navegador: sem "R$", com ponto nos centavos
e sem o milhar. Agora é o `InputDinheiro`, o campo de dinheiro do resto do sistema (o do Informar e o da despesa):
"R$" na frente, vírgula nos centavos e o milhar com ponto ao sair do campo ("1850,5" vira "1.850,50").

Na mesma revisão, os outros dois campos de dinheiro de `conta-receber-acoes.tsx` que tinham o mesmo defeito:
- **Valor recebido**, no "Desmarcar perda › O cliente pagou";
- **Desconto (R$)**, no "Gerar boleto".

### O que cada clique faz (correção)

| Onde | Clique | O que acontece |
|---|---|---|
| Editar lançamento | Campo Valor | Aceita "1850,5", "1.850,50" ou "1850.50"; ao sair, mostra "1.850,50"; Salvar manda 1850.5. Travado com boleto emitido, como antes |
| Desmarcar perda › O cliente pagou | Campo Valor recebido | Vem com o perdido ("600,00"); a mesma máscara; mais que o perdido trava, menos avisa o que continua em aberto |
| Gerar boleto | Campo Desconto (R$) | A mesma máscara; vazio = sem desconto |

### Prints (correção)

| Tela | 1366 | 390 |
|---|---|---|
| Antes (PR B2) | `detalhe-receber-editar-1366.png` | `detalhe-receber-editar-390.png` |
| Depois | `detalhe-receber-valor-editar-1366.png` | `detalhe-receber-valor-editar-390.png` |

## Como ficou (PR C — Contas a pagar)

### O que mudou

- **O mesmo painel no pagar** (p00–p02). `detalhe-conta-pagar.tsx` usa os blocos de `painel-detalhe.tsx` (moldura,
  Bloco, Campo, ValorGrande, TabelaMovimentos, QuadroValores, Recolhivel) e o `PainelInformar` do PR B. Não há
  componente novo de moldura: só o lado da despesa.
  - Título "Detalhes da despesa" ou "Detalhes da parcela 2/3", com o número ao lado e os vínculos (NF, Pedido,
    Obra) e o selo "a confirmar" do valor estimado.
  - "Informações de lançamento": Fornecedor (ou o colaborador, no reembolso), Tipo de despesa (a origem: nota de
    compra, pedido, repetição, despesa de campo, veículo, comissão ou lançamento manual), Data de competência,
    Categoria, Centro de custo, Código de referência, Vencimento, Descrição e "Valor total" à direita. Depois, o que
    só o Frivo tem: Previsão de pagamento, Forma de pagamento, Conta de pagamento, Banco do fornecedor (quando há),
    Repetição e Obra.
  - Na parcela: "Informações sobre a competência", com o link para as parcelas, e "Valor da parcela".
  - "Informações detalhadas do pagamento": a tabela com Vencimento, Forma de pagamento, Conta, Valor R$,
    Juros/Multa R$, Desconto R$ e Situação (sem Tarifas). Cada pagamento é uma linha (o estornado, riscado); a parte
    em aberto é a última, com o relógio quando está agendada.
  - O quadro "Valor em aberto × Valor pago (R$)", sem a linha de Tarifas.
  - Avisos: agendado (com quem e quando) e o motivo do cancelamento.
  - Seções que abrem e fecham: Observações, Anexos, Categorias (o rateio), Parcelas (as irmãs, cada uma abre no
    mesmo painel), Boleto (linha formatada, código de barras, Copiar e o que a linha diz: emissor, valor e vencimento)
    e Histórico (os eventos de `conta_pagar_eventos`, mais criada, agendada, pagamentos e estornos).
- **Rodapé:** Voltar | Outras ações ▾ | Informar pagamento (só com a conta em aberto e a permissão).
- **Informar pagamento empilhado** (`&painel=pagar`), o mesmo `PainelInformar` do receber, com o tipo despesa:
  Valor da parcela, Data do pagamento, Forma, Conta, Valor pago, **Juros** e **Multa**, "Total Pago", Observações e
  Comprovante. O Valor pago vai até o saldo; juros e multa entram só com o saldo inteiro (D11) e vão juntos em
  `jurosMulta`, como o servidor já exige. O comprovante vai no pagamento, como antes.
- **API nova:** `GET /api/contas-pagar/[id]/detalhe` (Financeiro › visualizar), servida por
  `lib/financeiro/conta-pagar-detalhe-server.ts` (`detalheContaPagar`). O destino do reembolso (PIX ou conta) vem
  mascarado para quem não pode ver dados de pagamento. O comprovante não vem (é pesado): só `temComprovante`.
- **Lista:** clicar no Resumo do lançamento, no número ou no cartão (celular) abre o painel com `?conta=ID`, sem sair
  da lista. O ⋮ › Ver detalhes também. O ⋮ › Informar pagamento abre detalhe + painel numa entrada só.
- **A página antiga** `/financeiro/contas-pagar/[id]` só redireciona para `/financeiro/contas-pagar?conta=ID`. Assim,
  os links que já existem (nota de compra, custo real da obra, documento do veículo, despesas de campo, Extrato,
  Competência, conciliação e histórico) abrem o mesmo painel. `hrefContaPagar` não mudou; o novo
  `hrefDetalhePagar` aponta direto para a lista.
- **Ações:** `conta-pagar-acoes.tsx` virou o hook `useAcoesContaPagar` (o mesmo desenho do receber). O ⋮ da lista e
  o Outras ações ▾ do painel saem dos MESMOS itens, com as mesmas permissões. O botão "Informar pagamento" e o ⋮ da
  ficha antiga saíram com ela, e o modal antigo de pagamento (com o "confirmo juros ou multa") também.
- **Sem SQL.** O pagar não ganhou coluna.

### Decisões

- **Editar** abre a página de edição (`/financeiro/contas-pagar/[id]/editar`), e não um nível empilhado. O Editar
  do pagar é o formulário comum da despesa, que já tem as regras de repetição e rateio; empilhá-lo é um PR próprio.
  **Feito no PR E** (abaixo).
- **Desconto no pagamento** não existe no Frivo (`PagamentoContaPagar` não tem a coluna). A coluna "Desconto R$" fica,
  como no Conta Azul, com 0,00, e o painel Informar pagamento não pede desconto. Entrar com desconto pede SQL
  (aditivo, uma coluna): fica para um PR pequeno depois deste. **Feito no PR D** (abaixo).
- **Juros e Multa** são dois campos no Informar, mas o banco guarda a soma (`jurosMulta`). No quadro, a soma aparece
  em Juros, e Multas fica 0. Separar pede a mesma coluna nova do desconto. **Feito no PR D** (abaixo).
- **"Vincular a um boleto DDA"** não entra: o Frivo não tem DDA.
- **Outras ações do Informar** ("Confirmar e emitir recibo") não aparece no pagar: recibo é de quem recebe.
- **"Visualizar lançamento"** (o pai da parcela) não existe no pagar: as parcelas do Frivo apontam para a primeira,
  sem lançamento pai. No lugar, a seção Parcelas lista as irmãs, e cada uma abre no mesmo painel.
- **A regra do dinheiro** (parcial é aceito, conta não se apaga, cancelar deixa no histórico) era o ⓘ da ficha
  antiga e virou o ⓘ do "Valor total".
- **O `painel` não é filtro lembrado:** a lista do pagar e a do receber passam `[conta, painel]` como navegação ao
  `useListagemUrl`, então o painel aberto não volta sozinho na próxima visita.

### Interface do componente (estável)

```tsx
// O mesmo endereço do receber: ?conta=ID e o nível de cima (&painel=pagar)
const { id, abrir, fechar, painel, abrirPainel, abrirComPainel, fecharPainel } = useDetalheNaUrl({ inicial?, aceitar?, param? });

<DetalheContaPagar
  id={id} onFechar={fechar} onAbrirConta={abrir}
  onAlterada?={...} fundo?="[data-lista-x]"
  // opcionais, os três juntos: o nível empilhado no endereço (sem eles, o painel guarda o nível sozinho)
  painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} />

// As ações de uma conta a pagar, as mesmas no ⋮ da lista e no painel
const acoes = useAcoesContaPagar({ conta, contaPadraoId?, painel?, onPainel?, onAlterada? });
// acoes.itens(f, { comPagar?, onDetalhes? }), acoes.abrir("pagar" | "historico" | "recorrente" | "cancelar" | "estornar", { pagamentoId? }),
// acoes.agendar("agendar" | "desagendar"), acoes.modais, acoes.podeMexer, acoes.podeEstornar
<ContaPagarAcoes conta={...} contaPadraoId? onDetalhes? onPainel? />   // o ⋮ da lista
```

`PainelInformar` ganhou duas props opcionais (o receber não muda): `encargos` (os campos de encargo, na ordem; padrão:
receita Juros, Multa, Desconto e Tarifa; despesa Juros, Multa e Desconto) e `rotuloAnexos` (padrão "Anexos"). O
`motivoValor` passou a receber os encargos também: `motivoValor(valor, encargos)`. As regras do pagar estão em
`lib/financeiro/detalhe-lancamento.ts`: `motivoValorPagamento`, `corpoDoPagamento` e `movimentosDoPagar`.

### O que cada clique faz (PR C)

| Onde | Clique | O que acontece |
|---|---|---|
| Lista | Resumo do lançamento, número, cartão (celular) | Abre o painel por cima e empilha `?conta=ID`; a lista fica igual por baixo |
| Lista | ⋮ › Ver detalhes do lançamento | O mesmo |
| Lista | ⋮ › Informar pagamento | Abre detalhe + Informar numa entrada só (`?conta=ID&painel=pagar`); Cancelar volta para a lista |
| Lista | ⋮ › Editar lançamento / Adicionar boleto | Vai para a página de edição (no boleto, direto no campo) |
| Lista | ⋮ › Marcar / Desmarcar como agendado | `POST /api/contas-pagar/lote` com a conta; toast; atualiza |
| Lista | ⋮ › Histórico, Estornar, Repetir lançamento, Cancelar lançamento | Os modais de sempre (o cancelar pede o motivo; na repetida, até onde) |
| Nota de compra, obra, veículo, despesas de campo, Extrato, Competência | Número da conta | A página antiga redireciona para a lista com o painel aberto |
| Painel | Voltar, X, Esc, voltar do navegador | Fecha o painel; a lista volta como estava |
| Painel, título | NF / Pedido / Obra | Vai para a nota, o pedido ou a obra |
| Painel | ✎ Categoria, Centro de custo, Descrição | Edita ali (`PUT` só com o campo); com rateio, o lápis da categoria abre o Editar |
| Painel | "N informadas" (com rateio) / "Parcelas" | Abre a seção Categorias / Parcelas e rola até ela |
| Painel | Fornecedor do reembolso, "ficha do colaborador" | Vai para o cadastro do colaborador (na seção de pagamento, quando faltam os dados) |
| Painel, tabela (em aberto) | Ações › Informar pagamento | Abre o Informar por cima e empilha `&painel=pagar` |
| Painel, tabela (em aberto) | Ações › Marcar / Desmarcar como agendado | Pela rota do lote; o painel relê a conta (o relógio aparece ou some) |
| Painel, tabela (em aberto) | Ações › Editar | Vai para a página de edição |
| Painel, tabela (pagamento) | Ações › Estornar pagamento | Abre o estorno já com esse pagamento escolhido |
| Painel, tabela (pagamento) | Ações › Baixar comprovante | Baixa o arquivo (só aparece se o pagamento tem comprovante) |
| Painel, quadro | Seta | Mostra Descontos, Juros e Multas separados |
| Painel, rodapé | Outras ações › Adicionar anexos / Adicionar observação | Abre a seção e o campo |
| Painel, rodapé | Outras ações › os itens do ⋮ | Os mesmos da lista (sem Informar pagamento, que é o botão, e sem Ver detalhes) |
| Painel, rodapé | Informar pagamento | Abre o Informar por cima e empilha `&painel=pagar` |
| Painel | Observações › Inserir observação; Salvar / Cancelar | Grava a observação da conta (`PUT`) / fecha o campo |
| Painel | Anexos › Inserir anexos; Concluir | Envia e remove anexos na hora / fecha e relê |
| Painel | Parcela da lista de Parcelas | Abre essa parcela no mesmo painel (troca o endereço no lugar) |
| Painel | Copiar linha / Copiar código | Copia a linha digitável / o código de barras |
| Painel | ⓘ Valor total, Código de referência, Previsão | Dica |
| Painel | Seta de cada seção | Abre / fecha |
| Informar | Cancelar, X, Esc, voltar do navegador | Volta um nível (para o detalhe, ou para a lista se abriu da lista); nada é gravado |
| Informar | Valor pago | Menos que o saldo: aviso de parcial; mais: o motivo ("Lance a diferença em Juros ou Multa") e Confirmar apagado |
| Informar | Juros / Multa | Recalcula o "Total Pago"; com o Valor pago abaixo do saldo: motivo e Confirmar apagado |
| Informar | Data, Forma, Conta | Vão no pagamento (sem conta, o motivo aparece e nada é enviado) |
| Informar | Observações › Inserir observação | Abre o campo; o texto vai como observação do pagamento |
| Informar | Comprovante (a seção) › escolher arquivo | PDF ou imagem, até 3 MB; vai no pagamento |
| Informar | Seta de Observações / Comprovante | Abre / fecha |
| Informar, rodapé | Confirmar pagamento | `POST /pagamentos` com o valor que saiu e `jurosMulta`; toast (parcial ou quitada); atualiza; volta um nível. Erro: fica no painel |

### Conferido (11/12)

- Suíte inteira: 970 arquivos passaram (580 pulados, os de Postgres), 13.004 testes passaram (5.133 pulados), 0 falha.
- `tsc` limpo.
- Os testes que olhavam a ficha antiga (a página `[id]`, o modal de pagamento e o ⋮ da ficha) foram trocados para o
  painel e o ⋮ da lista; os de servidor (`leva-estoque-e21`, `decisoes-config-pg`) passaram a ler `detalheContaPagar`.
- `detalhe-pagar-ui`: 15 testes novos (abrir e fechar pelo endereço, blocos, Ações, agendado, parcela, Informar
  empilhado com Cancelar e Esc, parcial, juros e multa, erro do servidor, pagamentos, estorno, comprovante, boleto e
  só leitura).
- Com Postgres de verdade (`PG_TESTE_URL`): `decisoes-config-pg` (12 testes, com a rota nova: 200 para quem só vê o
  financeiro, 404 para outra empresa) e `decimal-paginas-pg`.

### Prints (PR C)

Dados fictícios do seed de demonstração, tirados com `node docs/financeiro/detalhe-prints.mjs` (o "antes" no código do
master, o "depois" neste branch). A parcela é a 1/3 da compra de compressores, marcada como agendada pelo próprio
script.

| Tela | 1366 | 390 |
|---|---|---|
| Antes: a ficha (outra página) | `detalhe-pagar-antes-pagar-ficha-1366.png` | `detalhe-pagar-antes-pagar-ficha-390.png` |
| Antes: o modal de pagamento | `detalhe-pagar-antes-pagar-pagamento-1366.png` | `detalhe-pagar-antes-pagar-pagamento-390.png` |
| Detalhes da despesa | `detalhe-pagar-depois-pagar-conta-1366.png` | `detalhe-pagar-depois-pagar-conta-390.png` |
| Ações ▾ da linha em aberto | `detalhe-pagar-depois-pagar-acoes-1366.png` | `detalhe-pagar-depois-pagar-acoes-390.png` |
| Parcela agendada | `detalhe-pagar-depois-pagar-parcela-1366.png` | `detalhe-pagar-depois-pagar-parcela-390.png` |
| Outras ações ▾ | `detalhe-pagar-depois-pagar-outras-acoes-1366.png` | `detalhe-pagar-depois-pagar-outras-acoes-390.png` |
| Conta paga | `detalhe-pagar-depois-pagar-paga-1366.png` | `detalhe-pagar-depois-pagar-paga-390.png` |
| Informar pagamento | `detalhe-pagar-depois-pagar-informar-1366.png` | `detalhe-pagar-depois-pagar-informar-390.png` |
| Informar, com juros e multa | `detalhe-pagar-depois-pagar-informar-juros-1366.png` | `detalhe-pagar-depois-pagar-informar-juros-390.png` |

## Como ficou (PR D — desconto e multa no pagamento do pagar)

O primeiro "depois" da varredura do PR C: o "Informar pagamento" do Contas a pagar pede Juros, Multa e Desconto,
como o do Conta Azul (p02), e o quadro e a linha do pagamento mostram cada um à parte.

### O que mudou

- **Banco** (`prisma/sql/2027-05-28_pagamento_multa_desconto.sql`, só aditivo e idempotente): duas colunas em
  `pagamentos_conta_pagar`, as duas `DECIMAL(12,2) NOT NULL DEFAULT 0`:
  - `multa`: a parte de `juros_multa` que é multa (juros = `juros_multa − multa`; `juros_multa` continua sendo a soma,
    então nada que já lê `juros_multa` muda);
  - `desconto`: o desconto que o fornecedor deu na quitação.
  Os pagamentos de hoje ficam com 0 nas duas (o que tinham de juros e multa continua contado como juros).
- **Informar pagamento**: os campos Juros, Multa e Desconto (sem Tarifa, que o Conta Azul não tem no pagar). "Total
  Pago" = Valor pago + Juros + Multa − Desconto.
- **Linha do pagamento**: Valor R$ = o que abateu a conta; Juros/Multa R$ e Desconto R$ à parte.
- **Quadro "Valor em aberto × Valor pago"**: Juros, Multas e Descontos separados (Juros = juros e multa − multa).
- **Linha do tempo, Histórico de pagamentos e Estornar**: dizem o desconto ("com R$ 25,00 de desconto"; no estorno,
  "Teve R$ 25,00 de desconto, que volta ao total da conta").

### Decisões

- **O desconto é o espelho do D11.** No pagar, `valor` é o dinheiro que saiu do banco, e os juros e a multa acima do
  saldo somam ao total da conta (D11). O desconto faz o contrário: sai do total da conta no mesmo momento, e o
  pagamento quita a conta com menos dinheiro. Assim `valor` continua sendo o que saiu do banco (saldo + juros + multa
  − desconto), e **extrato, saldo da conta bancária, conciliação e fluxo de caixa não mudam** (conferido com os testes
  de Postgres deles). O estorno desfaz o pagamento inteiro: os juros e a multa saem do total, e o desconto volta.
- **Desconto só na quitação**, como os juros e a multa (D11): desconto em pagamento parcial deixaria um saldo que não
  fecha. A tela avisa ("Juros, multa e desconto entram só no pagamento do saldo inteiro") e o servidor recusa com 409
  se, com o desconto, o pagamento não fechar o saldo de agora (o saldo mudou desde que a tela abriu).
- **A mesma regra na tela e no servidor**: `motivoValorPagamento` e `corpoDoPagamento`
  (`lib/financeiro/detalhe-lancamento.ts`) na tela; `conferirEncargosPagamento` e `ajusteDoTotal`
  (`lib/financeiro/pagamento-pagar.ts`) no servidor. Sem desconto, o servidor segue exatamente o D11 de antes (quem
  manda só `jurosMulta`, como a conciliação e o boleto, não muda).
- **A multa é parte de `jurosMulta`** (não passa dela; 400 se passar), como no recebimento (PR B).
- **O "Valor total" da despesa** mostra o total depois do desconto, como já mostra depois dos juros (D11).

### Interface do componente

Nada muda na interface de `PainelInformar` (o padrão da despesa já era Juros, Multa e Desconto; o pagar deixou de
passar `encargos={["juros", "multa"]}`). Em `DetalhePagar.pagamentos`, dois campos novos: `multa` e `desconto`
(números, 0 quando não há). `GET /api/contas-pagar/[id]/pagamentos` devolve os dois; o POST aceita `multa` e
`desconto` (opcionais) e o estorno devolve `desconto`.

### O que cada clique faz (PR D)

| Onde | Clique | O que acontece |
|---|---|---|
| Informar pagamento | Campo Desconto | Tira do "Total Pago". Com o Valor pago menor que o saldo, avisa e trava o Confirmar |
| Informar pagamento | Campo Multa | Soma ao "Total Pago"; vai gravada à parte (e dentro de juros e multa) |
| Informar pagamento | Confirmar pagamento (com desconto) | POST com `valor` = o que sai do banco, `jurosMulta`, `multa` e `desconto`; o servidor confere contra o saldo de agora, tira o desconto do total e quita a conta; o painel volta ao detalhe e a lista recarrega |
| Informar pagamento | Confirmar, com o saldo mudado | 409: o erro fica no painel e nada é lançado |
| Painel, linha do pagamento | Ações ▾ › Estornar pagamento | Estorna (motivo obrigatório): juros e multa saem do total, o desconto volta, e o saldo reabre |
| Painel, quadro | Seta | Mostra Descontos, Juros e Multas separados |

### Conferido (11/12)

- `tsc` limpo.
- Unidade: `detalhe-lancamento` (desconto só na quitação, nunca negativo, total acima de zero, corpo do POST em
  centavos exatos, quadro), `decisoes-pagar` (`conferirEncargosPagamento` e `ajusteDoTotal`).
- Tela: `detalhe-pagar-ui` (os três campos; desconto parcial travado; o POST e o aviso; a linha e o quadro com
  desconto).
- Com Postgres de verdade (`PG_TESTE_URL`): `decisoes-pagar-pg` (desconto na quitação, juros + multa + desconto depois
  de um parcial, 409 no parcial, 400 na multa maior que juros e multa, estorno devolvendo o total),
  `sql-pagamento-multa-desconto` (o SQL só aditivo, idempotente e igual ao `prisma db push`) e os de extrato,
  conciliação, ações em lote, histórico, fluxo e lista do pagar (18 arquivos, 146 testes), sem mudança.

### Prints (PR D)

| Tela | 1366 | 390 |
|---|---|---|
| Antes: Informar pagamento só com Juros e Multa (PR C) | `detalhe-pagar-depois-pagar-informar-juros-1366.png` | `detalhe-pagar-depois-pagar-informar-juros-390.png` |
| Informar, com juros, multa e desconto | `detalhe-pagar-desconto-pagar-informar-desconto-1366.png` | `detalhe-pagar-desconto-pagar-informar-desconto-390.png` |
| Despesa paga com desconto (linha e quadro) | `detalhe-pagar-desconto-pagar-paga-desconto-1366.png` | `detalhe-pagar-desconto-pagar-paga-desconto-390.png` |

### Antes do merge

Rodar `prisma/sql/2027-05-28_pagamento_multa_desconto.sql` no banco de produção (é só aditivo: duas colunas com
padrão 0):

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-28_pagamento_multa_desconto.sql
```

## Como ficou (PR E — Editar lançamento empilhado no pagar)

O segundo "depois" da varredura do PR C: o Editar do Contas a pagar abre por cima do detalhe, como o do receber
(PR B2) e o do Conta Azul, em vez de levar para a página de edição.

### O que mudou

- **O Editar virou o segundo nível empilhado** (`?conta=ID&painel=editar`). Abre pelo rodapé "Editar" do detalhe,
  pelo Ações ▾ da linha da tabela do detalhe e pelo ⋮ / Ações ▾ da lista. As regras do endereço são as do PR B/B2:
  do detalhe, Voltar, X, Esc e o voltar do navegador voltam um nível; da lista, é uma entrada só.
- **O formulário é o mesmo da página** (`EditarDespesa`, o formulário comum da despesa): Fornecedor, Data de
  competência, Descrição, Valor, Categoria, Centro de custo, Código de referência, rateio, Obra, Condição de
  pagamento, boleto, repetição, Observações e Anexo, com as mesmas travas. Nada da regra de edição foi copiado.
- **Rodapé fixo no fim do painel:** Voltar | Mais ▾ (Salvar e informar pagamento) | Salvar.
  - "Salvar" grava (`PUT /api/contas-pagar/[id]`, o mesmo da página), avisa, atualiza a lista e volta para o detalhe.
  - "Salvar e informar pagamento" grava e troca o Editar pelo Informar pagamento no mesmo nível
    (`painel=editar` vira `painel=pagar`).
- **"Adicionar boleto"** (Outras ações / Ações ▾) abre o mesmo Editar já rolado até o campo do boleto, com o foco na
  linha digitável. Antes levava para a página de edição.
- **Rota nova `GET /api/contas-pagar/[id]/editar`** (permissão `financeiro.fluxoCaixa`, a mesma da página): devolve
  a conta no formato do formulário, o título ("Editar lançamento" ou "Editar parcela n/N") e o subtítulo. 404 quando
  a conta não é da empresa; 409 com o motivo quando a conta não se edita (paga ou cancelada). A regra saiu
  da página para `dadosDoEditarPagar` (`lib/financeiro/conta-pagar-editar-server.ts`), que a página e a rota usam.
- **A página `/financeiro/contas-pagar/[id]/editar` continua** (link direto, favoritos, o atalho de outras telas) e
  usa a mesma função; conta que não se edita volta para o detalhe, como antes.

### Decisões

- **Mesmo formulário, e não um formulário novo do painel.** O Editar do pagar é o formulário comum da despesa, com a
  repetição e o rateio. Copiar os blocos do Conta Azul num componente novo duplicaria essas regras. O
  `FormLancamento` ganhou o modo `noPainel` (Voltar e Salvar avisam o painel em vez de navegar); fora dele, nada muda.
- **"Pago" na Condição de pagamento** (o Conta Azul baixa a conta ao salvar) virou "Mais ▾ › Salvar e informar
  pagamento", como no receber (PR B2): o pagamento passa pelo Informar, com data, conta, juros, multa e desconto.
- **Conta que não se edita:** o painel mostra o motivo que o servidor deu (409) e só o Voltar. Os botões que abrem
  o Editar já somem nesses casos; o 409 cobre a conta que mudou com a tela aberta.

### Interface do componente

`ContaPagarAcoes` e `useAcoesContaPagar` aceitam `"editar"` e `"boleto"` em `abrir(...)`; os dois pedem
`onPainel("editar")` (ou empilham sozinhos quando o detalhe não passa `onPainel`). Quem usa o painel no Extrato e na
Competência não precisa mudar nada: o `DetalheContaPagar` e o `useDetalheNaUrl` (`PAINEIS = receber | pagar | editar`)
são os mesmos. `EdicaoLancamento.noPainel` (opcional) é o ponto novo do formulário.

### O que cada clique faz (PR E)

| Onde | Clique | O que acontece |
|---|---|---|
| Detalhe, rodapé | Editar | Abre o Editar por cima e empilha `&painel=editar` |
| Detalhe, tabela | Ações ▾ › Editar | O mesmo |
| Detalhe / lista | Outras ações / Ações ▾ › Adicionar boleto | O mesmo, rolado até o boleto e com o foco na linha digitável |
| Lista | ⋮ / Ações ▾ › Editar lançamento | Abre detalhe + Editar numa entrada só (`?conta=ID&painel=editar`) |
| Editar | Voltar, X, Esc, voltar do navegador | Volta um nível (para o detalhe, ou para a lista se abriu da lista); nada é gravado |
| Editar | Campos, rateio, repetição, Observações, Anexo | Os mesmos da página de edição, com as mesmas travas |
| Editar, rodapé | Salvar | `PUT /api/contas-pagar/[id]`; toast; a lista recarrega; volta para o detalhe. Erro: fica no Editar |
| Editar, rodapé | Mais ▾ › Salvar e informar pagamento | Grava e abre o Informar pagamento no lugar do Editar |
| Editar (conta que não se edita) | Voltar | O painel mostra o motivo do servidor (409) e volta um nível |

### Conferido (11/12)

- `tsc` limpo.
- Tela: `detalhe-pagar-ui` (5 testes novos: abre e volta com Voltar/Esc; Salvar faz o PUT e volta ao detalhe;
  Mais › Salvar e informar abre `painel=pagar`; Adicionar boleto abre o Editar com o campo do boleto; 409 com o
  motivo e o Voltar), `padronizacao-leva8a-ui`, `contas-pagar-ui` e `pontas-soltas-pr3` atualizados (os itens
  deixaram de ser links).
- Com Postgres de verdade (`PG_TESTE_URL`): `decisoes-config-pg` (a rota devolve o mesmo que `dadosDoEditarPagar`;
  409 na conta paga e na cancelada; 403 sem permissão; 404 de outra empresa).
- Suíte inteira (sem Postgres): 971 arquivos passaram (580 pulados), 13.019 testes, nenhuma falha.

### Prints (PR E)

| Tela | 1366 | 390 |
|---|---|---|
| Antes: a página de edição | `detalhe-pagar-editar-antes-pagar-editar-pagina-1366.png` | `detalhe-pagar-editar-antes-pagar-editar-pagina-390.png` |
| Editar lançamento empilhado | `detalhe-pagar-editar-pagar-editar-1366.png` | `detalhe-pagar-editar-pagar-editar-390.png` |
| Mais ▾ (Salvar e informar pagamento) | `detalhe-pagar-editar-pagar-editar-mais-1366.png` | `detalhe-pagar-editar-pagar-editar-mais-390.png` |

## Diferenças com o Conta Azul (varredura)

Esta varredura saiu da comparação com os prints e com a descrição acima, não de clicar no Conta Azul ao vivo. O que
precisa de conferência ao vivo está marcado assim.

Legenda: **PR A** = corrigido aqui; **PR B** = Informar recebimento empilhado (juros, multa, desconto, tarifa), feito;
**PR B2** = Editar lançamento empilhado, feito;
**PR C** = Contas a pagar, feito; **PR D** = desconto e multa à parte no pagamento do pagar, feito;
**PR E** = Editar empilhado no pagar, feito; **depois** = PR pequeno a seguir; **fica** = diferença aceita, com o motivo.

| Tela | Diferença | Onde |
|---|---|---|
| Detalhe | Gaveta estreita à direita em vez de painel de largura total | PR A |
| Detalhe | Ordem e nomes dos blocos diferentes do Conta Azul | PR A |
| Detalhe | Sem "Ações ▾" na linha do recebimento | PR A |
| Detalhe | Sem o quadro "Valor em aberto × Valor recebido" | PR A |
| Detalhe | Rodapé sem a ação principal (Informar recebimento / Emitir recibo) | PR A |
| Detalhe | Parcela sem "Informações sobre a competência" e sem "Outras ações ▾" | PR A |
| Detalhe | Sem lápis em Categoria, Centro de custo e Descrição | PR A |
| Detalhe | Sem "Inserir observação" / "Inserir anexos" no próprio detalhe | PR A |
| Detalhe | Origem como seção, e não ao lado do título | PR A |
| Detalhe | Endereço sem o parâmetro empilhado; o voltar do navegador não fechava a gaveta | PR A |
| Detalhe | "Tipo de receita" = Venda | fica (o Frivo não tem venda; vale a origem, ver Decisões) |
| Detalhe | Recebida: "Editar recebimento" e "Enviar cobrança" | fica: editar recebimento = estornar e informar de novo; enviar cobrança é aviso de pendência (ver Decisões) |
| Detalhe | Multas e Tarifas separadas de Juros e Desconto | PR B (feito) |
| Detalhe | Níveis empilhados (Detalhe → Informar/Editar com voltar de um nível) | PR B (Informar) e PR B2 (Editar), feitos |
| Detalhe | "Editar lançamento" na parcela edita o lançamento inteiro | fica (o Frivo edita a parcela; o lançamento parcelado não se edita) |
| Detalhe | "Desfazer conciliação" | fica ("Estornar recebimento" no Frivo) |
| Lista | Dica no "Resumo do lançamento" | PR A |
| Lista | Clique na linha abre o detalhe sem navegar | PR A (já abria sem navegar; agora com `?conta=` no histórico) |
| Lista | Período lembrado entre os dias (o Frivo lembra só no mesmo dia) | fica (regra da casa; ver Decisões) |
| Lista | Colunas e ordenação do Conta Azul | já igual (PR 6); conferir ao vivo |
| Filtros | "Mais filtros": os 12 do Conta Azul, com os nomes e na ordem dele | feito (print do CA de 11/12; ver "Mais filtros e Ações em lote do receber" no fim) |
| Nova receita | Campos e parcelamento | já igual (PR 5/6); conferir ao vivo |
| Editar | Painel "Editar lançamento" (Saldo em aberto, Condição de pagamento, Previsão com Juros/Multa/Desconto/Tarifa, Salvar ▾) | PR B2 (feito; "Recebido" virou "Salvar e informar recebimento"; encargos previstos ficam, ver Decisões do PR B2) |
| Informar recebimento | Painel "Informações do recebimento" com Juros, Multa, Desconto e Tarifa obrigatórios e "Total Recebido"; "Confirmar e emitir recibo" | PR B (feito) |
| Ações em lote | Itens e ordem (Renegociar em 2º; "Alterar vencimento e/ou previsão") | feito (print do CA de 11/12; o fim do menu do CA ficou fora do print) |
| Relatórios | Relação de contas a receber (PDF do filtro) | já existe (PR 8); conferir ao vivo |
| Importar | Importar por planilha | já existe (PR 9); conferir ao vivo |
| Imprimir | Impressão da lista | já existe (PR 8); conferir ao vivo |
| Contas a pagar | Todo o detalhe acima, com Fornecedor, "Detalhes da despesa", "Valor pago", Desconto R$ (sem Tarifas), Agendado | PR C (feito) |
| Contas a pagar | "Ver detalhes" leva a outra página (`/financeiro/contas-pagar/[id]`) | PR C (feito: a página redireciona para a lista com o painel) |
| Contas a pagar | Informar pagamento empilhado, com Juros e Multa e "Total Pago" | PR C (feito) |
| Contas a pagar | Desconto no pagamento (e Juros separado de Multa no quadro) | PR D (feito: `multa` e `desconto` em `PagamentoContaPagar`, SQL só aditivo) |
| Contas a pagar | Editar lançamento empilhado | PR E (feito: o mesmo formulário da página, por cima do detalhe; "Pago" virou "Salvar e informar pagamento") |
| Contas a pagar | "Visualizar lançamento" da parcela | fica (o pagar não tem lançamento pai; a seção Parcelas lista as irmãs) |
| Contas a pagar | "Vincular a um boleto DDA" | fica (o Frivo não tem DDA) |

## Mais filtros e Ações em lote do receber (12/12)

Comparado com os prints do Conta Azul de 11/12 (o menu "Mais filtros" e o menu "Ações em lote" do Contas a
receber). Os prints do CA são só referência e não entram no repositório.

**Mais filtros.** O CA tem 12, nesta ordem: Cliente, Categoria, Centro de custo, Data do lançamento, Forma de
recebimento, Origem do lançamento, Previsão de recebimento, Recebimento, Recorrência, Situação, Valor da parcela e
Data de cadastro. O Frivo agora tem os 12, com os mesmos nomes e na mesma ordem. Depois deles vêm os dois que só o
Frivo tem: Aviso ao cliente e Mostrar cancelados.

- **Novos:** Recebimento, Recorrência e Data de cadastro.
- **Renomeados:** "Origem" virou "Origem do lançamento", "Status" virou "Situação" e "Valor (de / até)" virou
  "Valor da parcela".
- **Mudança de significado:** antes, "Data do lançamento" (`lancDe`/`lancAte`) filtrava pela data em que a conta
  foi criada. Agora filtra pela competência e, quando a conta não tem competência, pelo vencimento, como o
  lançamento do CA. A data em que a conta foi criada virou "Data de cadastro" (`cadDe`/`cadAte`). Um link antigo
  com `lancDe` passa a filtrar pela competência.
- **Contas a pagar:** ainda usa `lancDe` como data de criação. Precisa do mesmo ajuste quando for conferido (item 13
  da passagem).

**O que cada clique faz (Mais filtros)**

| Filtro | O que o clique faz | Parâmetro na URL | Onde filtra |
|---|---|---|---|
| Cliente | busca e escolhe o cliente | `clienteId` | `clienteId` |
| Categoria | escolhe a categoria (as inativas também) | `categoria` | a categoria da conta |
| Centro de custo | escolhe o centro | `centro` | o rateio por centro |
| Data do lançamento | de / até | `lancDe`, `lancAte` | `dataCompetencia`; sem ela, `dataVencimento` |
| Forma de recebimento | escolhe a forma | `forma` | `formaPagamento` |
| Origem do lançamento | escolhe a origem (Lançamento manual, Contrato, Medição, OS ou orçamento, Renegociação, Repetição, Obra) | `origem` | os documentos de origem da conta |
| Previsão de recebimento | de / até | `prevDe`, `prevAte` | `previsaoRecebimento` |
| Recebimento | de / até | `recDe`, `recAte` | `dataRecebimento` |
| Recorrência | Todas / Sim / Não | `recorrencia=SIM` ou `NAO` | `recorrenciaId` preenchido ou vazio |
| Situação | os chips (Previsto, A vencer… Cancelado) | `status` | a situação mostrada |
| Valor da parcela | de / até | `valorMin`, `valorMax` | `valor` |
| Data de cadastro | de / até | `cadDe`, `cadAte` | `criadoEm` (dia de Brasília) |
| Aviso ao cliente | vencidas sem aviso | `aviso` | o aviso de pendência |
| Mostrar cancelados | liga e desliga | `cancelados=1` | inclui as canceladas |

Cada filtro também entra no texto do filtro da Relação de contas a receber (o PDF) e da impressão
(`textoDoFiltroReceber`), com os mesmos nomes.

**Ações em lote.** O print do CA mostra, nesta ordem: Download de cobrança, Renegociar, Definir como recebido,
Definir como em aberto, Alterar vencimento e/ou previsão, Alterar valor e Alterar conta. O resto do menu ficou fora
do print. O Frivo agora segue essa ordem e termina com Cancelar.

| Item | O que o clique faz |
|---|---|
| Download de cobrança | baixa um PDF com a cobrança das contas marcadas em aberto (já existia) |
| Renegociar (novo no menu) | abre a mesma renegociação do link "Renegociar" da faixa. Sem contas do mesmo cliente, ou com conta que não se renegocia, mostra o motivo na faixa |
| Definir como recebido | baixa as contas marcadas, com o resumo de quem fica de fora (já existia) |
| Definir como em aberto | estorna o recebimento das marcadas (já existia) |
| Alterar vencimento e/ou previsão | abre a janela com Vencimento ou Previsão de recebimento; só o nome mudou ("ou" virou "e/ou", como no CA) |
| Alterar valor | abre a janela do valor novo (já existia) |
| Alterar conta | abre a escolha da conta financeira (já existia) |
| Editar (novo, print do CA de 11/12) | com 1 conta marcada, abre o Editar dela por cima do detalhe (o mesmo do ⋮ › Editar; Voltar cai no detalhe). Com 2 ou mais, fica apagado com "marque 1 conta": a edição de várias de uma vez não existe no Frivo |
| Cancelar | cancela as marcadas, com motivo (já existia) |

O link "Renegociar" da faixa continua onde estava.

**Acertos do print do CA de 11/12** (receber e pagar):
- A coluna "Forma de pagamento" do receber passou a "Forma de recebimento", o nome do CA.
- No pagar, o filtro "Valor da parcela (de / até)" passou a "Valor da parcela", como no CA e no receber. Os dois
  campos (de e até) continuam dentro dele.
- O lote do pagar ganhou o mesmo **Editar**, no mesmo lugar (antes do Cancelar). Na despesa já paga, o Editar abre e
  mostra o motivo ("Conta já paga não muda: lance um estorno ou um ajuste."), como o ⋮ › Editar lançamento.

| Tela (1366) | Antes | Depois |
|---|---|---|
| Receber: 1 marcada, o lote aberto | `prints/antes-receber-lote1-1366.png` | `prints/depois-receber-lote1-1366.png` |
| Receber: lote › Editar | (não havia) | `prints/depois-receber-lote-editar-1366.png` |
| Pagar: 1 marcada, o lote aberto | `prints/antes-pagar-lote1-1366.png` | `prints/depois-pagar-lote1-1366.png` |
| Pagar: lote › Editar | (não havia) | `prints/depois-pagar-lote-editar-1366.png` |
| Pagar: Mais filtros (Valor da parcela) | `prints/antes-pagar-valor-parcela-1366.png` | `prints/depois-pagar-valor-parcela-1366.png` |

**Conferido no servidor local (demonstração, 12/12):**
- Recebimento 09/12 a 09/12: a lista foi de 11 para 6 contas.
- Data de cadastro em 2020: nenhuma conta.
- Data do lançamento em dezembro: as 11 contas.
- Recorrência Sim: nenhuma (a demonstração não tem receita recorrente; o teste com PostgreSQL cobre esse caso).
  Recorrência Não: as 11.
- Lote › Renegociar com duas contas do Hotel Ipê Real: abriu "Renegociar — Hotel Ipê Real".
- Lote › Renegociar com clientes diferentes: avisou "Escolha contas do mesmo cliente."

**Prints (1366 e 390, empresa de demonstração)**

| Tela | Antes | Depois |
|---|---|---|
| Mais filtros aberto | `prints/antes-receber-filtros-*.png` | `prints/depois-receber-filtros-*.png` |
| Ações em lote aberto (duas marcadas) | `prints/antes-receber-lote-*.png` | `prints/depois-receber-lote-*.png` |

Para gerar: `node docs/financeiro/paridade-prints.mjs <antes|depois> receber-filtros,receber-lote`.
