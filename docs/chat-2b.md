# CHAT-2 (PR B) — setores e transferência

**O pedido:** cada empresa cria setores (Financeiro, RH, Compras…), e cada setor vira uma conversa à parte entre o técnico e quem atende o setor. Uma conversa pode ser passada de um canal para outro.

## 1. Configurar

**Onde:** Equipes › App do colaborador › Conversas › Setores, a mesma seção do nome e da imagem da conversa. Salva pelo mesmo botão "Salvar preferências", e só quando algo mudou.

- **Nome:** até 30 caracteres, sem repetir (maiúsculas não contam).
- **Imagem:** como a da conversa principal. É recortada quadrada e reduzida no navegador; sem imagem, fica o ícone.
- **Ativo:** desmarcado, o setor some da lista do app para quem não tem conversa nele. Para quem tem, a conversa fica **só para leitura**, com o aviso "Setor inativo: a conversa fica só para leitura.".
- **Quem atende:** pessoas ativas do escritório. Técnico não atende setor.
- **A ordem** da lista é a ordem do app.
- **Limite:** no máximo 20 setores.
- **Setor nunca se apaga.** O setor novo ainda não salvo pode "Desistir"; o salvo, só inativar.
- **Quem configura:** só quem tem **Configurações › Gerenciar**. Os outros recebem 403.

## 2. Quem vê

As regras moram no mesmo lugar do encarregado: `lib/chat/canais.ts`.

| Quem | Conversa de um setor | Mensagem de setor com OS, dentro da OS |
|---|---|---|
| O técnico (dono) | vê e escreve (setor ativo) | vê |
| Quem atende **aquele** setor | vê e responde a de todos os técnicos | vê, e conta no sino e na lista |
| Quem atende **outro** setor | não (403) | não aparece, e nem o contador conta |
| O líder da equipe | não | não |
| O resto do escritório | não (403) | não aparece, e nem o contador conta |
| Admin | vê todos os setores (`adminVeTodosOsCanais`) | vê |

A foto de uma mensagem de setor **nunca** se vincula a equipamento.

## 3. O app

- **A lista curta** fica nesta ordem: **Escritório**, os setores ativos (na ordem da configuração), "Meu encarregado" e, para o líder, as conversas da equipe.
  - **Setor inativo** aparece só se o técnico já tem conversa nele, marcado "Inativo".
  - **Empresa sem setores e técnico sem líder:** exatamente a tela de hoje.
- **A conversa de um setor:**
  - o título e a imagem são os do setor;
  - o campo de escrever diz "Escreva para Financeiro";
  - o balão de quem atende mostra "Ana Souza · Financeiro".
  - Cada mensagem pode levar uma OS.
- **Sem sinal:** a mensagem vai para a mesma fila de sempre, levando o canal e o setor. A fila separa cada conversa, então uma mensagem nunca aparece em outra.
- **O contador da barra** soma a conversa com o escritório, as do encarregado e as dos setores.

## 4. O escritório

- **Conversas › Pessoas:** se a pessoa atende algum setor, aparecem os chips **Escritório · Financeiro · …**, cada um com quantas conversas estão por ler.
  - Tocar num setor mostra a lista daquele setor.
  - Abrir uma pessoa abre a conversa dela **naquele setor** (`/conversas?pessoa=…&setor=…`, o mesmo endereço do push).
  - **Sem setores:** a tela de sempre.
- **O ícone do topo** soma as conversas de setor por ler, de quem atende.

## 5. Transferir

- **Onde:** o botão **Transferir** no cabeçalho da conversa da pessoa (quem tem Conversas › Enviar).
- **Destinos:** a conversa principal (se a de agora é um setor) e os setores **ativos**, menos o de agora. O motivo é opcional, até 200 caracteres.
- **O que fica registrado** (`conversa_transferencias`): de onde, para onde, quem, o motivo e quando.
  - **As mensagens antigas ficam onde estão** (nunca se editam). As novas seguem na conversa de destino.
- **O aviso** aparece nas duas conversas, no lugar da hora dele:
  - **No app:**
    - na conversa de origem: "Conversa passada para Financeiro", com o atalho **Abrir**;
    - na de destino: "Conversa recebida de Escritório".
  - **No escritório:** o mesmo aviso, mais quem passou e o motivo. O atalho só aparece se a pessoa tem acesso à conversa de destino.
  - **Decisão de texto:** o aviso fica sem artigo ("passada para Financeiro"), porque o artigo não serve para todo nome de setor.
- **Quem pode transferir:**
  - da conversa principal, quem tem Conversas › Enviar;
  - de um setor, só quem o atende (ou o admin).
- **Destinos recusados:**
  - destino inativo (409);
  - o mesmo canal (400);
  - setor de origem que a pessoa não atende (403);
  - outra empresa (404).
- **Push:** quem atende o setor de destino (menos quem transferiu) recebe "Conversa de Diego passada para Financeiro". O toque abre a conversa. Destino principal: sem push.

## 6. Push das mensagens

| Quem escreveu | Quem recebe | Título e ícone |
|---|---|---|
| O técnico, num setor | Só quem atende o setor | O nome e a imagem do setor |
| Quem atende o setor | Só o técnico | O nome e a imagem do setor; o toque abre `/tecnico?ver=chat&c=setor:<id>` |

O service worker passou a aceitar também o ícone `/api/publico/setor-imagem/<id>?v=<versão>`. É público pelo mesmo motivo da imagem da conversa: o sistema do aparelho busca o ícone sem a sessão.

## 7. Correção que vem do PR A (✓✓)

- **O problema:** ao abrir a conversa de um membro, o líder marcava como lidas todas as mensagens dos "outros". Com dois líderes, o líder B marcava a mensagem que o líder A mandou ao técnico.
- **A correção:** o ✓✓ agora é sempre do **outro lado da conversa**. O técnico marca o que os outros escreveram; o líder (ou quem atende o setor) marca só o que o técnico escreveu (`autoresQueLeio`, em `lib/chat/canais.ts`).
- **Cobertura:** testado no setor, com dois atendentes.

## 8. Dados (🔵 SQL `prisma/sql/2027-03-05_chat_2b_setores.sql`)

- **Tabelas novas:** `conversa_setores`, `conversa_setor_atendentes` e `conversa_transferencias`.
- **Chave estrangeira** de `os_comentarios.setor_id` (a coluna do PR A, nula em todas) para `conversa_setores`.
- **O SQL:**
  - é aditivo e idempotente, sem UPDATE e sem mexer em perfis;
  - cada chave estrangeira só é criada se ainda não existe **naquela tabela**;
  - depende do SQL do PR A, que já está em produção.

## 9. Consultas

- **A lista curta do app** fez 15 consultas, o mesmo número com 3 ou 4 setores (sem N+1; medido no teste com PG real). As não lidas de todos os setores saem em duas consultas.
- **Limite conhecido:** a lista Pessoas do escritório (principal ou setor) faz, como antes do CHAT-2, uma consulta da última mensagem por pessoa. As não lidas de setor saem juntas, em duas consultas.

## 10. Testes

- **`chat-2b.test.ts`** (puro):
  - quem vê cada setor e o admin;
  - o ✓✓ do outro lado;
  - o texto e o lugar do aviso;
  - a fila e o envio do app;
  - os endereços, o ícone do push e o formato do que se salva.
- **`chat-2b-pg.test.ts`** (PostgreSQL real, rotas reais):
  - Configurações (permissão, ordem, quem atende, nada se apaga, outra empresa);
  - a lista do app;
  - quem vê (RH, operador e líder: não);
  - escrever e responder;
  - push;
  - ✓✓ com dois atendentes;
  - setor inativo;
  - privacidade na OS;
  - transferir (registro, avisos, push, recusas, outra empresa);
  - contadores;
  - consultas iguais com mais setores.
- **`chat-2b-ui.test.ts`** (telas do escritório e da configuração):
  - sem setores, a tela de sempre;
  - chips, conversa de setor e envio com o setor;
  - transferir com destino e motivo, o aviso e o atalho;
  - setor inativo;
  - Configurações (novo, quem atende, ordem, inativar, desistir).
- **`chat-2b-app-ui.test.ts`** (o app, com banco do aparelho e motor reais):
  - a lista com setores;
  - a conversa do setor;
  - a fila com o setor;
  - só leitura;
  - o aviso com o atalho.
- **`sql-chat-2b.test.ts`:** o SQL num banco como o de hoje, rodado duas vezes, fica idêntico ao Prisma, e a chave estrangeira vale.
