# Convite de acesso por e-mail

Um jeito só de dar acesso a alguém no Frivo: o gestor **envia um convite** e a própria pessoa **cria a senha** pelo
link. Ninguém digita nem repassa senha. Vale para o **Acesso ao app do colaborador** (técnico) e para
**Configurações › Usuários** (escritório), com o mesmo componente e a mesma API.

## SQL (rodar antes do merge)

`prisma/sql/2027-04-05_convites_acesso.sql` — **só cria** a tabela nova `convites_acesso` (nasce vazia), com índice
único no hash do token e as chaves estrangeiras. Aditivo e idempotente: nenhuma tabela existente muda, nenhum
UPDATE/DELETE. Conferido em `tests/unit/sql-convites-acesso.test.ts` (roda duas vezes, não toca usuários/empresas e
deixa o `prisma migrate diff` vazio).

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-05_convites_acesso.sql
```

## Como funciona

| Passo | O que acontece |
|---|---|
| **Enviar convite** | Cria o login (técnico: papel TECNICO + perfil Técnico de Campo) com uma senha aleatória que ninguém conhece, gera o token e manda o e-mail (modelo **Convite de usuário do sistema**, editável em Configurações › E-mail). |
| **Copiar link / WhatsApp** | O mesmo convite, sem e-mail: o link vai para a área de transferência ou para o `wa.me` do celular da pessoa, com a validade. |
| **A pessoa abre o link** | `/definir-senha` (a tela que já existia) mostra o nome e o e-mail; ela cria a senha (8+ caracteres, letra e número). |
| **Depois de criar** | Entra direto: o técnico cai no **Meu dia**, o usuário do escritório na **tela inicial dele** (`/inicio` decide). |

### O link

- Token **aleatório de 256 bits**. No banco fica **só o hash (sha256)**: quem lê o banco não monta o link.
- Vale **72 horas** e é de **uso único** (o UPDATE que "toma" o convite é condicional: duas abas ao mesmo tempo, só uma passa).
- **Um link valendo por vez**: reenviar ou gerar um link novo encerra o anterior (o link velho diz "substituído").
- Morre também ao **cancelar** o convite, ao **bloquear** o login e quando a pessoa ganha senha por outro caminho
  (senha manual do gestor ou "Esqueci minha senha").
- Só serve ao login convidado, **da empresa em que foi criado**, com login e empresa ativos.

### Situações (na ficha do colaborador e no modal de Usuários)

| Situação | Mostra | Ações |
|---|---|---|
| Sem acesso | — | Enviar convite · Copiar link · WhatsApp · (Avançado) |
| Convite enviado | quando, por quem, se o e-mail saiu, **expira em** | Reenviar · Copiar link · WhatsApp · Cancelar convite |
| Convite expirado | quando venceu | Reenviar · Copiar link · WhatsApp · Cancelar convite |
| Ativo | o e-mail de login | Bloquear (colaborador) |
| Bloqueado | — | Desbloquear (colaborador) · em Usuários, **Reativar** na lista |

A lista de Usuários mostra "Convite enviado · expira …", "Convite expirado" ou "Convite cancelado" na coluna Último
acesso de quem ainda não entrou.

## Trocar o e-mail de login (Configurações › Usuários)

Em **Editar**, o e-mail de login pode mudar. O novo e-mail recebe um link de confirmação (72 horas, uso único) e, até a
pessoa confirmar em `/confirmar-email`, o login continua com o atual. A senha, a verificação em duas etapas e as sessões
abertas não mudam.

| Caso | O que acontece |
|---|---|
| Já tem senha | "Novo e-mail a confirmar" na gaveta e no cartão, com **Reenviar link** e **Cancelar troca** |
| Ainda não criou a senha | O e-mail muda na hora, o convite anterior para de valer e sai outro para o e-mail certo |
| O próprio e-mail | Só em Meu perfil, com a senha atual |
| Login do app ligado a um colaborador | Só na ficha do colaborador, que leva o login junto |
| Quem tem mais acesso | Só um administrador troca |
| E-mail já usado em outro login | Recusado no pedido e, de novo, na confirmação |
| Empresa sem e-mail configurado | Recusado: sem o link não há confirmação |

O link nunca volta para quem pediu. Abrir o link não troca nada: a troca é no botão. A ficha do colaborador com o e-mail
antigo, se for uma só, acompanha o login. O pedido, o reenvio, o cancelamento e a confirmação ficam em Configurações ›
Histórico (Usuários e acesso). Código: `lib/acesso/troca-email.ts`; tabela `trocas_email_login`
(`prisma/sql/2027-07-20_troca_email_login.sql`).

## Segurança

- Nada de senha em e-mail, WhatsApp, log ou resposta de API: só o link. O hash da senha nunca sai.
- O link **não volta para quem convida** se a pessoa já entrou ou já criou a senha dela (senão o gestor poderia trocar
  a senha de outra pessoa e entrar no lugar dela). Quem já tem senha usa "Esqueci minha senha".
- Link recusado (não existe, venceu, já usado) conta por IP: **20 por hora**; passou disso, a tela nem confere o link
  (`DEFINIR_SENHA`, vale também para o link de "Esqueci minha senha"). Link inexistente e malformado dão a mesma resposta.
- No máximo **10 convites por hora** para a mesma pessoa (`CONVITE_ENVIO`): o reenvio não vira máquina de e-mail.
- RBAC: convidar, cancelar e ver a situação exigem **Configurações › gerenciar** (como antes). Em Usuários valem as travas
  da tela: ninguém convida a si mesmo; quem não é administrador não mexe em quem tem mais acesso.
- Multiempresa: tudo pela empresa da sessão; a empresa B não vê nem convida o login da A (404), e um convite gravado com
  a empresa errada não abre.
- Os links da origem configurada do sistema (`NEXTAUTH_URL`/`APP_URL`), não do Host de quem pediu.

## Código

- `lib/acesso/convite-estado.ts` — a regra pura (situação, quem pode receber link, mensagem do WhatsApp).
- `lib/acesso/convite-acesso.ts` — o servidor: criar, conferir, usar, cancelar, encerrar.
- `components/acesso/acesso-por-convite.tsx` — o componente único (usado por `components/forms/acesso-app-colaborador.tsx`
  e pelo `ModalAcessoUsuario` de `components/cadastros/editores/editor-usuario.tsx`).
- APIs: `GET/POST/PUT /api/tecnicos/[id]/acesso`, `GET/POST /api/usuarios/[id]/acesso` (substitui
  `/api/usuarios/[id]/convite`), `GET/POST /api/publico/definir-senha`.

## Testes

- `convite-acesso.test.ts` — regra pura e token.
- `convite-acesso-pg.test.ts` — PostgreSQL real: o fluxo inteiro do colaborador e de Usuários, uso único, substituído,
  expirado, cancelado, bloqueado, senha manual, e-mail fora do ar, limites, "Esqueci minha senha" e multiempresa.
- `sql-convites-acesso.test.ts` — o SQL de produção.
- `tecnico-acesso-ui.test.ts`, `usuarios-convite-ui.test.ts`, `auth-ui.test.ts` — as telas.

## Prints

`docs/prints/convite-acesso/` (1366 px e 390 px).
