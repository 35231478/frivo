# Anotações 02/12 — Tela inicial

Pedido: "padrão da empresa = Calendário no escritório (desktop) e 'Meu dia' no app de campo; quem não tem permissão
de calendário cai na tela inicial atual; cada usuário pode escolher a própria tela inicial nas preferências;
configurável por empresa (nada fixo no código)."

## Levantamento (antes de mexer)

| Ponto | Como estava |
|---|---|
| Logado abrindo `/` ou `/login` | `middleware.ts` decidia sozinho: `emModoTecnico(user) ? "/tecnico" : "/dashboard"`. O middleware roda no Edge, sem banco: só lê o JWT. |
| Login sem `callbackUrl` | `components/auth/login-form.tsx` › `destinoPosLogin` caía em `"/dashboard"` fixo. |
| Troca de senha no 1º acesso | `app/(auth)/trocar-senha/page.tsx` repetia a regra do middleware (`/tecnico` ou `/dashboard`). |
| "Início" na tela | Nome da empresa na trilha (`components/layout/header.tsx`), aba "Início" do rodapé do celular (`mobile-bottom-nav.tsx`), "Voltar ao Dashboard" de `/sem-permissao` e o voltar de `/instalar`: todos em `/dashboard`. |
| App instalado (PWA) | `public/manifest.json` com `start_url: "/dashboard"`. O técnico que abria o app instalado passava pelo middleware e caía em `/tecnico?aviso=restrito` (o aviso de "área restrita" a cada abertura). |
| App de campo | `lib/tecnico/modo.ts` (`emModoTecnico`): papel TECNICO ou técnico puro ligado a um técnico. Uma página só (`/tecnico`), com as vistas pela query: Meu dia (`/tecnico`), Agenda (`/tecnico?ver=agenda`), Perfil (`?ver=perfil`). |
| Permissão | `pode(…, "dashboard")` é sempre `true` (o Dashboard é a tela que todo mundo vê). Calendário pede `calendario.visualizar`. |
| Preferência pessoal | `PreferenciaUsuario` (usuário, chave, valor Json) só para `tabela:<tela>`; a rota `/api/preferencias/[chave]` aceitava só essa chave. |
| Configuração da empresa | Nenhuma escolha de tela inicial. |

## O que mudou

- **Uma regra só** — `lib/inicio/tela-inicial.ts` (pura): o catálogo das telas, o padrão, a tela de sempre e
  `resolverTelaInicial({ quem, empresa, preferencia, desligados })`. A ordem: a escolha da **pessoa** → a da
  **empresa** → a **tela de sempre** (`/dashboard` no escritório, Meu dia no app). Cada passo só vale se a pessoa
  pode ver a tela (permissão do perfil e módulo ligado na empresa).
- **Catálogo** (um lugar só, com a permissão de cada uma):

  | Contexto | Id | Tela | Pede |
  |---|---|---|---|
  | Escritório | `calendario` (padrão) | `/calendario` | Calendário › Visualizar |
  | Escritório | `dashboard` (a de sempre) | `/dashboard` | — |
  | Escritório | `pendencias` | `/pendencias` | — (cada um vê só o que a permissão libera) |
  | Escritório | `ordens` | `/ordens` | OS › Visualizar |
  | Escritório | `estoque` | `/estoque` | Estoque › Visualizar + módulo Estoque ligado |
  | Escritório | `financeiro` | `/financeiro` | Financeiro › Visualizar |
  | App de campo | `meu-dia` (padrão e a de sempre) | `/tecnico` | OS › Visualizar |
  | App de campo | `agenda` | `/tecnico?ver=agenda` | OS › Visualizar |

- **`/inicio`** (`app/inicio/page.tsx`): página do servidor sem tela. Lê a escolha da empresa da sessão, a preferência
  do próprio usuário e os módulos desligados (`lib/inicio/servidor.ts`) e redireciona. Se a leitura falhar, vai para a
  tela de sempre: um problema aqui nunca impede ninguém de entrar.
- **Todos os pontos de entrada vão ao `/inicio`**: o middleware (logado em `/` ou `/login`), o login sem destino, a
  troca de senha, o nome da empresa na trilha, a aba "Início" do rodapé do celular (ícone de casa), o botão de
  `/sem-permissao` (agora "Ir para o início"), o voltar de `/instalar` e o `start_url` do app instalado. O middleware
  deixou de decidir a tela: só manda ao `/inicio`. O técnico pode abrir `/inicio` (entrou nas rotas liberadas do modo
  técnico), e de lá vai a Meu dia ou Agenda.
- **Empresa**: Configurações › Conta › **Tela inicial** (cartão novo, só para Configurações › Gerenciar), com as duas
  escolhas (escritório e app de campo) e "Restaurar padrão". `GET/PUT /api/configuracoes/tela-inicial`: GET com
  Configurações › Visualizar, PUT com Configurações › Gerenciar, valor validado contra o catálogo e gravado só na
  empresa da sessão. Duas colunas novas em `configuracoes` (ver SQL).
- **Pessoa**: Meu perfil › **Preferências** › Tela inicial (a aba Preferências passa a existir mesmo sem o push
  ligado). No app de campo, em Perfil › Meus dados, abaixo do "Como chegar". "Usar o padrão da empresa (Hoje: …)" +
  só as telas que a pessoa pode ver. Grava na hora. A rota de preferências ganhou a chave `inicio`
  (`GET/PUT /api/preferencias/inicio`): só a linha do usuário da sessão; só tela do catálogo do contexto **e** que
  ele pode ver (senão 400); `null` volta ao padrão e a linha sai. Sem SQL (a tabela já existe).
- Componentes: `components/inicio/opcoes-tela-inicial.tsx` (a escolha, usada nas duas telas),
  `components/inicio/preferencia-tela-inicial.tsx` (a da pessoa), `components/config/tela-inicial-client.tsx` e
  `components/config/telas/tela-inicial.tsx` (a da empresa).

## Decisões de produto

1. **Escritório × app de campo é o modo técnico, não o aparelho.** App de campo = quem está em modo técnico
   (`emModoTecnico`, a mesma regra que já trava o técnico no app). Todo o resto é escritório, inclusive quem abre o
   sistema pelo celular ou pelo app instalado. Não há detecção por user-agent: ela erraria (tablet, celular do
   gestor) e a pessoa não teria como corrigir. Quem quer outra tela no celular escolhe no perfil.
2. **Ordem**: escolha da pessoa → escolha da empresa → tela de sempre. A escolha pessoal que a pessoa não pode mais ver
   (perdeu a permissão, módulo desligado) não trava: vale a da empresa e, se nem essa, a de sempre. Nada é apagado.
3. **"Tela inicial atual" = `/dashboard` no escritório e Meu dia no app.** O Dashboard é visível para todos
   (`pode(…, "dashboard")` é sempre `true`), então a queda nunca leva a `/sem-permissao`.
4. **Catálogo do escritório**: Calendário, Dashboard, Pendências, Ordens de serviço, Estoque e Financeiro. Estoque
   (almoxarife) e Financeiro (quem só trabalha nele) entraram porque são o dia a dia de perfis inteiros. Do app de
   campo: Meu dia e Agenda (Perfil não faz sentido como início). Novas telas entram só no catálogo.
5. **A empresa escolhe entre todo o catálogo**; a pessoa só entre o que ela vê (o servidor recusa o resto com 400).
   A tela da empresa explica que quem não tem acesso cai na de sempre.
6. **Quem mexe na escolha da empresa**: Configurações › Gerenciar (a mesma dos Módulos: muda a empresa toda). O cartão
   só aparece para quem tem essa permissão.
7. **Com o SQL, a Termofrio (e toda empresa) passa a abrir no Calendário no escritório.** É o pedido. Quem não tem
   Calendário › Visualizar continua no Dashboard. O app de campo continua em Meu dia, como hoje. Para voltar ao
   Dashboard: Configurações › Conta › Tela inicial.
8. **O item "Dashboard" do menu continua indo ao `/dashboard`** (é o item do menu, não "início"). Pelo mesmo motivo,
   a troca Operacional/Financeiro da barra lateral (`sidebar.tsx`, "Operacional" → `/dashboard`) ficou como estava: se
   a tela inicial de alguém for o Financeiro, levar "Operacional" ao `/inicio` abriria o Financeiro de novo. Os
   "voltar" que caem no Dashboard por falta de lugar melhor (detalhe do pedido de compra, área de Empresas do
   administrador do Frivo) também ficaram.
9. **Aba "Início" do rodapé do celular**: passou a abrir a tela inicial da pessoa, com o ícone de casa. Ela não
   acende sozinha: acende a aba da tela em que a pessoa caiu (no Calendário, "Agenda"). No Dashboard, nenhuma aba do
   rodapé acende.
10. **O app instalado abre em `/inicio`** (`start_url`). Para o técnico, isso também acaba com o aviso de "área
    restrita" a cada abertura do app instalado (antes o `/dashboard` do manifesto mandava para
    `/tecnico?aviso=restrito`). Sem sinal, o `/offline` continua levando ao app do técnico guardado.
11. **A escolha pessoal grava na hora** (como "Como chegar" do app), com aviso. Vale a partir da próxima entrada: a
    tela atual não muda.
12. **Id gravado fora do catálogo** (SQL à mão, tela que saiu do catálogo) é ignorado, sem erro: vale o próximo passo.

## SQL

🔵 **Aditivo**: `prisma/sql/2027-04-03_tela_inicial.sql`, a rodar antes do merge, depois de
`2027-03-31_calendario_gaveta.sql`:

- `configuracoes.tela_inicial_escritorio` `TEXT NOT NULL DEFAULT 'calendario'`;
- `configuracoes.tela_inicial_campo` `TEXT NOT NULL DEFAULT 'meu-dia'`.

Só `ADD COLUMN IF NOT EXISTS`, numa transação, sem UPDATE: as linhas existentes recebem o padrão pelo DEFAULT. Ver a
decisão 7: o efeito é a empresa passar a abrir no Calendário. A preferência pessoal usa `preferencias_usuario`, que já
existe. Nenhum SQL opcional.

## Testes

- `tests/unit/tela-inicial.test.ts` (novo, regra pura): padrão da empresa; sem calendário → `/dashboard`; a empresa
  escolhe cada opção; a escolha da pessoa vence; escolha que ela não pode mais ver → empresa → de sempre; módulo
  desligado (inclusive para o administrador; o núcleo não desliga); id fora do catálogo; modo técnico (inclusive
  técnico com permissão de calendário fica em Meu dia); o catálogo bate com o portão do middleware; validação do que é
  gravado; `/inicio` liberado no modo técnico; login, manifesto e os links "Início" sem `/dashboard` fixo.
- `tests/unit/tela-inicial-pg.test.ts` (novo, PostgreSQL real): `/inicio` lê a empresa e o usuário certos
  (multiempresa: a escolha de uma empresa não vale na outra; a preferência de um não vale para o vizinho); sem a linha
  de configurações; módulo desligado na tabela; sem sessão. PUT da empresa: 401, 403 sem Gerenciar, 400 fora do
  catálogo, grava só na empresa da sessão. Preferência: 401, só a do usuário, 400 fora do catálogo / outro contexto /
  tela que ele não vê, `null` apaga a linha; as preferências de tabela seguem iguais.
- `tests/unit/tela-inicial-ui.test.ts` (novo, DOM): Perfil (padrão da empresa com o nome, só as opções visíveis, grava
  na hora, recusa do servidor, app de campo com 44 px, sem conexão) e a tela da empresa (catálogo inteiro, Salvar só
  com mudança, só leitura sem permissão).
- `tests/unit/sql-tela-inicial.test.ts` (novo): o SQL roda sobre linhas existentes, 3× igual, só ADD COLUMN, e as
  colunas ficam iguais às do `prisma db push`.
- **Ajustados de propósito** (a regra mudou: o destino agora é `/inicio`): `auth-ui` (login sem destino),
  `leva3-acessos` (`destinoPosLogin`), `marketing-home` (logado em `/`), `troca-senha` (`/` e `/login` passam pelo
  `/inicio`), `troca-senha-ui` (a página sem troca pendente), `sessao-loop` (o login de quem está logado e a página
  `/inicio` sem sessão → `/sessao-encerrada`, como o layout), `navegacao-configuracoes` (o cartão novo "Tela inicial"),
  `tecnico-trocar-senha` (a leitura da tela inicial em Meus dados fica fora da conta das chamadas da senha).
- Rodados (com Postgres): os 4 arquivos novos (40 testes, todos passando) e os 117 arquivos que tocam o que mudou
  (middleware, login, modo técnico, perfil, configurações, preferências, header, rodapé, manifesto, `lib/inicio`) mais
  os de padrão/ratchet (`despoluicao-*`, `design-system`, `portao-rbac`, `leva-seguranca`): 2.465 de 2.467 passando.
  As 2 falhas: `orcamento-materiais-ui` (falha igual no commit de base, sem relação com esta leva) e o "fluxo inteiro"
  de `tecnico-trocar-senha` só na rodada com a máquina cheia (bcrypt + esperas curtas); sozinho, passou 3 de 3.
- `npm run typecheck`: sem erros. `scripts/checar-sql-schema.sh origin/master`: OK.
