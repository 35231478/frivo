# Notificações do colaborador definidas pela gestão

**O pedido (Zé):** hoje, em Perfil › Notificações, o técnico desliga qualquer aviso e ainda tem "Desativar neste
aparelho". Ele pode desligar tudo e sumir. Quem define é a **gestão**.

## Como ficou

### 1. Configurações: Equipes › App do colaborador › "Notificações no celular"

Sem tela nova: é uma seção junto das outras opções do app. Cada aviso do app tem três estados, por empresa:

| Estado | No app do técnico | No envio |
|---|---|---|
| **Obrigatório** | Ligado e travado, com cadeado e "Definido pela empresa". | Envia **mesmo** com uma preferência antiga desligada no banco. |
| **Opcional** | O técnico escolhe, como antes. | Segue a escolha dele. |
| **Desligado** | Não aparece. | **Nunca** envia. |

**O padrão ao nascer:**
- **Obrigatório:** Nova OS para você, OS reagendada, OS cancelada, Atividade esquecida e Mensagem nova no chat.
- **Opcional:** Ressalva/nota baixa no aceite e Despesas de campo.

**As empresas existentes recebem esse padrão pelo código.** A coluna nova nasce nula, e nulo vale o padrão: nenhum
`UPDATE`.

**Quem configura:** quem tem Configurações › Gerenciar (a mesma permissão das outras opções do app). O técnico não.

### 2. No app (Perfil › Notificações)

- **Obrigatórios:** ligados e travados (cadeado + "Definido pela empresa"), sem chave.
- **Opcionais:** com a chave, como antes.
- **"Desativar neste aparelho"** só aparece se **nenhum** aviso for obrigatório. Com algum obrigatório, aparece no lugar
  "Notificações exigidas pela empresa". "Enviar teste" continua.

### 3. O que o sistema não consegue impedir: detectar e avisar

Negar a permissão no celular ou não instalar o app, o sistema não impede. Então ele **detecta**: colaborador no modo
técnico, numa empresa com algum aviso obrigatório, **sem inscrição de push que ainda receba**. Os casos são:
- nunca ativou;
- negou a permissão;
- a inscrição foi recusada de vez (403, 404 ou 410);
- a inscrição falha sempre (5 falhas seguidas).

**Onde a gestão vê:**
- **Painel de Pendências:** "Colaboradores sem notificações no celular". Aparece para quem vê Equipes. Com um só, abre a
  ficha dele; com vários, a lista já filtrada. Fica **fora do número do sino**: é um estado, não uma tarefa do dia, e
  manteria o sino aceso por dias.
- **Lista de colaboradores:** o selo "Sem notificações no celular há N dias" e o filtro do mesmo nome.
- **Ficha do colaborador:** o mesmo aviso, com o porquê na ⓘ.

**"Há N dias"** conta desde a última notificação que **chegou** a um aparelho dele, ou desde que o usuário existe.

**No próprio app:** o cartão do Meu dia vira **"Ative as notificações: exigido pela empresa"**, com o passo a passo
(no iPhone, instalar na tela de início). Esse cartão **fica fixo**: não some com o tempo nem com "Agora não", só quando
está feito. Sem aviso obrigatório, continua o cartão dos primeiros dias de antes (D8).

**Nada trava o trabalho** (decisão do dono): avisar, não bloquear.

**Servidor sem as chaves de notificação:** ninguém recebe nada, então ninguém é apontado.

### 4. Renomeado

"Mensagem nova na conversa da OS" passou a ser **"Mensagem nova no chat"** (o chat agora é por pessoa).

### 5. O escritório

Meu perfil › Notificações fica como estava, com as preferências pessoais. A regra da empresa vale **só para o modo
técnico** (o app do colaborador), tanto no envio quanto na tela.

## Prints (dados fictícios, banco local)

`docs/prints/notificacoes-gestao/antes/` (master) e `.../depois/`.

| Tela | O que muda |
|---|---|
| `iphone-03` / `android-03-perfil-avisos` | Antes: 7 chaves, "Mensagem nova na conversa da OS". Depois: os obrigatórios ligados e travados (cadeado + "Definido pela empresa"), "Mensagem nova no chat"; só os opcionais com chave. |
| `*-01-meu-dia` | Antes: "Instale o app e ative as notificações" (some com "Agora não"). Depois: "Ative as notificações: exigido pela empresa", fixo. |
| `desktop-app-colaborador` / `celular360-app-colaborador` | A seção nova "Notificações no celular" (7 avisos × 3 estados; alvos de 44 px no celular). |
| `desktop-pendencias` | "Colaboradores sem notificações no celular". |
| `desktop-colaboradores` / `desktop-ficha` | O selo e o filtro; na ficha, o aviso no topo. |

**Auditoria automática no celular (360 px e iPhone):**
- **Rolagem lateral:** nenhuma.
- **Alvos menores que 44 px no Perfil:** caíram de 7–8 para 2. Os 2 que sobram são as chaves dos dois avisos
  opcionais, o mesmo componente de antes.
- **Corrigido pelo print:** o selo da lista invadia a coluna Status. Na tabela, ele agora usa a forma curta
  ("Sem notificações há N dias") e quebra a linha; há um teste de tela para isso.

## SQL (🔵, aditivo e idempotente)

`prisma/sql/2027-02-23_app_push_regras.sql`: uma coluna nova `configuracoes.app_push_regras` (JSONB, nula, sem
`DEFAULT` e sem `UPDATE`). Testado 3× e idêntico ao Prisma.

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-02-23_app_push_regras.sql
```

## Testes

| Arquivo | O que prova |
|---|---|
| `notificacoes-gestao-pg` (PostgreSQL real) | Os 3 estados no envio, incluindo a preferência antiga desligada × obrigatório; o escritório fora da regra; o isolamento entre empresas; a rota do Perfil (travado, desligado some, o técnico só grava o opcional); quem configura; a detecção (nunca ativou, recusada de vez, falhando sempre, a última entrega, sem obrigatório, sem chaves); Pendências (escopo, fora do número, um × vários) e o filtro da lista. |
| `notificacoes-gestao-ui` | A seção das Configurações (os 7 avisos × 3 estados, o padrão, os alvos de 44 px, salvar); o cartão fixo do Meu dia; as regras puras. |
| `push-ui` (+) | O Perfil com aviso travado: cadeado, sem chave, sem "Desativar neste aparelho"; o escritório não muda. |
| `sql-app-push-regras` | O SQL: só aditivo, nulo, idêntico ao Prisma. |
