# Chat do app: o estado real da OS, os chips em duas linhas e o título preso no topo (D2, A29, A28)

Pedidos do dono no teste de campo. Valem no app do técnico e na conversa da pessoa no escritório (os mesmos
componentes de `components/chat/`).

## D2: o selo diz o estado REAL da OS escolhida

**O defeito:** o chat dizia "Atividade em andamento" com a OS pausada. O servidor marcava como em andamento toda
atividade com status `EM_ANDAMENTO`, sem olhar a pausa aberta (`AtividadePausa` com `fim` vazio).

**A correção:**
- O servidor (`osDoDiaDoTecnico`) manda o `estado` de cada OS: Em andamento, Pausada, A fazer ou Concluída
  (`estadoOsChat`: a pausa aberta manda sobre o status).
- O ponto de "em andamento" fica em UMA OS só: a iniciada por último e **não pausada**. É também a OS padrão da
  mensagem; a pausada não é mais a padrão.
- No aparelho, o estado do servidor recebe o que a fila ainda não subiu (`estadoComFila`): pausar, retomar, iniciar e
  concluir sem sinal mudam o selo na hora. A recusada não vale.
- O selo, embaixo dos chips, diz o estado da OS **escolhida**: "Em andamento" (ponto cheio) ou "Pausada" (ponto
  vazado). A fazer e "Sem OS": sem selo.

## A29: os chips da OS em duas linhas

- Linha 1: o número e o local ("OS-4477 · Colégio Militar"). O local é a unidade da OS; sem unidade, o cliente.
- Linha 2, pequena: o tipo e o cliente ("Higienização · Conselho da Coord. Regional…"). O tipo é o tipo de OS; sem
  ele, o título da atividade. O cliente só aparece quando não é o próprio local.
- Cada linha corta no fim; o nome inteiro vai no nome acessível do chip.
- Ordem: a em andamento (a do ponto), as pausadas, as a fazer do dia e, no fim, as concluídas; dentro de cada grupo,
  a ordem do horário (`ordenarOsDoSeletor`).
- **Aberto de dentro de uma OS, ela já vem escolhida:** o "Abrir no Chat" dos comentários e o item Chat da barra de
  baixo, com uma OS aberta, levam a atividade de origem (`?ver=chat&a=<atividade>`). Vale até o técnico trocar. OS de
  outro dia (retrato no aparelho) entra no seletor e vem escolhida. A fileira rola até a escolhida.
- **Apelido da unidade:** o cadastro de unidade não tem campo de apelido hoje. O chip usa o nome completo, cortado no
  fim. Quando o cadastro ganhar o apelido (pendência para a sessão Escritório), basta o servidor mandar o apelido no
  `local` (`lib/chat/pessoas-servidor.ts` e o `local` da mensagem em `lib/execucao/comentarios.ts`).

## A28: o título da OS preso no topo

- A conversa é dividida em **trechos**: um por dia e, na conversa da pessoa, um por OS (`trechosDaConversa`, a mesma
  regra da etiqueta de antes). O separador de dia e a etiqueta da OS viram UM título numa linha só:
  "Hoje · OS-4475 · Henrique Santillo" (o local, não o cliente cortado). Sem OS: "Hoje · Sem OS". Na conversa de UMA
  OS (o escritório dentro da OS), só o dia.
- O título fica preso no topo ao rolar, como a data no WhatsApp. O título do trecho seguinte empurra o anterior.
- **iOS:** o título é `position: sticky` dentro do próprio trecho. Nada é `fixed` e não há desfoque, então o defeito do
  iPhone (fixo dentro de camada com `backdrop-blur` preso ao rodapé) não se aplica.
- Toque no título: abre a OS (só onde o técnico tem atividade, como antes).
- Toque longo (ou o botão direito do mouse): mostra só as mensagens daquela OS. Uma barra fina no alto diz qual
  ("OS-4475 · Henrique Santillo") com o X para voltar à conversa inteira. Arrastar o dedo (rolar) não filtra.
- Sem "Exibir dados do cliente", o local (a unidade) também não sai do servidor, como o cliente.

## Multiempresa

- Nada fixo de uma empresa: o local é a unidade cadastrada de cada cliente, o tipo é o tipo de OS da empresa (sem
  ele, o título da atividade) e os estados são os do sistema.
- Não há configuração nova: o chat sempre mostrou a OS; agora mostra o estado certo e o local.
- "Exibir dados do cliente" (Equipes › App do colaborador) continua valendo: desligado, nem o cliente nem a unidade
  saem do servidor.

## Onde está

- Regras: `lib/chat/regras.ts` (`estadoOsChat`, `ordenarOsDoSeletor`, `linhasDoChipOs`, `trechosDaConversa`,
  `tituloDoTrecho`, `filtrarPorOs`) e `lib/tecnico/chat.ts` (`estadoComFila`, `osDaOrigem`, `opcoesDoSeletor`)
- Servidor: `osDoDiaDoTecnico` em `lib/chat/pessoas-servidor.ts`; o local da mensagem em `lib/execucao/comentarios.ts`
- Telas: `components/chat/seletor-os.tsx`, `components/chat/titulo-trecho.tsx`, `components/chat/conversa.tsx`,
  `components/tecnico/chat.tsx`
- Testes: `tests/unit/chat-os-estado.test.ts` (regras e tela) e `tests/unit/chat-os-estado-pg.test.ts` (PostgreSQL
  real, rotas reais)
- Prints (390×844): `docs/prints/chat-d2-a29-a28/`
