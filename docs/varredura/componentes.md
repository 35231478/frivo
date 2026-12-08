# Componentes compartilhados: inventário e proposta

Sessão Configurações+Permissões+Velocidade+Componentes, varredura de profissionalização (Parte C).
Base: master de 08/12/2026, com o #505 e o #510.

Escopo: `components/ui`, `components/layout`, `components/listagem` e a lib comum que eles usam. As telas de cada área
são das outras sessões. Este documento diz o que o componente comum oferece e o que falta nele.

## 1. Como foi feito

- **Uso:** contagem de arquivos que importam cada componente de `components/ui`.
- **Repetição:** busca de funções com o mesmo papel fora de `components/ui`: indicador, cartão, selo, avatar, vazio e
  estrelas.
- **Cores:** busca de classes de cor fora do tema (`bg-red-500`, `text-[#...]`, `style={{ color: "#..." }}`) em `app`
  e `components`.
- **Mensagens:** busca dos textos de erro de conexão em `app`, `components` e `lib`.
- **Pedidos das outras sessões:** a seção 6 de `operacional.md` e de `financeiro-portais-relatorios.md`, e os pedidos
  R do `app.md`. Cada um foi conferido na master.

## 2. Números de hoje

| Componente | Arquivos que usam |
|---|---|
| `avisos` (toast e confirmação) | 234 |
| `button` | 216 |
| `dica` (o (i)) | 171 |
| `input`, `form-field` | 149, 146 |
| `modal`, `select`, `textarea` | 107, 105, 88 |
| `status-pill` | 60 |
| `page-header`, `input-data` | 56, 56 |
| `formulario-erros` | 49 |
| `drawer` | 36 |
| `avatar-tecnico` | 13 |
| `card` | 4 |
| `kpi` | 1 |
| `star-rating` | 0 |

- **Cores fora do tema:** nenhuma classe da paleta crua, nenhum hex em classe e nenhuma cor em `style`. As cores já
  passam todas pelos tokens do tema.
- **Títulos `<h1>` fora do `PageHeader`:** 104 arquivos. Os 10 de `components/tecnico` são o app, que tem cabeçalho
  próprio. O resto é do escritório e do portal.

## 3. O que se repete

**C-01. Indicador (número com rótulo).**
- Hoje há quatro:
  - `components/ui/kpi.tsx` (1 uso);
  - `Kpi` e `GradeKpi` em `components/dashboard/ui.tsx` (2 telas);
  - `Indicador` dentro de `equipamentos/equipamento-perfil.tsx:419`;
  - `Indicador` dentro de `financeiro/custo-pessoal/page.tsx:276`.
- Proposta: um `Kpi` só em `components/ui`, com rótulo, valor, moeda, detalhe, tom, ícone e link, mais o `GradeKpi`.
  O do painel vira esse, e os dois `Indicador` locais passam a usá-lo.
- Pedido DSH-08 (operacional).

**C-02. Cabeçalho da página sem "voltar".**
- `PageHeader` exige `backHref` (`components/ui/page-header.tsx:11`). Por isso as listas principais escrevem o próprio
  `<h1>`.
- Proposta: `backHref` opcional, mais `contador` (o total da lista) e `selo`.
- As ações quebram linha no celular, e o título não fica embaixo dos botões em 390 (P-04).
- Pedidos GER-03, VIS-01, CM-02, ES-11 (operacional) e FIN-05, FIN-08, FIN-91 (financeiro).

**C-03. Mensagem de erro de conexão.**
- Hoje há ao menos cinco textos para a mesma coisa:

  | Texto | Ocorrências |
  |---|---|
  | "Sem conexão. Tente de novo." | 159 |
  | "Erro de conexão." | 146 |
  | "Erro de conexão. Tente novamente." | 31 |
  | "Erro de conexão. Tente de novo." | 20 |
  | "Sem conexão. Tente novamente." | 9 |

  Há ainda variantes com o que não foi feito ("nada foi salvo", "nada foi alterado").
- Proposta: `MSG_SEM_CONEXAO = "Sem conexão. Tente de novo."` em lib comum. Para dizer o que não foi feito, uma
  função: `semConexao("nada foi salvo")`.
- A troca nas telas é mecânica. Vai por área, cada sessão na sua.
- Pedidos OS-42, LNG-05, CM-09, SP-2.

**C-04. Selos de situação.**
- `StatusPill` (`components/ui/status-pill.tsx`) já tem os tons do tema e os mapas de OS, prioridade, admissão e
  prazo. Cinco selos de área já o usam: admissão, desempenho, documentação, prazo de atendimento e pedido do cliente.
- Sete desenham o próprio selo:
  - `EtiquetaSituacao` (relatório);
  - `SeloGarantia` e `SeloPrazo` (app);
  - `SeloSituacao` (estoque);
  - `SeloTabelaCliente` (orçamento);
  - `PontoEstado` e `ChipEstado` (app).
- Proposta: os sete passam a montar o `StatusPill`. Os do app podem ficar com o desenho do app se o `StatusPill`
  ganhar a variante de ponto (pedido R10: "Em andamento" na mesma cor no ponto do topo e no chip da lista).
- Também aqui: um mapa de tom para a situação do contrato (CM-04), ao lado dos mapas que já existem no `StatusPill`,
  e os rótulos da OS sem maiúscula no meio (POR-07).

**C-05. Avatar.**
- `AvatarTecnico`, `AvatarCliente` e `AvatarStack` são os comuns. Outros desenham o próprio avatar:
  - `Avatar`, no menu lateral (saiu no #510);
  - `AvatarDaConversa` e `AvatarConversa`, no chat do app.
- Proposta: o chat usa `AvatarTecnico` (pessoa) e `AvatarCliente` (cliente), com a imagem da conversa.
- Pedido 4.1 (operacional): a cor da equipe no `AvatarStack`.

**C-06. Estrelas.**
- `components/ui/star-rating.tsx` não tem nenhum uso. `components/os/estrelas.tsx` faz o mesmo e é usado em 4 lugares.
- Proposta: fica um. O `StarRating`, que também edita, absorve o tamanho do `Estrelas`.

**C-07. Lista vazia.**
- `ListaVazia` (`components/listagem/listagem-ui.tsx:307`, 30 usos) tem mensagem e "limpar busca". `Vazio` existe em
  `dashboard/ui.tsx:72` e em `equipamentos/equipamento-perfil.tsx:633`.
- Proposta:
  - `ListaVazia` ganha a ação de criar (CM-01);
  - o `Vazio` do painel vira a variante compacta da mesma peça;
  - o do equipamento passa a usá-la.

**C-08. Cartão.**
- `components/ui/card.tsx` tem 4 usos, e há `Card` próprio em três telas:
  - `desempenho/ficha-client.tsx`;
  - `servicos/secao-materiais-servico.tsx`;
  - `os/central/resumo-os.tsx`.
- Proposta: as três passam a usar o comum. O `Card` ganha título com (i) e ações, que é o que as locais acrescentam.

## 4. Pedidos das outras sessões

Situação conferida em 08/12.

| Pedido | Origem | Situação |
|---|---|---|
| Menu, trilha e componentes com o vocabulário aprovado | operacional GER-01, GER-02, 5.1 | Publicado (#491) |
| "by Termofrio" fora do login, do menu, da abertura do app e do rodapé; subtítulo do logo desligado por padrão | app R3, operacional P-03, financeiro POR-10 | Publicado (#505) |
| Menu abre com o mouse e fixa no clique; ícone de recolher; avatar com a foto; sino marca como lida | anotações de 07/12 | Publicado (#510) |
| Contagens do sino em paralelo | operacional PEN-01 | PR #519 aberto |
| jsQR só na primeira leitura; chave do push uma vez | app R1, R2 | PR #519 aberto |
| Permissão nova vale sem sair e entrar | app R13 | Publicado (#480) |
| Título `%s \| Frivo` | financeiro POR-11 | O modelo existe em `app/layout.tsx:11`; falta conferir as rotas do cliente e do fornecedor |
| Atalho "/" da busca opcional | financeiro P-03 | Existe (`CampoBusca`, `atalho`); falta a opção de esconder "Colunas" na `TabelaPro` |
| Um `Kpi` só | operacional DSH-08 | C-01 |
| `PageHeader` sem "voltar", com contador e selo; ações que quebram linha | operacional GER-03, VIS-01, CM-02, ES-11, P-04; financeiro FIN-05, FIN-08, FIN-91 | C-02 |
| Mensagem padrão de erro de conexão | operacional OS-42, LNG-05, CM-09, SP-2 | C-03 |
| Um mapa de tom para a situação do contrato; rótulos da OS sem maiúscula no meio | operacional CM-04; financeiro POR-07, POR-20 | C-04 |
| "Em andamento" na mesma cor no ponto e no chip | app R10 | C-04 |
| Cor da equipe no avatar | operacional 4.1 | C-05 |
| `ListaVazia` com ação de criar | operacional CM-01 | C-07 |
| Uma estrutura de lista (busca, filtros, paginação) e o total num lugar só | operacional VIS-05, OS-11 | PR de listas (seção 5) |
| "Limpar filtros" contando o cartão de filtro | financeiro FIN-22 | PR de listas |
| Componente de segmento (botões de opção) | operacional ES-13 | Novo `components/ui/segmento.tsx`. Hoje cada tela monta os seus botões (`OpcoesTelaInicial` e outras) |
| (i) no título da folha (`modal`); aviso com "Desfazer" | app R9 | Nenhum dos dois existe hoje: `modal` sem `dica`, `avisos` sem ação |
| Porteiro do app: `Button`, `Textarea` e `ItensChecklist` | app R4 | Proposta: `Button` e `Textarea` ganham a variante do app (`tamanho="app"`); o app não mantém cópias |
| Leitor de QR comum: textos e botões | app R11 | PR de componentes, junto com o C-03 |
| Trilha com nomes, sem cortar quando há espaço | operacional P-02, financeiro P-02 | PR de cabeçalho |
| "Frivo IA" e "Anotar" sem cobrir o conteúdo | operacional P-01 | PR de cabeçalho |
| Item de menu "Checklist" (`/veiculos/checklist`); "Conferir cadastro" com a permissão da página | operacional VE-4, GER-06 | PR de cabeçalho |
| Tirar do menu "Conferir materiais", "Conferir cadastro" e "ARTs" | operacional 4.1 | Espera os PRs da sessão Escritório |
| `feminino: true` em "conta bancária"; setor igual ao ambiente não repetido | financeiro FIN-39b, DOC-11 | Pequenos, entram no PR de componentes |
| Paleta de cor do tipo de OS sem verde, vermelho e âmbar | app R6 | Entra no C-04 (um sentido por cor) |
| Impressão de qualquer tela do painel: todas as folhas, sem o menu inferior | qa QA-58; proposta do financeiro (08/12) | PR desta sessão (casca do painel; ver 4.1). O financeiro já resolveu em `/qrcodes/imprimir` com a regra `@media print` da própria tela; com a casca solta, essa regra pode sair, mas não conflita se ficar |
| Alvos de 44 px no celular; ações da linha num menu único | qa QA-62 | Parte operacional já na master (`lib/listas/alvo-toque`); componentes compartilhados neste PR (ver 4.2) |

### 4.1 QA-58: divisão do trabalho com a sessão Financeiro

Para os dois PRs não mexerem no mesmo lugar:

- **Esta sessão (casca do painel, PR "QA-58: impressão solta a casca"):**
  - `app/(dashboard)/layout.tsx`: no print, o contêiner `h-screen overflow-hidden`, a coluna `overflow-hidden` e o `<main>` com rolagem viram fluxo normal;
  - menu inferior do celular, gaveta do menu, cabeçalho, menu lateral, faixa "Instale o Frivo" e "puxe para atualizar" com `print:hidden`;
  - fundo branco no papel (`app/globals.css`).
  - Resultado nas 30 etiquetas de 5 × 5 cm: 3 folhas, 30 de 30, sem o menu, do celular e do computador.
- **Sessão Financeiro (etiquetas):** tudo dentro de `app/(dashboard)/qrcodes/imprimir/`. Exemplos: quantas etiquetas cabem por folha, a 3ª coluna encostada na margem direita, quebra de folha. O `@media print` da própria tela (que já solta `html, body, main`) pode ficar como está: não conflita com a casca.

### 4.2 QA-62: alvos de toque no celular

Um jeito só com a parte operacional (já na master): tudo usa `lib/listas/alvo-toque`. `ALVO_TOQUE` dá 44 px abaixo de md (768 px) e volta ao compacto de md em diante; `ENTRE_ALVOS` separa ícones vizinhos.

O que muda nos componentes compartilhados (abaixo de md; no computador fica igual):

- **Caixa de marcar da linha e "selecionar a página"** (`listagem/selecao-linhas`, `acoes-massa/selecao`): caixa de 20 px dentro de um `<label>` de 44 px, que marca e desmarca. A altura da linha não muda.
- **⋮ de ações** (`ui/menu-acoes`) e cada item do menu: 44 px.
- **Ícone de Inativar/Reativar** (`ui/inativar-registro`): 44 px.
- **Campo de data** (`ui/input-data`):
  - o botão do calendário ocupa a ponta direita do campo (44 px de largura × a altura do campo);
  - mês anterior/seguinte com 44 px;
  - dias com 44 px de altura.
- **Seletor de mês** (`desempenho/comum`): 44 px.
- **`ui/acoes-linha` (novo):** os ícones de ação da linha. No computador ficam lado a lado, com 4 px entre eles. No celular viram um ⋮ de 44 px, que abre uma folha embaixo da tela com as mesmas ações, uma por linha de 44 px, cada uma com o nome tirado do `title` do ícone.
  - Já usam: todos os cadastros das Configurações (`cadastros/cadastro-padrao`).
  - A lista de clientes é da sessão Operacional e ficou com os ícones de 44 px lado a lado (`ALVO_TOQUE` + `ENTRE_ALVOS`), como está na master.
  - Para adotar numa tela: trocar o `<span className="inline-flex ...">` dos ícones por `<AcoesLinha rotulo={nome}>` e manter os ícones com `title`.
  - Candidatos das outras sessões: `clientes/cliente-acoes`, `veiculos-lista-client`, `veiculos/checklists-preenchidos`, `pmoc/page` (Operacional); `compras/notas-lista` (Financeiro).
- **`lib/listas/alvo-toque`**: ganhou `CAIXA_MARCAR` e `AREA_CAIXA_MARCAR` (a caixa de marcar e a área dela).

## 5. PRs propostos, na ordem

Cada um é pequeno e não muda dado nem SQL. Todos têm prints antes e depois em 1366x768 e 390x844 (WebKit).

1. **Peças comuns:**
   - C-01: `Kpi` único;
   - C-02: `PageHeader` com `backHref` opcional, contador e selo;
   - C-06: estrelas;
   - C-07: `ListaVazia` com criar;
   - C-08: `Card`;
   - R9: (i) na folha e "Desfazer" no aviso.

   As telas das outras áreas não mudam neste PR. Cada sessão troca as suas quando quiser.
2. **Selos e tons (C-04, R10, CM-04, POR-07, R6):** os selos de área passam a montar o `StatusPill`. O efeito aparece
   em várias telas: prints de cada uma.
3. **Mensagem de conexão (C-03):** a constante e a função. A troca é feita nos arquivos comuns. Nas telas das áreas,
   a lista vai para cada sessão.
4. **Cabeçalho e menu:**
   - trilha com nomes (P-02);
   - botões flutuantes sem cobrir o conteúdo (P-01);
   - Checklist e Conferir cadastro (VE-4, GER-06);
   - nome e e-mail sem repetir (D14 de `configuracoes.md`).
5. **Listas (VIS-05, OS-11, FIN-22, P-03):** o total num lugar só, "Limpar filtros" e a opção de esconder "Colunas".
6. **App (R4, R11, C-05):** variante do app no `Button` e no `Textarea`, o leitor de QR e o avatar do chat. Feito
   junto com a sessão do app.

## 6. Multiempresa

Nenhuma das propostas lê empresa nem configuração. Os componentes não têm nada da Termofrio: o "by Termofrio" saiu
no #505, e o logo e o nome da empresa vêm do cadastro de cada uma.
