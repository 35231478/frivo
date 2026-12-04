# Portal, rodada 2: D (aceitar o chamado na gaveta de Solicitações)

Pedido do dono depois do teste do #367: hoje, "Aceitar" na gaveta de Solicitações leva para `/ordens/nova`. Passa a resolver tudo na própria gaveta, sem sair do Calendário. A regra do contrato vale também na tela Nova OS.

Usa o que o B+C (#389, já no master) grava: tipo do problema, urgência e motivo do cliente.

## O que muda no escritório

### Aceitar na gaveta
Ao clicar em **Aceitar** numa solicitação:

- no computador, a gaveta se alarga de 24rem para 42rem, com animação suave (sem animação para quem pediu menos movimento no sistema);
- no celular, ela vira tela cheia;
- a lista dá lugar ao painel de aceite, com **Voltar às solicitações** no topo.

O painel, de cima para baixo:

1. **Resumo do pedido:** número, cliente, local e o texto do cliente.
2. **Prioridade:** já vem com a que a urgência do cliente pediu (Urgente = Alta), com "Cliente informou: Urgente — motivo" logo abaixo. Se quem aceita mudar, aparece "A reclassificação da urgência fica registrada no histórico" (o registro em si é do B+C).
3. **Tipo de OS:** já vem com o que o tipo do problema sugere (só se esse tipo de OS ainda estiver ativo), com "Sugerido por “Vazando água / pingando”: Manutenção corretiva".
4. **Agendamento do atendimento:** dia e hora. É o mesmo bloco da gaveta Editar OS.
5. **Quem executa:** um campo só, "Pesquisar equipe ou colaborador…", com o veículo embaixo. Só aparece quem tem a competência do tipo de OS.
6. **Equipamento:** já vem com o que o cliente vinculou; dá para trocar por outro equipamento ativo do local.
7. **Contrato:** pela regra abaixo.
8. **Observação.**

**Aceitar e agendar** grava pela rota de aceite de sempre. Depois disso, a solicitação sai da lista, aparece o aviso "Solicitação CHM-2 aceita e agendada para 10/12/2026 às 09:30." e o calendário recarrega.

Validação e erros:

- sem dia, hora ou quem executa, nada é enviado, e cada erro aparece no seu campo;
- um erro do servidor (por exemplo, "já foi tratada por outra pessoa") fica no painel, sem perder o que foi preenchido;
- **Esc** volta à lista em vez de fechar a gaveta.

### Regra do contrato (uma só, no aceite e na Nova OS)
Vigente é o contrato Ativo ou Em renovação que já começou e não terminou (sem data de fim = sem fim). Um contrato cobre o local quando o lista entre os cobertos ou quando não lista nenhum (vale para o cliente inteiro).

| Situação | O campo |
| --- | --- |
| Um único vigente cobre o local | Preenchido e **travado** (cadeado e "único contrato vigente deste local") |
| Mais de um cobre o local | Abre para **escolher**, com "(sugerido)" no que cita o local |
| Vigentes existem, mas nenhum cobre o local | Abre para escolher, sem sugestão |
| Nenhum vigente | "Sem contrato" |

O equipamento do chamado é sempre do local do chamado, então sugerir pelo local já cobre o equipamento.

Na **Nova OS**, a regra roda ao escolher o cliente e de novo a cada troca de endereço. Se a consulta falhar, o campo volta a ser a lista de antes.

## Decisões de produto

1. **O aceite antigo pela Nova OS continua existindo** para links antigos (`/ordens/nova?solicitacao=…`), mas a gaveta não leva mais para lá. Assim, notificações e favoritos já enviados não quebram.
2. **Primeiro a classificação, depois a agenda.** Prioridade e tipo de OS vêm antes de dia, hora e quem executa, porque o tipo de OS filtra quem pode executar. Com o tipo embaixo, quem preenche via "nenhum técnico com competência" sem entender o motivo, como apareceu no primeiro print.
3. **O tipo de OS sugerido pode esvaziar a lista de quem executa.** Isso acontece quando ninguém tem a competência. A gaveta mostra o mesmo aviso das outras telas ("habilite em Colaboradores › Competências ou deixe o tipo de OS em branco"). Não criei uma exceção para o aceite: um jeito só.
4. **No computador, a gaveta alargada se sobrepõe ao calendário.** O calendário continua reservando 24rem; ao voltar à lista, a gaveta encolhe. Empurrar o calendário a cada aceite faria a grade inteira pular.
5. **Esc no aceite volta à lista.** Um Esc acidental não perde o que foi preenchido nem fecha a gaveta inteira.
6. **O bloco de dia e hora foi extraído da gaveta Editar OS** (`CamposAgendamento`) e é usado nos dois lugares. A Editar OS não muda visualmente.
7. **A rota de aceite ganhou só `tipoOsId`** (+6/−1 linhas sobre o B+C), porque a sessão do WhatsApp também mexe nela. O tipo precisa ser da empresa e estar ativo; se não for, o erro aparece no campo. O restante (data, executores, contrato, equipamento, prioridade e histórico) segue pelo caminho de antes.
8. **A descrição volta igual à original** (`descricaoOriginal`), com o contato do QR Code quando veio por lá. O painel mostra só o texto do pedido, mas nada se perde no aceite.
9. **Duas rotas novas, só de leitura:** `GET /api/solicitacoes/[id]/aceite` (exige Ordens › editar) e `GET /api/contratos/atendimento` (exige Ordens › criar ou editar). Ambas respondem 404 para cliente, local ou solicitação de outra empresa.
10. **Sem SQL neste PR.** Nenhuma coluna nova; usa as do B+C.
11. **"Quem executa" virou um campo só de pesquisa, em todas as telas** (pedido do dono ao ver o primeiro print). Antes eram duas caixas: "Escolher uma equipe…" e "…ou escolha colaboradores".
    - Agora um botão abre a lista com a pesquisa já focada, em dois grupos: **Equipes**, com os integrantes discretos embaixo, e **Colaboradores**.
    - Digitar filtra os dois grupos, sem acento. A equipe também é achada pelo nome de um integrante.
    - Escolher uma equipe preenche os membros aptos, com o líder como responsável; escolher um colaborador o adiciona.
    - "Novo colaborador" fica no rodapé da lista (o mesmo cadastro rápido), já com o texto digitado como nome.
    - "Sem equipe (colaboradores avulsos)" só aparece quando há equipe escolhida.
    - O componente é o mesmo da Nova OS, da gaveta do Calendário, das visitas e das atividades da OS, das ocorrências do PMOC e do Gerar OS do orçamento, então a mudança vale em todas essas telas (um jeito só).
    - Os chips (com a coroa do responsável), o veículo e os avisos de competência continuam como estavam.
12. **Loja de Módulos: com o módulo Contratos desligado, o contrato some do aceite e da Nova OS.** O master trouxe o gate no meio deste PR.
    - A gaveta não mostra o campo de contrato.
    - `GET /api/contratos/atendimento` responde 403.
    - `GET /api/solicitacoes/[id]/aceite` devolve o contrato nulo.
    - A rota de aceitar, do master, já ignorava o contrato nesse caso.
13. **Loja de Módulos: o gate do Portal do cliente não alcança o aceite.** O gate do master cobre só o lado do cliente (`/portal` e `/api/portal`).
    - As solicitações também chegam pelo QR Code, e as que já existem precisam ser tratadas. Por isso a gaveta de Solicitações, `GET /api/solicitacoes/[id]/aceite` e a rota de aceitar continuam abertas com o Portal desligado, como a lista de solicitações do master.
    - A urgência e o tipo do problema que o cliente informou continuam aparecendo no aceite.

## Arquivos tocados que a sessão do WhatsApp também edita
Contagem de linhas sobre o B+C. Somando B+C e D sobre o master: gaveta +29/−8, rota de aceite +12/−2.


- `components/calendario/solicitacoes-gaveta.tsx`: +21/−8. O estado `aceitando`, a largura, o Esc e o botão Aceitar, que antes era um link.
  - Rebase sobre o WhatsApp PR 2 (#393): as conversas do WhatsApp continuam na mesma caixa, na ordem de chegada, com "Abrir conversa". Só o cartão do chamado ganhou o Aceitar na gaveta. Enquanto se aceita, o painel de aceite toma o lugar da caixa inteira (chamados, conversas e rodapé); aceito, a conversa segue lá.
- `app/api/solicitacoes/[id]/aceitar/route.ts`: +6/−1. O `tipoOsId`.
- `lib/solicitacoes.ts`: não foi tocado.

## Testes

- `tests/unit/portal-rodada2-d-ui.test.ts` (happy-dom), na gaveta:
  - alarga e preenche;
  - tipo de OS antes de quem executa;
  - erros por campo;
  - o corpo enviado;
  - lista e aviso depois do aceite;
  - modo escolher com sugestão;
  - Voltar e Esc;
  - sem contrato;
  - erro 409 no painel;
  - com as conversas do WhatsApp (#393) na mesma caixa: a ordem de chegada, a conversa sem Aceitar, e ela continua lá depois do aceite.
- Mesmo arquivo, na Nova OS: travado, escolher, sem contrato e a volta à lista antiga quando a rota falha.
- `tests/unit/portal-rodada2-d-pg.test.ts` (PostgreSQL real), rotas de leitura:
  - o aceite preenchido;
  - travado e escolher;
  - tipo de OS inativo sem sugestão;
  - 404 para outra empresa, 403 sem permissão, 409 depois de aceita;
  - `/api/contratos/atendimento` nos três modos, incluindo contrato vencido, local de outro cliente e outra empresa.
- No mesmo arquivo pg, a rota de aceite: o tipo de OS gravado na atividade e o 400 para tipo de outra empresa ou inativo.

## Prints
Em `docs/prints/portal-rodada2-d/`, com dados fictícios do banco local, a 1366 e 390 px.
