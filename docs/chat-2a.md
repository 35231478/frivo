# CHAT-2 (PR A) — "Meu encarregado"

**O pedido:** além da conversa com o escritório, cada técnico conversa com o **encarregado**: o líder da equipe dele. Os setores (Financeiro, RH…) e a transferência ficam para o PR B.

## 1. Quem tem a conversa

O encarregado é um **papel**, não uma pessoa fixa: o líder (`equipes.lider_id`) de cada equipe **ativa** de que o técnico é membro, tirando ele mesmo.

| Situação do técnico | O que aparece no Chat do app |
|---|---|
| Sem equipe, ou só em equipe sem líder | **A tela de hoje**: direto na conversa com o escritório, sem lista e sem "voltar" (nada de conversa órfã) |
| Membro de equipe com líder | Lista curta: **Escritório** e **Meu encarregado** (com o nome do líder embaixo) |
| É o líder da equipe | Lista curta: **Escritório** e **uma conversa por membro** (foto ou iniciais, "Equipe"). Ele não tem "Meu encarregado" na equipe que lidera |
| Membro de uma equipe e líder de outra | As duas coisas: "Meu encarregado" e as conversas dos membros |

**Regras de quem conta:**
- **Equipe inativa** não conta.
- **Técnico inativo**, ou **sem login no app** (técnico e usuário se ligam pelo e-mail, como no resto do chat), fica de fora: não há com quem conversar.
- **Outra empresa** nunca aparece.

## 2. Quem vê o quê

As regras moram **num lugar só**: `lib/chat/canais.ts`. Toda leitura de mensagem passa por ali.

| Quem | Conversa do encarregado | Mensagem do encarregado com OS, dentro da OS |
|---|---|---|
| O técnico (dono da conversa) | vê e escreve | vê |
| O líder atual dele | vê **o histórico todo** e responde | vê |
| Outro técnico (até da mesma equipe ou da mesma OS) | não | **não aparece, e nem o contador conta** |
| Escritório (não admin) | não | não aparece, e nem o contador conta |
| Admin | não aparece na lista "Conversas" por pessoa | **vê**, na conversa da OS e nos comentários da OS |

**O admin vê todos os canais.** É uma decisão revisável, num ponto só do código: `adminVeTodosOsCanais` em `lib/chat/canais.ts`. Para virar opção, basta trocar essa função. Neste PR, o admin vê as mensagens do encarregado **dentro da OS**. A tela "Conversas" por pessoa continua sendo só a conversa com o escritório.

### Troca de líder ou de equipe

- **O líder novo** passa a ver a conversa **com o histórico** (é assunto de trabalho) e responde dali em diante.
- **O líder antigo** deixa de ver na hora.
- **O balão** sempre mostra o nome de quem falou: a resposta antiga continua com o nome do líder que escreveu.

### O que fica separado da conversa com o escritório

- **Nas listas:** a mensagem do encarregado não entra em nenhuma lista do escritório (Pessoas, OS), nem na "última mensagem".
- **Nos contadores:** não conta no sino nem no ícone de conversas.
- **No ✓✓:** não entra no ✓✓ da OS.
- **Nos equipamentos:** não entra no histórico do equipamento. A foto da conversa do encarregado **nunca** se vincula a equipamento.

## 3. O app

- **A lista curta** tem o nome, quem atende e as não lidas. Tocar abre a conversa; o "voltar" do topo (e o do celular) volta para a lista.
- **A 1ª vez,** sem lista guardada no aparelho, o Chat abre como hoje: a conversa já traz a lista e a guarda. Se houver outras conversas, aparece o "voltar". Da vez seguinte, a lista abre primeiro, também sem sinal.
- **Conversa do encarregado:**
  - **Título:** "Meu encarregado", com o ⓘ explicando quem lê.
  - **Campo de escrever:** "Escreva para o encarregado". Na do líder, "Escreva para Diego Membro".
  - **Balão:**
    - a do líder: "Bruna Líder · encarregado";
    - a do técnico vista pelo líder: "Diego Membro · para o encarregado".
  - **OS:** o seletor de OS vale igual, e a mensagem pode levar uma OS.
- **Sem sinal:**
  - **Escrita:** a mensagem vai para a **mesma fila** de sempre e leva o canal (e, do líder, o destinatário).
  - **Guarda:** cada conversa é guardada à parte no aparelho.
  - **Separação:** a mensagem da fila de uma conversa nunca aparece na outra.
- **O contador do Chat na barra** soma a conversa com o escritório e todas as do encarregado.
- **A presença** continua igual: o técnico não vê quem do escritório está online.

## 4. Notificação (push)

| Quem escreveu | Quem recebe | O toque abre |
|---|---|---|
| O técnico | Só os líderes dele (no app) | A conversa daquele membro (`/tecnico?ver=chat&c=equipe:<usuário>`) |
| O líder | Só o técnico | "Meu encarregado" (`/tecnico?ver=chat&c=encarregado`) |

Nunca o escritório, nem os outros técnicos da OS, nem quando a mensagem tem OS.

## 5. Dados (🔵 SQL `prisma/sql/2027-03-04_chat_2a_encarregado.sql`)

O SQL é aditivo e idempotente, sem UPDATE e sem mexer em perfis:

- **`os_comentarios.canal`:** TEXT NOT NULL DEFAULT `'PRINCIPAL'`. As mensagens que já existem ficam na conversa principal **pelo padrão da coluna**.
- **`os_comentarios.setor_id`:** opcional. É para o PR B; fica nula em todas.
- **Índice** `(empresa_id, canal, setor_id, criado_em)`: as listas e os contadores por canal, sem varrer a empresa.
  - O `CREATE INDEX` trava as gravações em `os_comentarios` enquanto é criado. A tabela é pequena, então são segundos.
- **`conversa_leituras_canal`:** até quando cada pessoa leu cada conversa de canal. A principal continua em `conversas_leituras`.

**Na mensagem:**
- **Dono:** a conversa é **do técnico** (o dono). A do líder grava `para_usuario_id` = o técnico, e a do técnico, nulo.
- **Quem pode escrever** é conferido no servidor:
  - o técnico, só se tem encarregado;
  - o líder, só para membro dele;
  - fora disso, 403 com o motivo.

## 6. Consultas (sem N+1)

Os números foram medidos no teste com PostgreSQL real (`tests/unit/chat-2a-pg.test.ts`) e são **os mesmos com 2 ou 3 membros**:
- **A lista do app:** 12 consultas.
- **O tempo real do app:**
  - 14 consultas, para o líder.
  - Para quem não tem equipe, são 3 consultas a mais que antes: as equipes de que é membro, as que lidera e a leitura das conversas de canal.
  - **Por que a leitura de canal entra no tempo real:** ler "Meu encarregado" precisa atualizar o contador da barra na hora. Com dois líderes, o ✓✓ já pode estar gravado pelo outro, e só a leitura de quem lê muda. O print mostrou o contador parado e o teste cobre esse caso.
  - O tempo real não lê fotos (avatar): só a lista lê, numa consulta para a equipe toda.

## 7. Testes

- **`tests/unit/chat-2a.test.ts`** (regras puras):
  - quem vê cada canal e a decisão do admin;
  - a chave da conversa;
  - a fila separada por conversa e o destino do envio;
  - os endereços (push e vista) e o formato da mensagem.
- **`tests/unit/chat-2a-pg.test.ts`** (PostgreSQL real, rotas reais):
  - quem tem a conversa (sem equipe, sem líder, o próprio líder, equipe inativa, outra empresa);
  - a separação da principal e do escritório;
  - quem escreve para quem (403);
  - ✓✓ e não lidas;
  - privacidade na OS (o colega da OS, o operador, o admin, o sino);
  - push;
  - o contador somado;
  - a troca de líder;
  - consultas iguais com mais membros.
- **`tests/unit/chat-2a-app-ui.test.ts`** (tela do app, banco do aparelho e motor reais):
  - a tela de hoje sem encarregado;
  - a 1ª vez com "voltar";
  - a lista guardada;
  - a conversa do encarregado;
  - o líder com o destinatário.
- **`tests/unit/sql-chat-2a.test.ts`:** o SQL rodado num banco como o de hoje, duas vezes, fica idêntico ao Prisma e a mensagem de antes fica na principal.
