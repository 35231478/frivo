# Passagem: cadastros iguais ao Field

Para quem continuar a paridade dos CADASTROS do operacional com o Field Control: Clientes (com Localizações e
Contatos), Equipamentos e Equipes (Colaboradores, Grupos de permissão). Leia também `passagem.md` e `cliques.md`
(a OS, as Atividades e os Orçamentos são de outra sessão: não mexa; o Calendário não muda) e a tabela de cliques
desta parte, `cliques-cadastros.md`, que é a referência do que já está igual e do que falta.

## Regras do pedido (valem para o resto)

- Os prints do Field são só referência (têm dados reais): **nunca** entram no repositório, no PR nem em teste.
- Telas de gestão só no computador: prints antes e depois só em 1366, com dados fictícios (o banco de demonstração
  local); no celular, basta não quebrar. Os prints ficam em `docs/os-field/prints/cadastros/`.
- PRs pequenos, um por tela, **cada um com base na master** (pedido do Edione: nada de PR em cima de PR). SQL só
  aditivo e idempotente, em `prisma/sql/`, copiado no corpo do PR.
- Arquivar e Inativar não apagam: somem da lista padrão e voltam pelo filtro. Atendimento e Histórico vêm dos
  registros reais e são só leitura. Cada botão funciona de verdade.
- O que só o Frivo tem (PMOC, contratos, portal do cliente, acessos por local, próxima manutenção) fica no lugar natural.
- Avisar numa linha ao abrir cada PR. Aos 85% de contexto: escrever esta passagem, abrir o PR e parar.
- Não mexer em `components/ui/*` (é da sessão das Configurações), nem em permissões ou dados de cliente.

## O que está feito

| PR | O quê |
|---|---|
| 35231478/frivo#769 (publicado) | Clientes C1 a C3: lista (Importar, Exportar para o Excel, Mapa, Colunas, Filtrar, Arquivados, colunas de visita), o cliente por cima da lista (painel com X e Esc), Geral no desenho do Field, Atendimento em linha do tempo e Histórico de e para (`cliente_alteracoes`, **já na produção**) |
| 35231478/frivo#781 (publicado) | Varredura dos cliques de Clientes (Importar, Exportar, Mapa, Colunas, Atualizar, Arquivar e Desarquivar, Exportar da ficha). Corrigido: a linha e a ação em massa diziam Inativar/Reativar, e o selo dizia "Inativo"; agora Arquivar, Desarquivar e "Arquivado" |
| 35231478/frivo#778 (aberto, CI verde) | Equipamentos: o equipamento abre por cima da lista (X, Esc, link direto e QR); abas Geral, Anexos, Atendimento e Histórico na ordem do Field, depois Visão geral e Formulários; Geral com imagem, cliente, local, setor, ambiente, série, tipo, modelo, QR code, TAG e capacidade; Anexos só leitura; Histórico de e para (tabela `equipamento_alteracoes`, SQL `prisma/sql/2027-05-30_equipamento_alteracoes.sql`, **rodar antes do merge**) junto com as correções de campo que valeram |
| 35231478/frivo#786 (aberto) | Equipes › Colaboradores: a ficha por cima da lista (X, Esc, link direto); topo com Inativar, **Demitir** e X; Demitir pede data e motivo, passa pelas travas do Inativar, o demitido volta pelo filtro Demitidos e Reativar vira Readmitir (colunas `data_demissao` e `motivo_demissao` em `tecnicos`, SQL `prisma/sql/2027-05-31_colaborador_demissao.sql`, **rodar antes do merge**); a aba Competências virou Habilidades |

Cada tela num branch novo a partir da master, PR com base na master. A seção de cada tela em `cliques-cadastros.md`
vai no PR dela (Colaboradores no fim do arquivo, para não conflitar com Equipamentos).

Decisões de Equipamentos: Anexos não ganhou tabela nova; mostra o que já existe (fotos do cadastro, `FotoAtendimento`
e `OsAnexo` do equipamento). O Histórico usa a tabela nova para o escritório e lê `EquipamentoAlteracaoCampo` para
o que veio de campo. Inativar já existia (`definirAtivoEquipamento`) e tira o equipamento das OS futuras dos planos.

Decisões de Colaboradores: a ficha continua sendo a tela de edição (`/colaboradores/<id>/editar`), agora dentro do
painel (`@camada/(.)[id]/editar`). Demitir não ganhou valor novo no enum `StatusColaborador`: é inativo com
`data_demissao`; o filtro "Inativos" deixa os demitidos de fora (`WHERE_STATUS_COLABORADOR` em
`lib/colaborador-listagem.ts`). Readmitir é o `reativarColaborador` de sempre, que agora limpa a demissão.

## O que falta

1. **Grupos de permissão (q04).** Hoje em `components/cadastros/telas/perfis-acesso.tsx` (modelo `PerfilAcesso`,
   sobre `CadastroPadrao`). Compare com o print do Field, anote os cliques em `cliques-cadastros.md` e corrija as
   diferenças de tela; **sem mudar regra de permissão**. PR próprio, da master.
2. **C4, Etiquetas do cliente** (Geral › Dados do cliente, no Field). Não existe no Frivo: precisa de tabela nova
   (SQL aditivo). Ela entra na Geral, em `components/clientes/dados-cliente-field.tsx`, e no filtro da lista.
3. Acompanhar o CI do #778 e do #786 até o merge (os dois têm SQL para rodar antes).
4. Colaboradores, para conferir com o print: o Field lista vários telefones; o Frivo tem Telefone (com "É WhatsApp")
   na ficha e `celular`/`whatsapp` no modelo, que a ficha não mostra. Se o print pedir, é só mostrar esses campos.

## Como rodar e conferir

- Banco local: `postgresql://frivo:frivo@localhost:5432/frivo_qa` (dados fictícios da Polar Climatização). Login:
  `marina@polarclima.exemplo` / `demo-prints-polar`. Cliente de exemplo: Casa & Estilo Móveis.
- SQL novo: `psql "$URL" -v ON_ERROR_STOP=1 -f prisma/sql/<arquivo>.sql` (rode duas vezes para provar que é
  idempotente). Depois, `npx prisma generate`.
- Servidor: `npx next dev -p 3217`. Os prints usam Playwright a 1366×768 e `deviceScaleFactor` 2.
  - Espere 5 a 6 s de hidratação antes de clicar.
  - Navegação suave não dispara "load": use `waitForTimeout` ou `waitUntil: "commit"`.
- Typecheck: `npm run typecheck`, com o servidor parado (o `tsc` direto estoura a memória). Não rode o typecheck e
  o vitest ao mesmo tempo.
- O teste da lista no PostgreSQL só roda com `PG_TESTE_URL=<url do banco local>`. Ele cria e apaga o próprio
  schema. No CI ele roda.

## Cuidados (aprendidos aqui)

- **Não rode `prisma format`**: ele reformata o schema inteiro (~2000 linhas de diff). Edite o modelo à mão.
- O teste `despoluicao-ratchet` recusa rótulos com Iniciais Maiúsculas ("Exportar Excel" virou "Exportar para o
  Excel").
- Rota interceptada: salvar a edição aberta por link direto com `router.push` não sai de `/editar`. Por isso, fora do
  painel, `cliente-form.tsx` usa `window.location.assign` e, dentro, `router.push` + `refresh`
  (`usePainelSobreLista()` diz se está no painel).
- Arquivo de rota do Next não pode exportar constantes além dos handlers.
- Ao redesenhar uma tela, rode os testes antigos que leem o mesmo arquivo:
  `grep -l "<arquivo>" tests/unit/*.test.ts`. Muitos testes de UI antigos (levah, cadastros-pontas, leva2, golive,
  varredura) conferem texto e estrutura.
- Um teste no navegador arquivou um cliente da demonstração; foi reativado só no banco local. Confira o `ativo`
  antes dos prints.
- Inativar um equipamento no navegador tira ele das OS futuras dos planos (é a regra), e reativar não devolve. No
  demo, o "Split consultório 1" (`cmxiwla5100aa7dvbgzmlt7hn`) ficou sem próxima manutenção por isso.
- A lista de equipamentos tem dois links por linha (tabela e cartão do celular): no Playwright, use `:visible`.
- Toda lista do Frivo lembra o filtro do dia (`useFiltrosLembrados`): num teste no navegador, limpe o `localStorage`
  antes de ir à lista, senão ela volta no filtro da última visita (ex.: Arquivados).
- Em modo de desenvolvimento a página demora a hidratar: clicar no X logo que o painel aparece pode não fazer nada.
  Espere alguns segundos antes do primeiro clique.
- Trocar de branch com o servidor de desenvolvimento ligado quebra o `@camada` (ele some e volta): reinicie o servidor
  e rode `npx prisma generate` depois de trocar.
