# Anotações de 02/12 — 4. Contratos: clique = ver, botão = editar

Clicar num contrato agora abre a **visualização** (`/contratos/[id]`). Para editar, é preciso usar o botão **Editar**,
que leva a `/contratos/[id]/editar`. A visualização reúne a ficha inteira do contrato:

- dados e vigência;
- reajuste e aditivos;
- escopo e prazos;
- locais e equipamentos;
- faturamento e cobranças;
- planos de manutenção;
- RT, ART e documentos;
- histórico.

A mesma regra foi conferida em clientes, orçamentos e OS. Fornecedores e produtos passaram a abrir uma gaveta de
leitura quando se clica na linha.

🟢 **Sem SQL.**

---

## Levantamento (antes de mexer)

| O quê | Como estava |
|---|---|
| `/contratos/[id]` | Só um `redirect` para `/contratos/[id]/editar`. Não havia visualização do contrato. |
| Quem levava ao contrato | A lista (linha e card), a busca, a ficha do cliente, o financeiro (`hrefContrato`) e os reajustes apontavam para `/contratos/[id]`, ou seja, caíam na **edição**. O orçamento ("Convertida em contrato"), o "Converter em contrato" e os contratos na ficha do cliente (`cliente-contratos`) iam direto para `/editar`. O relatório de contratos mandava para a aba "Planos" da edição. |
| Quem só visualiza | Abria o **formulário em modo somente leitura** (`somenteLeitura`, um `fieldset disabled`). |
| Status do contrato | O menu e o modal de mudança de status ficavam dentro do formulário. |
| Dados, vigência, reajuste, escopo, prazos, RT, ART, documentos, histórico | Existiam só como campos do formulário. |
| Aditivos | **Não existe** "aditivo de contrato" como registro. Só existem `ProjetoAditivo` (obras) e o tipo de documento ADITIVO do colaborador. |
| Equipamentos/locais | O formulário mostrava os locais, mas não os equipamentos de cada um. |
| Faturamento | A regra (frequência, dia, forma) estava no formulário. As cobranças do contrato não apareciam no contrato. |
| Clientes | Já estava certo: a linha e o card da lista, a busca global (`lib/listas/sugestoes.ts`), os leads do site, as Pendências (`lib/alertas/pendencias.ts`) e o link da OS abrem a ficha em consulta. As idas para a edição são botões explícitos: o lápis em `ClienteAcoes`, "Cadastro completo" no cadastro rápido e "Editar o cliente" na pendência de NFS-e. |
| Orçamentos | Já estava certo: `/orcamentos/[id]` é a visualização, e a lista, os cards e os links levam para ela. Os únicos `/editar` são o botão "Editar" (`acoes-envio.tsx`) e "Abrir o formulário" (`editar-linha-orcamento.tsx`). |
| OS | Já estava certo: `/ordens/[id]` é a visualização e não existe rota `/editar`. Editar é a gaveta "Editar OS" (`cabecalho-os.tsx`), só com Ordens › editar. O calendário leva à OS. |
| Fornecedores e produtos | Clicar na linha abria a **gaveta de edição** (`CadastroPadrao`). Quem só visualiza não abria nada. |

## O que mudou

### A visualização do contrato — `/contratos/[id]`
- A página é carregada no servidor (`app/(dashboard)/contratos/[id]/page.tsx`) com `where: { id, empresaId }`. Precisa
  de Contratos › visualizar (ou editar); sem isso, vai para `/sem-permissao`. O contrato de outra empresa dá **404**.
- **Cabeçalho**: número, cliente (com link para a ficha), valor, situação da vigência, vendedor (travado; "Trocar" só
  com Orçamentos › Trocar vendedor) e atalho da documentação.
  - **Mudar status**: o mesmo menu e o mesmo modal de impacto de antes, agora só aqui, e só com Contratos › editar.
    "Cancelado" exige Contratos › excluir. Sem editar, aparece só a pílula do status.
  - **Editar**: só com Contratos › editar.
- **Abas** (`components/contratos/abas-visualizacao.tsx`; `?aba=<id>` abre uma aba direto):
  1. **Contrato**:
     - dados (cliente, número, tipo, origem, cadastrado em);
     - valores e cobrança;
     - vigência (início, fim, duração, situação);
     - renovação e alertas;
     - reajuste (índice, percentual, próximo reajuste);
     - observações.
  2. **Escopo e locais**:
     - escopo e materiais de campo;
     - prazos de atendimento por prioridade, com o texto da regra única de `lib/atendimento`;
     - os locais com endereço e os equipamentos ativos de cada um.
  3. **Faturamento**:
     - a regra de faturamento (dia, vencimento, dia não útil, serviço e período da nota, avulsos, materiais e
       despesas de campo);
     - para quem vê o financeiro, as próximas e as últimas cobranças do contrato (`ContasReceberVinculadas`, sem as
       canceladas) e o link para o faturamento de contratos.
  4. **Planos de manutenção**: só com PMOC › visualizar e o módulo ligado. É a mesma seção que a edição mostra.
  5. **RT, ART e documentos**:
     - o responsável técnico;
     - a ART do cadastro, com situação e término e o link `/arts?art=<id>`, ou o número digitado, marcado "(digitado,
       sem cadastro)";
     - os anexos, somente para ver e baixar.
  6. **Histórico**: os reajustes decididos, o histórico de status (com as trocas de vendedor) e a nota sobre aditivos.
- Equipamentos: as consultas de leitura são da própria página (`prisma.equipamento.groupBy` e `findMany` com
  `empresaId`, ativos, pelos locais do contrato). **Nada em `equipamentos`** (telas, componentes, API) foi mexido.
- Novos:
  - `lib/contratos/ficha-server.ts`: o `include` e os planos que a visualização e a edição carregam igual.
  - `components/contratos/status-contrato.tsx`: o status, tirado do formulário.
  - `components/contratos/historico-contrato.tsx`: reajustes, status e próximo reajuste, usados pela visualização e
    pela aba Gestão da edição.
  - `cobrancasDoContrato` em `lib/financeiro/conta-receber-server.ts`.
  - `CAMPOS_REGRA_ATENDIMENTO` e `textoDaRegra` em `lib/atendimento/prazo.ts`.

### A edição — `/contratos/[id]/editar`
- Só com Contratos › editar. Quem só visualiza é mandado para a visualização. O modo `somenteLeitura` do formulário
  **saiu** (um jeito só).
- O formulário não muda mais o status: mostra a pílula, com a dica "Mude o status na visualização do contrato".
- **Salvar**:
  - leva para a visualização;
  - "Salvar e continuar" fica na edição (no contrato novo, abre a edição dele);
  - **Cancelar** volta para a visualização (no novo, para a lista).

### Links que passaram a abrir a visualização
- `app/(dashboard)/orcamentos/[id]/page.tsx`: "Convertida em contrato".
- `components/orcamento/converter-contrato.tsx`: depois de converter.
- `components/forms/cliente-contratos.tsx`: os contratos na ficha do cliente.
- `components/contratos/relatorio-contratos-client.tsx`: "Planos de manutenção" agora vai para `/contratos/<id>?aba=planos`.
- Lista, busca, financeiro e reajustes já apontavam para `/contratos/[id]`. Agora isso é a visualização.

### Fornecedores e produtos — `CadastroPadrao`
- Nova opção `visualizarAoAbrir` em `lib/cadastros/registro.ts`, ligada **só** em `fornecedores` e `produtos`. No
  produto, a mudança é uma linha.
- Com ela, clicar na linha (ou no título do card, no celular) abre a **gaveta de leitura**. A gaveta mostra:
  - os campos do cadastro em grupos;
  - o texto da célula da lista quando existe (CNPJ formatado, por exemplo);
  - o rótulo das opções, "Sim/Não", valores em R$ e o nome da relação;
  - "—" para campo vazio.
- **Editar** na gaveta aparece só para quem pode editar e abre a gaveta de edição de sempre. O lápis da linha continua
  editando direto.
- Os outros cadastros continuam como estavam: o clique abre a edição.

## Decisões de produto

1. **A visualização substitui o formulário somente leitura.** Quem tem só Contratos › visualizar e abre `/editar`
   (link antigo ou favorito) cai na visualização. Sem nenhuma das duas permissões, vai para `/sem-permissao`.
2. **O status muda só na visualização.** A edição mostra a pílula, como na ficha do cliente. Assim existe um lugar só
   para o menu e o modal de impacto.
3. **Depois de salvar, volta para a visualização.** "Salvar e continuar" fica na edição. O contrato novo abre a edição
   dele, porque é ali que se continua. Cancelar volta para a visualização.
4. **O valor do contrato aparece para quem vê o contrato**, como já acontece na lista de contratos.
   - As **cobranças** (valores do financeiro) só saem do servidor para quem vê o financeiro do cliente: contas a
     receber **ou** medições. É a regra de `veFinanceiroDoCliente`.
   - O botão "Abrir" da cobrança exige contas a receber.
   - O link do faturamento de contratos exige medições.
5. **Equipamentos**:
   - A lista por local aparece só com Equipamentos › visualizar. Sem isso, aparece só a quantidade.
   - O limite é de 30 por local, com o link "Ver os N equipamentos" para a lista de equipamentos já filtrada pelo
     cliente e pelo local.
   - A tela de equipamentos não foi tocada.
6. **Documentos na visualização são só para ver e baixar.** Anexar e excluir continuam na edição.
7. **Aditivo de contrato não existe como registro**, e isso fica para o dono decidir.
   - Hoje, o termo assinado vai nos anexos.
   - A mudança de valor vira um reajuste, e a de situação fica no histórico de status. A seção "Aditivos e reajustes"
     explica isso na tela.
   - Se o aditivo precisar de cadastro próprio (número, data, valor, objeto, arquivo), será uma tabela nova, com SQL.
8. **Os links para a ficha do cliente e para a ART** aparecem só com Clientes › visualizar, que também é a permissão da
   tela de ARTs. Sem ela, o nome e o número aparecem em texto.
9. **O relatório de contratos** ("Planos de manutenção") leva à aba Planos da visualização, e não mais à edição.
10. **O vendedor travado** aparece na visualização e na edição, com o mesmo componente e a mesma regra de troca.
11. **`visualizarAoAbrir` vale só para fornecedores e produtos** neste pedido. Ligar em outro cadastro é uma linha no
    registro.
    - O lápis da linha continua editando direto (é o botão).
    - Depois de salvar na gaveta de edição, ela fecha, como antes.
    - O cadastro com editor próprio ignora a opção.
12. **Onde mudou, e o que já estava certo**:
    - **Contratos**:
      - **mudou** a visualização nova e a edição só pelo botão;
      - os links do orçamento, do "Converter em contrato", dos contratos na ficha do cliente e do relatório de
        contratos.
    - **Clientes**: **já estava certo.** A linha, o card, a busca, os leads, as Pendências e a OS abrem a ficha em
      consulta, e a edição é pelo lápis ou por "Cadastro completo"/"Editar o cliente". Nada mudou.
    - **Orçamentos**: **já estava certo.** `/orcamentos/[id]` é a visualização e "Editar" é botão. Só mudou o link
      "Convertida em contrato", que agora vai para a visualização do contrato.
    - **OS**: **já estava certo.** `/ordens/[id]` é a visualização e a edição é a gaveta "Editar OS". Nada mudou.
    - **Fornecedores e produtos**: **mudou.** O clique na linha abre a leitura, e "Editar" é o botão.

## SQL

🟢 **Sem SQL.** Nenhuma tabela ou coluna nova. Tudo é leitura do que já existe.

## Testes

- `tests/unit/contrato-visualizacao-pg.test.ts` (Postgres real, a página renderizada no servidor), 7 testes:
  - todas as seções (dados, valores, vigência, renovação, regra de faturamento, RT, ART com link, locais e
    equipamentos, cobranças, documentos, histórico, nota dos aditivos), Editar e o menu de status;
  - só visualizar: sem Editar, sem menu de status, sem cobranças e sem a lista de equipamentos (só a quantidade), mas
    com o valor do contrato;
  - financeiro só por medições: cobranças sem "Abrir", e sem links de cliente e ART sem Clientes › visualizar;
  - `?aba=planos`;
  - **404** para o contrato de outra empresa e `/sem-permissao` sem permissão;
  - a edição manda para a visualização quem só visualiza, e para `/sem-permissao` quem não tem nada.
- `tests/unit/visualizar-editar-ui.test.ts` (DOM), 11 testes:
  - `CadastroPadrao` de fornecedores (pela tela real, com o CNPJ formatado) e de produtos: o clique abre a leitura,
    Editar só com permissão e abre a edição, e fechar fecha;
  - outro cadastro (centros de custo) continua abrindo a edição;
  - `visualizarAoAbrir` só em fornecedores e produtos;
  - as abas da visualização;
  - os documentos somente leitura;
  - no código, só a visualização e o formulário montam `/contratos/<id>/editar`;
  - os links que já estavam certos.
- Ajustados de propósito, porque a regra mudou:
  - `padronizacao-leva6a`: a edição redireciona quem só visualiza, e o formulário não tem mais `somenteLeitura`.
  - `padronizacao-leva6a-ui`:
    - o link do relatório é `/contratos/<id>?aba=planos`;
    - a ficha não recebe `somenteLeitura`;
    - o teste do modo leitura virou o teste da edição: sem menu de status, com a pílula, e Cancelar voltando à
      visualização.
  - `contrato-form-ui`:
    - o bloco do status monta `MudarStatusContrato`;
    - novos: "sem editar, só a pílula" e "a edição não tem o menu".
  - `leva-g-ui`: o clique na linha do produto abre a leitura, e Editar abre a edição. Quem só visualiza vê a leitura
    sem Editar.
  - `prazos-pr4`: os campos do prazo prometido agora são pedidos por `CAMPOS_REGRA_ATENDIMENTO`, em
    `lib/atendimento/prazo.ts`. Antes, eram escritos na página de edição. O teste confere isso e que nenhuma das
    páginas do contrato faz conta de horas.
- Rodados (com `PG_TESTE_URL`): os arquivos afetados e vizinhos (contrato, cadastros, financeiro do contrato, prazos,
  RBAC, listas, orçamento) e o ratchet e padrões (`despoluicao*`, `padrao*`, `*ratchet*`). Resultado: **96 arquivos,
  1.535 testes, todos passando.** `npm run typecheck` passou limpo. A suíte completa não foi rodada, conforme as regras
  comuns.

Prints: não foram gerados.
