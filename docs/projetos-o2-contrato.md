# Projetos / obras — O-2, PR A: a planilha do contrato

A O-1 trouxe a obra, as etapas e as OS (`docs/projetos-o1.md` e `docs/projetos-o1-os.md`). Este PR traz:
- a **planilha do contrato**, numa aba própria: o que foi vendido, em capítulos e itens;
- a importação do Excel e do CSV;
- a exportação para Excel e a cópia de outra obra;
- a trilha de cada alteração de valor;
- as **etapas com valor**, para a obra simples sem planilha;
- a **quantidade executada informada pelo técnico no app**, ao concluir a atividade da OS de obra.

A planilha de custo, as composições, a mão de obra prevista e o resultado previsto ficam para o PR B.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-14_projetos_o2_planilhas.sql`, por cima dos SQLs da O-1.
- **Duas tabelas novas** (`projeto_capitulos`, `projeto_itens`).
- **Uma coluna opcional** em tabela da própria obra (`projeto_etapas.valor`).
- **Nenhum enum**, nenhuma linha alterada e nenhum perfil tocado.
- **Conferido:** aplicado duas vezes, dá exatamente o schema do Prisma (`sql-projetos-o2`).

Prints com dados fictícios em `docs/prints/projetos-o2-contrato/`, a 390 px e a 1366 px.

## Banco

As duas planilhas da obra usam as mesmas tabelas. A coluna `planilha` diz qual é: `CONTRATO` (este PR) ou `CUSTO` (PR B).

| Tabela | Coluna | Para quê |
|---|---|---|
| `projeto_capitulos` | `ordem`, `codigo`, `nome` | O capítulo, na ordem da planilha. |
| | `grupo` | Só na planilha de custo (PR B): material, mão de obra, terceiros, indiretos ou impostos. |
| `projeto_itens` | `codigo`, `descricao`, `unidade`, `quantidade`, `valor_unitario` | O item. O total é a quantidade × o valor unitário, com 2 casas. |
| | `etapa_id` | A etapa que o item mede (opcional). Apagar a etapa só solta o item. |
| | `origem`, `aditivo_id` | Hoje todo item nasce `CONTRATO`. O aditivo da O-6 grava `ADITIVO`. |
| | `produto_id`, `cargo_id`, `pessoas`, `dias`, `custo_dia_origem` | Da planilha de custo (PR B). Na do contrato ficam vazios. |
| `projeto_etapas` | `valor` | O valor da etapa no contrato, para a obra simples. |

## A aba "Planilha do contrato"

**No computador**, uma grade rápida, sem formulário:
- **A grade:**
  - capítulo com código, nome e subtotal;
  - item com código, descrição, unidade, quantidade, preço unitário, total e etapa;
  - cabeçalho fixo e rolagem dentro da grade (cabe em 1200–1366 px).
- **O teclado:**
  - **Enter** ou **↓** desce na mesma coluna, e **↑** (ou Shift+Enter) sobe, passando de um capítulo para o outro;
  - **Enter na última linha** cria outra;
  - **Alt+↑/↓** move a linha;
  - **colar** várias linhas copiadas de uma planilha preenche a partir da célula, nas colunas da grade, e cria as linhas
    que faltam;
  - os números aceitam `1.234,56`, `1234.56` e `R$ 75,00`.
- **Totais ao vivo:** o total do item, o subtotal do capítulo e o total da planilha.
- **Divergência:** quando o total difere do valor fechado (mais de 1 centavo), aparece "O total da planilha está R$ X acima
  (abaixo) do valor fechado." É só um aviso: salvar não é bloqueado.
- **Salvar planilha** grava a grade inteira de uma vez. As linhas vazias saem.
- **Erro no campo:**
  - a célula fica marcada;
  - um resumo lista cada erro com capítulo, linha e coluna, e o clique leva à célula;
  - o erro do servidor (por exemplo, uma etapa que não existe mais) volta para a célula certa.
- **Alteração de outra pessoa:** se alguém salvou a planilha depois que a tela abriu, o servidor recusa e a tela oferece
  **Recarregar**. Uma pessoa nunca grava por cima da outra, nem com dois "Salvar" ao mesmo tempo, porque há uma trava por
  obra e planilha.
- **Sair sem salvar** pede confirmação, como nos outros formulários.

**No celular:** só leitura, com os capítulos, os itens, os subtotais e o total.

**Sem Projetos › Editar:** a mesma grade, só leitura. Exportar continua disponível.

**Vazia:** "Sem planilha do contrato". Se as etapas têm valor, aparece também "A obra usa as etapas com valor: R$ X".

## Importar do Excel

**Importar planilha** aceita `.xlsx` e `.csv`, com o leitor da casa (`lib/folha/planilha`).

1. **Ler o arquivo.**
   - O cabeçalho é achado nas 15 primeiras linhas, mesmo com o título da planilha em cima.
   - As colunas são ligadas pelo nome: Item/Código, Descrição/Discriminação, Und, Quant., Preço unitário, Preço total e
     Capítulo.
2. **Ligar colunas**, com a tela de ligar colunas que já existe.
   - Abre sozinha quando falta a coluna de descrição.
   - Também abre pelo link "Ligar colunas" na prévia.
3. **Prévia.** Mostra quantos itens, quantos capítulos, o total e os **erros por linha**, com o número da linha no arquivo
   original. Dá erro:
   - a linha sem descrição;
   - a quantidade ou o valor que não são números;
   - o total que não confere com quantidade × unitário.
4. **Acrescentar** ao que já existe ou **Substituir** a planilha. Depois, **Pôr na planilha**: os itens entram na grade e a
   pessoa confere e salva. A importação não grava sozinha.

As regras de leitura:
- **Capítulo:**
  - com a coluna Capítulo ligada, ela manda;
  - sem ela, a linha só com descrição (sem quantidade, valor e total) é um capítulo, como em "1 DUTOS" seguido de "1.1 …";
  - o item sem capítulo vai para "Itens importados".
- **Linhas ignoradas** (contadas na prévia): as vazias e as de total ou subtotal.
- **Números:**
  - a célula numérica do Excel é lida como número (1,234 continua 1,234);
  - o texto passa pela leitura brasileira ("1.250" é mil duzentos e cinquenta; "12,40" é doze e quarenta).
- **Limite:** 2 MB e 3.000 itens por planilha.

## Exportar, copiar e trilha

- **Exportar planilha** (menu Mais), em `.xlsx`:
  - os capítulos, os itens, o subtotal de cada capítulo e o total;
  - o nome do arquivo é `OBR-N-planilha-contrato.xlsx`;
  - o texto que começa com `=` é exportado como texto, para não virar fórmula;
  - o arquivo exportado pode ser importado de volta.
- **Copiar de outra obra** (menu Mais):
  - lista só as obras da empresa que têm planilha;
  - **substitui** a planilha atual e, se já houver itens, pergunta antes;
  - a etapa vai para a etapa de mesmo nome nesta obra; sem ela, o item fica sem etapa;
  - deixa **uma linha** na trilha, com o total.
- **Trilha da obra** ("Alterou a planilha do contrato"): só o que muda **valor**.
  - Entram: o item novo (quantidade × preço), o item excluído (com o total), a quantidade e o preço alterados, e o total
    antes e depois.
  - Mudar só descrição, código, ordem ou etapa deixa uma linha: "Organização alterada…".
  - Salvar sem mudar nada não grava trilha.
  - Mais de 30 alterações de uma vez: as 30 primeiras e "e mais N alterações".

## Obra simples: etapas com valor

A etapa ganhou o campo **Valor no contrato (R$)**, opcional, com trilha.
- A obra que não precisa de planilha usa as etapas com valor.
- O total delas aparece na aba da planilha vazia.
- A medição (O-3) vai medir contra a planilha do contrato ou, sem ela, contra as etapas com valor.

## O item ligado à etapa

Cada item do contrato pode apontar a etapa que ele mede (coluna Etapa da grade).
- Só etapas da própria obra são aceitas.
- Excluir a etapa solta o item.
- É a base da medição da O-3: o que a etapa executou mede os itens dela.

## A quantidade executada no app do técnico

Pedido do dono para esta fase.
- **Ao concluir a atividade de uma OS de obra** cuja etapa tem quantidade prevista, o app mostra **um campo só**:
  - o rótulo é "Quantidade executada (aparelhos, opcional)", com a unidade da etapa;
  - embaixo, o previsto da etapa;
  - o que já foi informado vem preenchido.
- **É opcional.** Vazio, conclui sem quantidade.
- **Número inválido:** o erro aparece no campo e o botão fica travado até corrigir.
- **Fora de obra** ou etapa sem quantidade prevista: o campo não aparece.
- **Offline e idempotente:** a quantidade vai na mesma operação de concluir (`quantidadeObra`), pela fila do aparelho. A
  fila reenviada não grava de novo, porque cada operação tem um id.
- **No servidor:**
  - depois que a atividade é concluída, a quantidade vai para a OS na obra (`projeto_os.quantidade_executada`);
  - fica no histórico da OS e na trilha da obra, com "(informada no app, ao concluir)";
  - nunca trava a conclusão: módulo desligado, obra inativa ou OS fora de obra só não registram.
- **O escritório continua corrigindo** na OS ou na obra, com trilha, como na O-1.

## Permissões

Sem permissão nova neste PR. Nenhum perfil foi alterado.

| Ação | Permissão |
|---|---|
| Ver e exportar a planilha do contrato | Projetos › Visualizar |
| Salvar, importar e copiar | Projetos › Editar |
| Planilha de custo | Ainda fechada: a rota responde 404 até o PR B, que traz a permissão de ver custo |
| Quantidade no app | Quem conclui a atividade (o técnico da atividade) |

Tudo é filtrado pela empresa: outra empresa recebe 404 na obra, na cópia e na lista de origens.

## Testes

- **`projetos-planilha-regras`** (puro):
  - números pt-BR e não, totais, divergência;
  - erro por campo, limite de itens, pessoas × dias;
  - trilha do valor;
  - importação (cabeçalho, ligação, capítulos, erros por linha, célula numérica) e colagem.
- **`projetos-planilha-pg`** (PostgreSQL real, rotas reais):
  - salvar (ordem, subtotais, etapa, origem, o custo que não entra);
  - trilha, 409 e dois "Salvar" juntos;
  - erro no campo, obra inativa, permissões, a planilha de custo fechada, multiempresa;
  - **importação dos arquivos de exemplo de verdade** (`tests/fixtures/obra-planilha-contrato.xlsx`, feito fora do sistema,
    e `.csv`), com ligação escolhida e arquivos inválidos;
  - exportar (lido de volta e reimportado), copiar, etapa com valor.
- **`projetos-planilha-ui`** (DOM real):
  - grade, totais ao vivo e divergência;
  - teclado, colar, erro na célula, resumo clicável, erro do servidor na linha certa, Recarregar;
  - vazio, só leitura, celular;
  - importar (prévia, ligar colunas, acrescentar e substituir) e copiar.
- **`projetos-o2-app-ui`** (DOM real, banco do aparelho e motor reais): o campo no app, o valor na operação, sem sinal,
  inválido, preenchido, quando não aparece.
- **`projetos-os-pg`:** a quantidade pela fila do app (`/api/tecnico/sync`), a trilha do campo, a fila repetida, a correção
  do escritório, o que não grava.
- **`sql-projetos-o2`:** duas vezes por cima da O-1, igual ao Prisma, os CASCADE e SET NULL, e que é só aditivo.
- **Testes antigos que mudaram de propósito:**
  - `projetos-os-pg`: o cartão do app traz a quantidade da etapa;
  - `projetos-ui`, `projetos-os-ui` e `projetos-regras`: a etapa tem `valor`;
  - `sql-projetos-o1` e `sql-projetos-o1-os`: aplicam também o SQL da O-2 (a ordem de produção) antes de comparar com o
    Prisma, que agora tem `projeto_etapas.valor`;
  - `implantacao-5`: as relações novas (`projetoItens` no produto e na função) têm nome no motivo do desfazer.

## Decisões de produto (para o dono confirmar)

1. **A divergência entre o total da planilha e o valor fechado só avisa**, não bloqueia salvar, porque a obra pública pode
   ter o valor fechado diferente da soma por arredondamento do edital. A tolerância é de 1 centavo.
2. **A importação não grava sozinha:** põe na grade e a pessoa confere e salva. As linhas com erro ficam de fora, listadas
   na prévia com o número da linha.
3. **Copiar de outra obra substitui** a planilha (com pergunta) e não mescla. Para juntar, use importar com "Acrescentar".
4. **A trilha guarda o que muda valor.** Mudança só de texto ou ordem vira uma linha "Organização alterada".
5. **A quantidade do app** aparece só na OS de obra cuja etapa tem quantidade prevista, é opcional e nunca impede concluir.
   O que o técnico informa substitui o valor daquela OS. O escritório corrige com trilha.
6. **Obra simples:** o valor por etapa é opcional e convive com a planilha. Com planilha, a medição usa a planilha. Sem
   ela, usa as etapas com valor.
