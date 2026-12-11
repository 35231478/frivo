# Passagem: cadastros iguais ao Field

Para quem continuar a paridade dos CADASTROS do operacional com o Field Control: Clientes (com Localizações e
Contatos), Equipamentos e Equipes (Colaboradores, Grupos de permissão). Leia também `passagem.md` e `cliques.md`
(a OS, as Atividades e os Orçamentos são de outra sessão: não mexa; o Calendário não muda) e a tabela de cliques
desta parte, `cliques-cadastros.md`, que é a referência do que já está igual e do que falta.

## Regras do pedido (valem para o resto)

- Os prints do Field são só referência (têm dados reais): **nunca** entram no repositório, no PR nem em teste.
- Telas de gestão só no computador: prints antes e depois só em 1366, com dados fictícios (o banco de demonstração
  local); no celular, basta não quebrar. Os prints ficam em `docs/os-field/prints/cadastros/`.
- PRs pequenos, um por tela. SQL só aditivo e idempotente, em `prisma/sql/`, copiado no corpo do PR.
- Arquivar e Inativar não apagam: somem da lista padrão e voltam pelo filtro. Atendimento e Histórico vêm dos
  registros reais e são só leitura. Cada botão funciona de verdade.
- O que só o Frivo tem (PMOC, contratos, portal do cliente, acessos por local, próxima manutenção) fica no lugar natural.
- Avisar numa linha ao abrir cada PR. Aos 85% de contexto: escrever esta passagem, abrir o PR e parar.
- Não mexer em `components/ui/*` (é da sessão das Configurações), nem em permissões ou dados de cliente.

## O que está feito (PRs empilhados, nenhum com merge)

| Parte | PR | Branch | Base | O quê |
|---|---|---|---|---|
| C1 | 35231478/frivo#764 | `claude/wizardly-carson-p528p2` | master | Lista de clientes: Importar, Exportar para o Excel, Mapa, Colunas, Filtrar (gaveta), Atualizar, Novo cliente; colunas Primeira/Última visita e Total de visitas (ordenáveis); filtro Arquivados |
| C2 | 35231478/frivo#767 | `claude/wizardly-carson-p528p2-c2` | C1 | O cliente abre por cima da lista (painel com X e Esc, a lista por baixo); topo com Atualizado, Exportar, Arquivar e X; Geral no desenho do Field (dados, localizações, Contatos à direita); Atendimento em linha do tempo |
| C3 | 35231478/frivo#768 | `claude/wizardly-carson-p528p2-c3` | C2 | Histórico do cadastro com de e para (tabela `cliente_alteracoes`, SQL `prisma/sql/2027-05-29_cliente_alteracoes.sql`) |

Merge na ordem C1 → C2 → C3. Quando o C1 entrar, mude a base do C2 para master (e o mesmo com o C3). O SQL do C3
roda antes do merge do C3.

Na última verificação, o CI do C1 e do C2 tinha falhado só em testes antigos que o redesenho deixou para trás. Já
corrigi (commits "Teste da lista de clientes no PostgreSQL…" e "Testes da ficha do cliente…"), mas é preciso
conferir se ficou verde.

## O que falta

1. **C4, Etiquetas do cliente** (Geral › Dados do cliente, no Field). Não existe no Frivo: precisa de tabela nova
   (SQL aditivo). Ela entra na Geral, em `components/clientes/dados-cliente-field.tsx`, e no filtro da lista.
2. **Equipamentos (e01–e03).** Primeiro a lista, depois o equipamento abrindo por cima da lista, com as abas Geral,
   Anexos, Atendimento e Histórico, e Arquivar pelo `ativo`. O que já se sabe do modelo:
   - `Equipamento` tem `ativo`, `patrimonio` (= TAG do Field), `localizacao` (= ambiente), `setor`, `capacidade`
     e `fotos`.
   - Não tem `clienteId` direto: o cliente vem pela `unidade`.
   - Não há modelo de anexo do equipamento: Anexos precisa de decisão (tabela nova aditiva, ou usar as fotos).
   - Atendimento: a fonte é `lib/equipamento-historico.ts`.
   - Histórico: só existe `EquipamentoAlteracaoCampo`. Veja se cobre o de e para antes de criar outra tabela.
   - Para o painel sobre a lista, reaproveite `components/listagem/painel-sobre-lista.tsx` (genérico, feito no C2) e
     copie o padrão de rotas de `app/(dashboard)/clientes/` (`@camada`, `(.)[id]`, `[...resto]`, `default.tsx`,
     `layout.tsx` com `MemoriaDaLista`) e de `lib/clientes/painel.ts`.
3. **Equipes: Colaboradores (q01–q03).** Lista com situação e dados; o colaborador abre por cima com Inativar,
   Demitir, X, dados, jornada, telefones e Habilidades.
   - Habilidades = tipos de OS que ele atende: `Tecnico.competencias` ↔ `TipoOs`.
   - **Demitir** precisa de data de demissão, que não existe: SQL aditivo (ex.: `data_demissao` em técnicos ou
     usuários). Demitido sai da lista padrão e volta por filtro, como o Inativar.
4. **Grupos de permissão (q04).** Hoje em `components/cadastros/telas/perfis-acesso.tsx` (modelo `PerfilAcesso`,
   sobre `CadastroPadrao`). Compare com o print e documente; **sem mudar regra de permissão**.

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
