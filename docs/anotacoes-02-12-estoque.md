# Anotações de 02/12 — (2) Estoque: uma informação por coluna, custo médio, local e código de origem

A lista do **Estoque** (`/estoque`) passa a ter **uma informação por coluna**: Cód., Produto (só o nome), Categoria,
Un., Saldo, **Custo médio**, **Local** e Situação. O **código de origem** (o código do produto no sistema anterior,
ex.: o "Cód. Field" do Field Control) existe como coluna **escondida por padrão**, como a Descrição, o Uso e o Mínimo.
Todas ficam no menu **Colunas** da tabela da casa (`TabelaPro`), com a preferência por usuário.

🔵 **Tem SQL (aditivo), para rodar ANTES do merge:** `prisma/sql/2027-04-02_estoque_lista.sql`: duas colunas novas,
vazias, em `produtos`. Nenhum dado existente muda.

---

## Levantamento (antes de mexer)

| O quê | Como estava |
|---|---|
| Tela | `app/(dashboard)/estoque/page.tsx`, já na `TabelaProUrl` (tela `estoque`). Colunas: Produto, Uso, Un., Saldo, Mínimo, Situação, Ações. |
| Coluna Produto | Misturava três coisas: o nome, o selo "Inativo" e a descrição (esta só em tela larga). |
| Código do produto | `produtos.codigo` (sequencial por empresa) existia, mas não aparecia na lista do Estoque nem entrava na busca dela. |
| Categoria | `produtos.categoria_produto_id`: aparecia em Configurações › Produtos, não no Estoque. |
| Custo médio | **Não existia.** Só o "último custo de compra" (`lib/estoque/custo.ts › ultimosCustos`), uma consulta por produto. |
| Quem vê custo | `lib/estoque/custo-acesso.ts`: `podeVerCustoDeCompra` (Estoque › visualizar ou Orçamentos › Ver custo) e `usuarioVeCustoDeCompra` (o papel TECNICO nunca vê). |
| Local | Não havia local por produto. O razão tem `local_id` ("estoque por local, futuro"), usado só para guardar o veículo do material de campo e da contagem. A contagem tem `localTipo` por contagem, não por produto. |
| Código de origem | Não existia. |
| Busca do Estoque | `whereEstoque`: nome e descrição. |
| Planilha de produtos | `lib/importacao/entidades.ts`: codigo, nome, descricao, unidade, valor_padrao, estoque_minimo, uso, id_sistema. |
| Cabeçalho da TabelaPro | Sem dica. Só o título. |

## O que mudou

### A lista (desktop)
- **Visíveis por padrão**, nesta ordem: **Cód.**, **Produto**, **Categoria**, **Un.**, **Saldo**, **Custo médio
  (R$)**, **Local**, **Situação** e as Ações.
- **Escondidas por padrão** (menu Colunas), cada uma no lugar natural:
  - **Cód. origem**, logo depois do Cód.;
  - **Descrição**, depois do Produto;
  - **Uso**, depois da Categoria;
  - **Mínimo**, depois do Saldo.
- Uma informação por célula:
  - **Produto** é só o nome. A descrição aparece no hover do nome, ou na coluna Descrição.
  - **"Inativo"** saiu do nome e vai na coluna **Situação**, ao lado do selo do saldo. Inativo só aparece com
    "Mostrar inativos".
  - Vazio é "—".
- **Ordenação** por Cód., Cód. origem, Produto, Categoria, Un., Saldo, Mínimo e Local. Os vazios ficam por último.
  O custo médio não ordena, porque é calculado na hora.
- **Dicas no cabeçalho**:
  - **Cód.**: o código do Frivo;
  - **Cód. origem**: "código do produto no sistema anterior (ex.: Field Control)" e onde preencher;
  - **Un.**: a unidade do estoque;
  - **Custo médio**: a regra, em uma frase;
  - **Local**: onde preencher.
  - É a nova opção `dica` da `TabelaPro`, que vira o `title` do cabeçalho e do item no menu Colunas. Ela é opcional e
    não muda nenhuma outra tela.
- O hover do custo mostra as 4 casas e a unidade (ex.: "R$ 11,25 por un"). A célula mostra 2 casas.

### Celular (cartões)
- **1ª linha**: o código, o nome e "Inativo", se for o caso.
- **2ª linha**: o saldo, o selo da situação e "médio R$ x/un", só para quem vê custo.
- **3ª linha**: "Categoria · Local".
- Uso e mínimo saíram do cartão, como saíram da tabela padrão.

### Busca
A busca do Estoque (e as sugestões dela) acha também por:
- **código de origem** (parte do texto, sem diferenciar maiúsculas);
- **local**;
- **código do Frivo**, quando o que se digita é só número.

O placeholder agora diz "Pesquisar produto, código ou local". A busca de Configurações › Produtos também acha pelo
código de origem.

### Custo médio
- Calculado do **razão**, em **lote**: uma consulta para a página inteira (`lib/estoque/custo.ts › custosMedios`). A
  regra pura está em `lib/estoque/regras.ts › custoMedioMovel`. Detalhes na decisão 2.
- **Só para quem pode ver custo de compra** (`usuarioVeCustoDeCompra`, a regra que a casa já usa). Para quem não pode,
  a coluna e o trecho do cartão não existem, e o custo nem é calculado.
  - Na API `GET /api/estoque`, a chave `custoMedio` nem vem nas linhas.
  - O papel TECNICO nunca vê custo, mesmo com Estoque › visualizar.
- Sem nenhuma entrada com custo, mostra "—".

### Local e código de origem (campos novos do produto)
- **Cadastro** (Configurações › Produtos):
  - "Local no estoque" (até 120 caracteres; ex.: "Almoxarifado · prateleira B3");
  - "Código de origem" (até 60 caracteres; ex.: "004512").
  - Os dois são texto livre, opcionais, com ajuda ao lado.
- **Planilha de produtos**: colunas novas `local_estoque` e `codigo_origem`.
  - A importação reconhece cabeçalhos de outros sistemas:
    - `codigo_origem`: "Cód. Field", "codigo_field", "Cód. origem", "Código externo", "cod_externo", "código antigo"…;
    - `local_estoque`: "Local", "Localização", "Local no estoque", "endereço estoque".
  - "Exportar" traz as duas colunas.
  - Célula vazia **não muda** o que está gravado, como as outras colunas da planilha.

## Decisões de produto

1. **Visíveis × escondidas.** Ficam visíveis as colunas que o dono listou (código, produto, categoria, unidade, saldo,
   custo médio e local) e a **Situação**, porque é ela que explica a linha vermelha e o aviso do topo. Ficam escondidas
   por padrão o Cód. origem (pedido do dono), a Descrição, o Uso e o Mínimo. Cada pessoa liga o que quiser no menu
   Colunas.
2. **Custo médio = custo médio ponderado MÓVEL**, por unidade do produto. É a regra de estoque usada em contabilidade e
   ERP.
   - **Fórmula**: a cada **entrada com custo**, o médio passa a ser (saldo antes × médio antes + quantidade × custo) ÷
     (saldo antes + quantidade). Entradas com custo são a compra pela NF, a entrada manual com custo e a planilha de
     estoque com custo.
   - **O que não mexe no médio**: saída, reserva, devolução, ajuste e inventário. O que sai ou volta sai pelo médio.
   - **Saldo zero ou negativo antes da entrada**: o médio recomeça no custo dela.
   - **Estoque de antes da 1ª entrada com custo** (ex.: saldo lançado sem custo) não tem custo conhecido e não entra na
     média.
   - **Custo 0** (bonificação) entra e puxa o médio para baixo.
   - O "saldo antes" vem do próprio razão (`saldo_apos − quantidade`).
   - **Por que não a média simples de todas as compras**: ela pesaria igual a compra de 3 anos atrás, já consumida, e a
     de ontem. A móvel reflete o que está na prateleira.
   - Não gravamos o médio (nem cache, nem coluna): é calculado na hora para os produtos da página, numa consulta só.
3. **Quem vê o custo médio** segue a regra que já existe para o custo de compra (`usuarioVeCustoDeCompra`): Estoque ›
   visualizar ou Orçamentos › Ver custo; administrador sempre; papel TECNICO nunca. Na prática, quem abre o Estoque vê
   o custo, exceto o técnico. Não criamos permissão nova.
4. **Local = campo de texto no produto** ("Local no estoque"), editável no cadastro e na planilha.
   - **Não usamos o `local_id` do razão.** Ele é a semente do **estoque por local** (saldo separado por almoxarifado e
     por veículo), que é outra funcionalidade: transferências, saldo por local, contagem por local. Pôr ali um "onde
     fica" de texto misturaria as duas coisas e travaria a evolução.
   - O campo novo é só o **endereço de guarda**. O saldo continua um só por produto. Quando houver estoque por local,
     esta coluna pode virar "local principal".
5. **Código de origem = campo de texto livre** (`codigo_origem`), sem unicidade: a planilha antiga pode trazer códigos
   repetidos, com zeros à esquerda ou letras. Serve para consulta e busca e **não é chave de nada**. O código do Frivo
   continua sendo o número sequencial.
   - Título da coluna: **"Cód. origem"**, com a dica "código do produto no sistema anterior (ex.: Field Control)". Não
     usamos "Cód. Field" porque a tela vale para qualquer empresa.
6. **Busca por número**: um número puro também procura o **código do Frivo** (igualdade), além do texto nos outros
   campos. Ex.: "12" acha o produto de código 12 e qualquer nome/local/código de origem que contenha "12".
7. **A chave da preferência de colunas mudou** de `tabela:estoque` para `tabela:estoque-saldos`.
   - **Motivo**: a preferência guarda só a lista de colunas escondidas, sem a lista das colunas que já conhecia. Quem já
     tinha mexido nas colunas veria as colunas novas que deveriam vir escondidas, como o Cód. origem.
   - **Efeito**: quem tinha ajustado larguras/colunas do Estoque volta ao padrão novo uma vez. A preferência antiga fica
     sem uso no banco, sem efeito.
8. **"Inativo" foi para a coluna Situação** em vez de ganhar coluna própria: é uma situação do produto, e só aparece
   com o filtro "Mostrar inativos". A linha continua apagada (opacidade).
9. **Produtos já cadastrados ficam com os dois campos vazios** (a lista mostra "—"). Não há SQL de dado. Para preencher
   em massa:
   1. Configurações › Produtos › **Exportar** (a planilha já tem `local_estoque` e `codigo_origem`);
   2. preencher as duas colunas;
   3. **Importar** a mesma planilha. O código/id_sistema casam o produto, e o resto não muda.

   Quem tem a planilha do Field com "Cód. Field" pode colar essa coluna ao lado de `codigo`/`nome` na planilha
   exportada: o cabeçalho "Cód. Field" é reconhecido.
10. **Planilha: vazio não apaga.** Como nas outras colunas da planilha de produtos, célula vazia não muda o valor
    gravado. Para apagar, use o cadastro.

**Fica para o dono decidir (não feito):**
- **Planilha de estoque (saldos) casando pelo código de origem.** Ex.: subir o saldo do Field direto pelo "Cód.
  Field". Hoje ela casa pelo código do Frivo, pelo id ou pelo nome.
- **Custo médio no extrato do produto** (`/estoque/[id]`), ao lado do último custo.
- **Valor total do estoque** (saldo × custo médio).

## SQL

🔵 **Aditivo, ANTES do merge**: `prisma/sql/2027-04-02_estoque_lista.sql`

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-02_estoque_lista.sql
```

- `produtos.codigo_origem` (TEXT, nulo) e `produtos.local_estoque` (TEXT, nulo).
- Só `ADD COLUMN IF NOT EXISTS`, numa transação. Sem padrão, sem NOT NULL, sem índice, sem UPDATE/DELETE, sem enum,
  sem perfil.
- As linhas existentes ficam iguais, com as colunas novas vazias. Idempotente.
- 📄 Sem SQL opcional: nenhum dado precisa mudar.

## Testes

- `tests/unit/estoque-lista-pg.test.ts` (PostgreSQL real, rotas e tela reais), **9 testes**:
  - **Custo médio conferido à mão em 4 produtos**, com 17 movimentos e todos os casos da regra:
    - p1: 10 → 12 → saldo 0 → 20 → inventário sem custo → **22**;
    - p2: só entrada sem custo → **—**;
    - p3: estoque sem custo + entradas, saída e devolução → **9,5**;
    - p4: saldo negativo + entrada pela planilha de estoque (origem Inventário) → **11,25**.
  - **Lote**: uma consulta só (sem N+1).
  - **API**: um campo por informação.
    - O custo médio vem para o ADMIN e para quem tem só Estoque › visualizar.
    - O papel TECNICO **não recebe a chave**.
    - Sem permissão, 403; sem sessão, 401.
  - **Multiempresa**:
    - a outra empresa, com o mesmo código de origem, vê só o produto dela, com o custo dela;
    - a compra cara da outra empresa não entra na média;
    - `custosMedios` com o id de outra empresa devolve vazio.
  - **Busca**: código de origem (parte, sem maiúsculas), código do Frivo (número), local e inativos.
  - **Ordenação**: código (asc/desc), local, código de origem e categoria, com os vazios por último.
  - **Tela**:
    - colunas visíveis e escondidas por padrão; nome sem descrição; código, categoria e local nas suas células;
    - custo formatado, com o hover de 4 casas; dica no cabeçalho;
    - cartões com código, "médio R$ 22,00/kg" e "Categoria · Local";
    - "Inativo" na coluna Situação;
    - TECNICO sem a coluna e sem o trecho do cartão.
  - **Cadastro**: grava, apara, apaga com vazio e recusa texto longo demais (400).
  - **Planilha de produtos**:
    - "Cód. Field" e "Localização" entram, e vazio não muda o valor gravado;
    - produto novo com código de origem;
    - a outra empresa não é tocada;
    - "Exportar" traz as duas colunas.
- `tests/unit/estoque-lista.test.ts`, **13 testes** (regras puras):
  - `custoMedioMovel`, caso a caso: sem entrada, média ponderada, saída/ajuste, saldo zero/negativo, estoque sem
    custo, custo 0, valores inválidos e 4 casas;
  - `whereEstoque`: quais campos a busca usa e o número como código;
  - apelidos dos cabeçalhos da planilha, validar e exportar;
  - campos e schema do cadastro;
  - a tela na tabela da casa com a chave nova e o custo condicionado.
- `tests/unit/sql-estoque-lista.test.ts` (PostgreSQL real), **3 testes**:
  - o SQL por cima de uma tabela com linha, rodado 3×;
  - colunas novas vazias; só ADD COLUMN com guarda, numa transação;
  - **igual ao `prisma db push`**.
- Ajustados, porque a planilha de produtos ganhou duas colunas: `tests/unit/leva-importacao.test.ts` (planilha de
  erros) e `tests/unit/codigos-exportacao.test.ts` (round-trip da exportação).

**Rodado** (`PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres`):
- os 3 arquivos novos: **25/25 ✓**;
- os vizinhos, **92 arquivos, 1107/1107 ✓**:
  - estoque e leva-estoque (todos, inclusive os `-pg` e `-ui`), leva-importacao, codigos-exportacao, implantacao-*,
    exportar-dados, pj42-implantacao;
  - produto-unidade-uso, categoria-produto-pg, sql-produto-*, orcamento-e*, modulos-estoque/catalogo;
  - padronizacao-leva7a, leva2-telas-ui, leva2-regras, leva2-cadastro-padrao, cadastros-registro, leva3-cadastros,
    erro-campo-cadastros, leva-listas, listas-ui;
  - tabela-* (TabelaPro);
  - despoluicao-* (inclusive o ratchet).
- Mais **20 arquivos / 370 testes ✓** dos que usam o registro de cadastros (principio7, padronizacao-leva1/4b,
  perfis-matriz, etc.).
- `npm run typecheck` ✓.
- `scripts/checar-sql-schema.sh origin/master` ✓.
