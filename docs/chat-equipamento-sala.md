# Chat do app: o equipamento pela sala, o seletor e o selo "Automático" (A27)

O técnico acha o aparelho no local pela sala, não pelo nome do cadastro. Por isso o equipamento da foto passa a ser
chamado pela sala, em todo lugar: "Diretoria · Split 9.000".

## O rótulo pela sala

`lib/equipamento/rotulo-sala.ts`, puro, usado no servidor e no aparelho.

- A ordem: a sala primeiro, depois o tipo curto e a capacidade. Fica "Diretoria · Split 9.000", sem travessão e sem o
  "(parede)".
- Sala: a localização do cadastro. Sem ela, o setor faz as vezes da sala. O bloco é o setor quando há localização.
- Tipo curto: o rótulo do tipo sem o que vem entre parênteses e sem "Hi-Wall" ("Split Hi-Wall (parede)" fica "Split").
- Capacidade curta: "9.000" (sem "BTU/h"). Em TR fica "5 TR".
- Sem sala: o nome cadastrado. Sem nome: o tipo e a capacidade. Sem nada: "Equipamento".
- O balão da mensagem também mostra o rótulo pela sala (`equipTela`, em `lib/execucao/comentarios.ts`).

## O chip embaixo da foto

`components/chat/chip-equipamento.tsx`.

- Na caixa de escrever, embaixo da foto (ou da fila de fotos do A21), um chip com o equipamento atual pela sala.
  Ninguém escolheu e as regras não acharam: "Escolher equipamento", com a borda de atenção.
- Vinculado pelas regras (o único da OS, a atividade em andamento, o QR): o selo "Automático" no chip. O porquê fica no
  (i) ao lado; a frase "Vinculada automaticamente…" saiu da tela.
- Tocar no chip abre o seletor.
- Depois de trocar, aparece "Desfazer", que volta ao que estava.
- Com várias fotos (A21), o chip diz a quem vale ("Foto 2" ou "Todas"). "Todas" volta ao lote.
- No balão já enviado, a correção do equipamento abre o mesmo seletor (antes eram chips na linha).

## O seletor de equipamento

`components/equipamento/seletor-equipamento.tsx` (regras em `lib/equipamento/seletor.ts`). É um só, para o chat e
para quem mais precisar escolher o aparelho no local.

- Tela cheia em portal no `body` (camada de modal). O voltar do aparelho fecha o seletor.
- Pesquisa por sala, bloco, TAG, marca, tipo e código do QR: sem acento, sem caixa, cada palavra em qualquer campo.
- Botão de QR: lê o QR do equipamento e escolhe. Um QR de fora desta OS avisa e não escolhe.
- Sugestões no topo, sem repetir: "Em execução" (o equipamento aberto na atividade), "Último no chat" (o último
  vinculado numa foto desta OS na conversa) e "QR da foto".
- Resultados agrupados pelo bloco, na ordem natural ("Bloco 2" antes de "Bloco 10"), sem bloco no fim.
- Em cada linha: a sala em letra grande, o equipamento em letra pequena (tipo, capacidade, TAG, marca) e a miniatura
  da foto do cadastro. Sem foto ou com erro: o ícone do tipo.
- "Sem equipamento" separado, no fim.

## A miniatura do cadastro

- App: `GET /api/tecnico/equipamentos/[id]/capa` devolve a 1ª foto do cadastro.
  - Só para o técnico que tem esse equipamento numa atividade dele (o da atividade ou o principal da OS).
  - Sempre isolado pela empresa.
- Escritório: a rota de foto do equipamento que já existia (`/api/equipamentos/[id]/foto?i=0`).
- A lista do chat (`equipamentosDoChat`) diz se há foto (`cardinality(fotos) > 0`) sem carregar as fotos.

## Multiempresa

- Nada é configurável e nada é da Termofrio. A sala, o setor, o tipo e a capacidade vêm do cadastro de cada empresa.
- Toda consulta é filtrada por `empresaId`. A rota da capa confere a empresa e a atividade do técnico.

## Onde está

- Regras: `lib/equipamento/rotulo-sala.ts`, `lib/equipamento/seletor.ts`, `lib/chat/equipamento-foto.ts`.
- Servidor: `lib/chat/equipamentos-servidor.ts`, `lib/execucao/comentarios.ts`,
  `app/api/tecnico/equipamentos/[id]/capa/route.ts`.
- Tela: `components/chat/chip-equipamento.tsx`, `components/equipamento/seletor-equipamento.tsx`,
  `components/chat/conversa.tsx`, `components/chat/balao.tsx`.
- Testes: `tests/unit/chat-equipamento-sala.test.ts`, `tests/unit/chat-equipamento-sala-pg.test.ts`,
  `tests/unit/chat-1-1-equipamento-ui.test.ts`.
