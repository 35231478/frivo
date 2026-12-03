# Anotações 03/12 — Orçamento e tabelas de preço

Três pedidos pequenos:

1. A busca de itens segue a tabela de preço do cliente.
2. O código de origem e a categoria saem da linha do item.
3. O "Anexar imagem" das anotações internas fica visível.

## Levantamento: como as tabelas se ligam hoje

| Ligação | Onde | O que faz |
|---|---|---|
| Cliente → tabela | `clientes.tabela_preco_id` (uma tabela por cliente, opcional) | Diz qual tabela vale para o cliente. |
| Tabela → serviço/produto | `tabelas_preco_itens` (`servico_id` ou `produto_id`, `valor_final`, `bloqueado`) | Dá o **preço** daquele item para os clientes da tabela. |
| Serviço/produto → tabela | **não existia** | Nada dizia que um item era "só do cliente X". |

Por isso, os itens importados com o cliente no nome (ex.: `PREV-12HW-SEC`, `TROC-COMPRESSOR-…-SSP`, `INST-9A24HW-HPM`) ficavam soltos no catálogo geral. Eles apareciam na busca do orçamento de **qualquer** cliente.

## O que mudou

### 1. Busca conforme a tabela do cliente

- **Campo novo "Disponível para"** no cadastro de serviço e de produto: *Todos os clientes* (vazio, o padrão) ou *só a tabela X*.
  - Fica visível e editável no formulário, logo acima do "Valor padrão".
  - Aparece também como filtro na lista e como coluna na planilha exportada (vazio = "Todos os clientes").
  - A tabela precisa ser da mesma empresa: uma tabela de outra empresa recebe 400.
- **Uma regra só** (`lib/precos/catalogo-cliente.ts`), usada por todos os seletores:
  - **cliente sem tabela**: vê só o catálogo geral;
  - **cliente com tabela**: vê primeiro o grupo **Tabela "nome"** (os itens da tabela e os exclusivos dela, com o preço da tabela) e depois o **Catálogo geral**;
  - **item exclusivo da tabela de outro cliente**: nunca aparece.
- **Onde vale:**
  - orçamento (serviços, produtos e o material avulso), novo e editar;
  - OS (os seletores de serviço e produto do orçamento da OS e o material avulso);
  - contrato ("Serviço da nota");
  - medição;
  - sugestões do histórico do cliente.
- **Servidor:** quem adiciona item de catálogo confere de novo e responde 400 com "Este item é exclusivo da tabela de preço de outro cliente…". Isso vale para:
  - orçamento novo e editado (só os itens **novos**; o que já estava gravado não trava a edição);
  - linha nova e catálogo da OS;
  - material avulso.
- A busca também acha pelo **código de origem** do produto.

### 2. Código de origem e categoria fora da linha do item

O texto "Cód. Field: PRD-DIV-090 · Peças de reposição e Materiais…" veio da importação, gravado na **descrição** do produto.

- Ele sai da linha do item no orçamento: novo, editar, ver/documento e PDF.
- Também sai das linhas do orçamento da OS, que agora mostram só o nome; a descrição limpa fica no *title*.
- Item novo já entra sem a marca.
- Nenhum dado gravado muda. A limpeza é feita na exibição por `semMarcaDeImportacao` (`lib/orcamentos/proposta.ts`), que reconhece só esse formato ("Cód. <origem>: <código> · <categoria>"). O resto da descrição fica.
- O código continua na busca e no cadastro, em "Código de origem" e na própria descrição.
- Compras: as listas usam o nome do produto, então nada mudou.

### 3. Anotações: anexar imagem de fora

- No balão da anotação, o **Anexar imagem** virou um botão com borda e cor, na mesma linha do Salvar.
- Embaixo, um aviso: "até 4 imagens: arquivo do computador, foto do celular ou Ctrl+V".
- O campo aceita `image/*` com várias imagens, então no celular o sistema oferece câmera e galeria.
- Na lista `/anotacoes`, o botão de imagem de cada anotação continua lá, inclusive no celular.

## Decisões de produto

1. **A exclusividade é marcada à parte.** Estar numa tabela dá **preço**; não esconde o item dos outros. Esconder exige marcar "Disponível para: só a tabela X". Assim, uma tabela que só dá desconto no catálogo geral (ex.: "Limpeza de split" mais barata para o Hospital) não tira o item de ninguém.
2. **Cliente com tabela vê os dois grupos, sem cadeado.** Antes, o cliente com tabela via só a tabela, e o botão "Mostrar todos" abria o resto. Agora a tela tem um jeito só: a tabela vem primeiro, depois o geral (até 30 por grupo; a busca afina). O selo "Fora da tabela" continua na linha do item que não é da tabela.
3. **A tabela inativa ainda decide os exclusivos daquele cliente.** O preço volta ao padrão, como antes, mas o exclusivo continua sendo dele e não vaza para os outros.
4. **O servidor só confere item novo.** Um orçamento antigo que já tinha um item hoje exclusivo de outra tabela abre e salva normalmente. Contrato e medição só filtram na tela: não adicionam item de catálogo com preço.
5. **Materiais da composição do serviço não são conferidos.** Eles vêm do cadastro do serviço; quem monta a composição decide.
6. **O código de origem não é movido no banco.** Ele continua dentro da descrição, onde a busca acha. Não há SQL para isso; só a exibição muda.
7. **O SQL de vínculo é separado e não foi rodado.** Ele só marca item que ainda não tem "Disponível para" e só para tabela que existe (nome exato, uma só) e tem cliente ligado. Não mexe em preço, cliente, orçamento nem nota.
8. **SSP fica para depois.** Hoje não há tabela "Preços SSP" e o cliente SSP está sem tabela. Se o SQL rodasse assim, os itens SSP sumiriam para todo mundo. O dono cria a tabela pela tela (Configurações › Tabelas de preço), liga o cliente e roda o SQL de novo: só os SSP serão marcados.
9. **Fora do escopo** (áreas em paralelo): o app do técnico (`components/tecnico/…`), o vínculo de serviço da NFS-e, o Portal/Solicitações, a Loja de Módulos e o WhatsApp não foram mexidos.

## SQL

### Deploy (aditivo, rodar antes do merge)

`prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql`

- Cria a coluna `tabela_exclusiva_id` (nula) em `servicos` e `produtos`, o índice e a FK com `ON DELETE SET NULL`.
- É idempotente e não tem UPDATE nem DELETE.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql
```

### Opcional (dado, só com aprovação do dono, NÃO RODADO)

`docs/sql-opcional/tabela-preco-itens-exclusivos-termofrio.sql`

- Vale só para a empresa `cmpod9ukd0000txjc8guqpuuf`.
- Traz a PRÉVIA 1 (quantos por tabela) e a PRÉVIA 2 (a lista item a item) antes do `BEGIN`.

Prévia rodada na produção em 03/12, só leitura:

| Grupo | Tabela | Serviços | Produtos | Situação |
|---|---|---:|---:|---|
| SECULT | Preços SECULT | 84 | 93 | vai marcar |
| HPM | Tabela de preços HPM | 18 | 0 | vai marcar |
| SSP | Preços SSP | 32 | 28 | **não marca**: a tabela não existe (ver decisão 8) |

Critérios usados:

- **Serviço:** código termina em `-SEC`/`-HPM`/`-SSP`, ou o nome tem a palavra SECULT/HPM/SSP.
- **Produto:** o nome tem a palavra, ou o código de origem é `SECULT…`/`…-SEC` (e o equivalente para HPM e SSP).

**Para desfazer:** no cadastro do item, "Disponível para" = Todos os clientes. Para um grupo inteiro, use o UPDATE do cabeçalho do arquivo.

## Testes

- `tests/unit/anotacoes-03-12-orcamento-tabelas.test.ts` (12 testes):
  - a regra pura;
  - a marca de importação;
  - a linha do item no editor e no documento;
  - os grupos da busca;
  - o avulso.
- `tests/unit/catalogo-cliente-pg.test.ts` (Postgres, 4 testes):
  - cadastro com filtro, tabela de outra empresa = 400, sem permissão = 403, multiempresa;
  - orçamento POST e PUT (item já gravado passa, novo = 400);
  - catálogo, linha nova e avulso da OS.
- `tests/unit/sql-item-exclusivo-tabela.test.ts` (Postgres, 9 testes):
  - o deploy: idempotente, só aditivo, `migrate diff` vazio;
  - o opcional: prévias antes do BEGIN, filtro de empresa, contagens, escolha manual preservada, outra empresa intocada, SSP depois de criada a tabela.
- Atualizados para a regra nova:
  - `tabela-preco-seletor-ui` (sai o cadeado, entram os dois grupos);
  - `padronizacao-leva6b` (as sugestões passam pelo filtro).

## Prints (1366 e 390 px, dados fictícios)

Em `docs/prints/anotacoes-03-12-orcamento-tabelas/`:

| | 1366 | 390 |
|---|---|---|
| Busca: cliente com tabela | `1-busca-cliente-com-tabela-1366.png` | `1-busca-cliente-com-tabela-390.png` |
| Busca: cliente sem tabela | `2-busca-cliente-sem-tabela-1366.png` | `2-busca-cliente-sem-tabela-390.png` |
| Linha do item (editar) | `3-linha-do-item-editar-1366.png` | `3-linha-do-item-editar-390.png` |
| Linha do item (ver) | `4-linha-do-item-ver-1366.png` | `4-linha-do-item-ver-390.png` |
| Serviços: filtro "Disponível para" | `5-servicos-lista-filtro-1366.png` | `5-servicos-lista-filtro-390.png` |
| Cadastro: "Disponível para" | `6-servico-disponivel-para-1366.png` | `6-servico-disponivel-para-390.png` |
| Anotação: anexar imagem | `7-anotacao-balao-1366.png` (balão) | `7-anotacao-lista-390.png` (lista no celular) |
