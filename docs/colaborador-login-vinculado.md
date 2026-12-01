# Colaborador × login: só o login do app ligado ao colaborador muda junto

🟢 **Sem banco.** Correção urgente (ESTOQUE-CONTAGEM, parte 4).

## O bug

O vínculo colaborador ↔ login é pelo e-mail (sem coluna própria). Ao mudar o e-mail na **ficha do colaborador** (ou pela
**importação de colaboradores**), o sistema procurava **qualquer** usuário da empresa com o e-mail antigo e trocava o
e-mail dele junto. Um colaborador cadastrado com o e-mail do dono (SUPER_ADMIN) levou a troca para o login do dono, que
ficou sem conseguir entrar (o e-mail de login dele tinha virado outro).

O mesmo casamento solto existia em mais dois lugares:
- **Acesso ao app › desligar** inativava qualquer usuário com o e-mail do colaborador (inclusive o dono);
- **Inativar colaborador › inativar o usuário junto** oferecia o login do dono.

## A regra agora (`lib/colaborador/login-vinculado.ts`)

| Login com o e-mail antigo | Muda junto com a ficha/planilha? |
|---|---|
| Papel **TECNICO** (criado em "Acesso ao app"), e **nenhum outro colaborador** com o mesmo e-mail | **Sim** (como antes) |
| Papel TECNICO, mas o e-mail também está em **outro colaborador** (qualquer situação) | **Não** — avisa: "O e-mail antigo também está em …" |
| **SUPER_ADMIN, ADMIN, GERENTE, OPERADOR** (login do painel) | **Nunca** — avisa: "O e-mail antigo é login de …, usuário do painel. Esse login não mudou…" |

- O e-mail do **colaborador** muda sempre (o aviso não impede salvar).
- **Dois colaboradores com o mesmo e-mail:** grava e avisa ("Outro colaborador usa este e-mail: …"), na ficha (cadastrar e
  editar) e na prévia da importação.
- **Apagar o e-mail** continua recusado só para quem tem o login do app ligado; o colaborador com o e-mail de um login do
  painel pode ficar sem e-mail (o login do painel não muda).
- A gravação ainda confere o papel no próprio `update` (`where: { id, role: "TECNICO" }`): mesmo que algo escape, o
  banco não troca o e-mail de um login do painel.
- **Acesso ao app › desligar** com o e-mail de um login do painel: recusado no campo ("Este e-mail é login de um usuário do
  painel, não do app…").
- **Inativar colaborador:** o dono (SUPER_ADMIN) nunca aparece como "usuário vinculado" para inativar junto. Administrador
  e gerente continuam aparecendo, com as travas de Configurações › Usuários (o próprio usuário, o último administrador).

A tela mostra os avisos num toast depois de salvar; a importação, na coluna de avisos da prévia.

## Testes

`tests/unit/colaborador-login-vinculado-pg.test.ts` (PostgreSQL real, dados fictícios): o caso do bug (colaborador com o
e-mail do dono), administrador e gerente, o login do app que continua mudando, o vínculo ambíguo, o e-mail repetido
(editar e cadastrar), a importação (prévia e gravação), desligar o acesso e inativar.
