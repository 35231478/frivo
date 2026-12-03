# Atendimento WhatsApp — Fase 1

**Objetivo do dono:** acabar com o "grupo de solicitações". Hoje o cliente manda WhatsApp para qualquer pessoa da
equipe, ela repassa e a mensagem se perde. Com o módulo, o número de WhatsApp **da empresa** fica dentro do Frivo, e
toda mensagem cai na **mesma caixa de Solicitações** do portal e do QR, canal "WhatsApp".

O módulo é vendido a todas as empresas clientes do Frivo:

- cada uma conecta o **próprio número**;
- nada fica fixo no código;
- ele nasce **desligado**.

O histórico de conversas antigo **não** entra (decisão do dono).

## Os PRs

| PR | O quê | SQL |
|---|---|---|
| **1 — Fundação** (#370, no master) | Tabelas, módulo desligado por padrão, RBAC, Configurações › WhatsApp, cliente da Cloud API, webhook (assinatura, verify token, idempotência, mídia no Blob), envio na janela de 24 h | `2027-04-05_whatsapp_atendimento.sql` |
| **2 — Tela de Atendimento e caixa** | 3 colunas (conversas, conversa, ficha), resposta e anexo, aviso da janela, "em atendimento por", lido/não lido; a conversa aberta na caixa de Solicitações | `2027-04-06_whatsapp_leituras.sql` |
| 3 — Cliente | Identificação pelo telefone, escolha entre vários cadastros, cadastro rápido ou vínculo, painel direito | — |
| 4 — Conversa → OS | Abrir OS (Solicitação de origem `WHATSAPP`, mídia anexada), vincular a uma OS, criar orçamento, a conversa na OS e no cliente | valor de enum |
| 5 — Alarmes, modelos e Embedded Signup | Pendências e push no horário comercial, resposta automática fora do expediente, modelos, botão "Conectar WhatsApp" | modelos |

## O que o PR 1 entrega

- **Módulo "Atendimento pelo WhatsApp"** (`whatsapp`) no catálogo, com `padraoDesligado`:
  - sem linha em `empresa_modulos`, está **desligado**;
  - se a leitura do banco falhar, também fica desligado;
  - liga em Configurações › Módulos;
  - para os outros módulos, a regra continua "ausência = ligado".
- **RBAC "Atendimento pelo WhatsApp"**: **Atender**, **Ver todas as conversas** e **Gerenciar**.
  - Sem "visualizar": entra quem tem qualquer uma delas.
  - Nenhum perfil existente ganha essas ações (sem `UPDATE` em `perfis`).
- **Configurações › Conta › Integrações › WhatsApp** (só com o módulo ligado e "Gerenciar"):
  - phone number id, WABA id, token e segredo do app, **cifrados** (AES-256-GCM, `lib/crypto`);
  - a URL do webhook e o verify token, que aparece **uma vez** (no banco, só o hash);
  - "Testar conexão" em três passos: token e número, número na WABA, inscrição do app na WABA;
  - "Enviar mensagem de teste" (`hello_world`);
  - "Desconectar", que para tudo sem apagar nada.
- **Webhook** `/api/webhooks/whatsapp`:
  - `GET`: verificação com o verify token, comparado em tempo constante;
  - `POST`: só passa com `X-Hub-Signature-256` certa sobre o **corpo cru**; senão, 401;
  - a mensagem vai para a conta dona do *phone number id*, e só se a conta aceita aquele caminho;
  - **idempotente** por (conta, wamid);
  - status de saída só avançam;
  - conversa encerrada reabre;
  - a mídia baixa **depois** da resposta e vai para o Blob privado da empresa (`lib/arquivos`, tipo `whatsapp`).
- **Envio** (`lib/whatsapp/enviar-server`), o caminho **único** de toda mensagem que sai:
  - texto e mídia só com a janela de 24 h aberta, conferido no servidor antes de chamar a Meta;
  - fora da janela, só modelo aprovado;
  - erro da Meta vira FALHOU, com o motivo em português.

## O que o PR 2 entrega

- **Menu › Atendimento** (`/atendimento`), para quem tem Atender ou Ver todas, com o módulo ligado. Três colunas:
  - **conversas**: busca por nome ou telefone, filtros Abertas, Não lidas, Minhas, Sem dono e Encerradas (com a
    contagem), a prévia, a hora, "não lida" e o dono;
  - **a conversa**: as mensagens (texto, foto, áudio, vídeo, documento), o status de cada uma que saiu, os eventos
    ("Ana assumiu a conversa"), o aviso da janela de 24 h (aberta, fechando, fechada) e o campo de resposta com anexo;
  - **a ficha**: telefone, número da empresa e o atendimento (dono, desde quando). O cliente entra no PR 3.
  - No celular, uma coluna por vez (lista → conversa); a ficha abre por um botão.
- **"Em atendimento por"**: a conversa tem um dono por vez, e só o dono responde.
  - Responder uma conversa sem dono faz de quem respondeu o dono, **antes** de chamar a Meta e de forma condicional:
    duas pessoas ao mesmo tempo, uma ganha e a outra recebe "Ana assumiu esta conversa agora há pouco: nada foi enviado."
  - Assumir, Assumir no lugar de (tomar), Transferir, Devolver para a fila, Encerrar e Reabrir. Cada mudança é
    condicional ao dono que a tela mostrava e vira uma linha de evento na conversa (com o motivo, quando há).
- **Lido/não lido por pessoa** (tabela nova `whatsapp_leituras`): abrir a conversa marca como lida para quem abriu;
  "Marcar como não lida" volta.
- **Caixa de Solicitações** (Calendário): as conversas abertas que a pessoa vê entram ao lado das Solicitações-OS do
  portal e do QR, com o selo "WhatsApp", o dono e "Abrir conversa". O contador soma as duas no mesmo formato de antes.
- **Rotas** em `/api/atendimento/` (conversas, detalhe, ação, lida, mensagens, mídia, atendentes, caixa), todas com o
  módulo e o RBAC conferidos no servidor e o `empresaId` da sessão.

## Decisões de produto

1. **Uma caixa só**, confirmada pelo dono. A conversa aberta do WhatsApp é um item da caixa de Solicitações, ao lado
   das Solicitações-OS do portal e do QR. Não existe chat à parte.
2. **"Abrir OS" com um clique** cria a Solicitação como o portal e o QR, com origem `WHATSAPP`, e o "Aceitar" de hoje
   agenda. Confirmado; entra no PR 4.
3. **Desligado por padrão**: é o primeiro módulo com `padraoDesligado`. Liga em Configurações › Módulos, como os outros.
4. **RBAC** com Atender, Ver todas e Gerenciar. Confirmado.
5. **Um número por empresa** nesta fase. A tabela já aceita mais.
6. **Dois jeitos de assinar o webhook**, os dois sem nada fixo no código:
   - o app da Meta **da empresa**: o segredo fica cifrado na conta;
   - o app **do Frivo** (`META_APP_SECRET`), o modelo do Provedor de Tecnologia.

   Um app nunca grava em outra empresa: pela URL `?c=` vale só o número daquela conta, e pela URL do Frivo valem só as
   contas sem app próprio.
7. **Mensagem para empresa com o módulo desligado**, ou com o número desconectado: a Meta recebe 200, para não
   reenviar, e a mensagem é **descartada**. Desligar não apaga o que já existe.
8. **Mídia sem o armazenamento de arquivos**: até 4 MB vai para o banco (pendente), como os anexos da OS. Acima disso
   fica FALHOU, com "veja no celular". O limite de download é 25 MB.
9. **A mensagem de teste** fica registrada numa conversa **encerrada**, porque teste não é solicitação. Se a pessoa
   responder, ela reabre e cai na caixa.
10. **Alarmes e resposta automática** (ajustes do dono) entram no PR 5:
    - os alarmes contam só dentro do horário comercial (Configurações › Horário comercial);
    - a resposta automática fora do expediente é opcional, por empresa, uma vez por conversa por período.

    A coluna `config` (JSON) da conta já está pronta para guardar essas preferências sem outro SQL.

### PR 2

11. **Responder assume.** Quem responde uma conversa sem dono vira o dono na hora. É o que acaba com a resposta dupla:
    não existe "responder sem assumir".
12. **Tomar a conversa de outra pessoa** precisa de Atender **e** Ver todas (o supervisor). Quem só atende vê as sem
    dono e as suas; a de outra pessoa some da lista.
13. **Só "Ver todas", sem "Atender", é leitura**: acompanha tudo, não escreve, não assume. A tela explica o porquê.
14. **Encerrar solta o dono.** Se o cliente escrever de novo, a conversa volta **sem dono** para a fila (quem atendeu
    pode estar de folga). Reabrir pela tela faz de quem reabriu o dono.
15. **Lido é por pessoa**, não da conversa: a Ana ler não tira o "não lida" da dona.
16. **Os eventos ficam na conversa** (assumiu, transferiu, devolveu, encerrou, reabriu), como linhas discretas no meio
    das mensagens. Não mudam a prévia nem a ordem da lista e nunca vão para o cliente.
17. **Anexo pela tela até 4 MB** (limite do corpo da requisição na Vercel). Acima disso, a tela avisa antes de enviar.
18. **Nada é recusado depois de assumir**: com a janela fechada ou o número desconectado, a resposta é recusada antes,
    e ninguém vira dono de uma mensagem que não saiu.
19. **As prévias não usam emoji** (regra de design do Frivo): "Foto: defeito", "Documento: nota.pdf", "Áudio".
20. **A atualização é por consulta** (lista a cada 15 s, conversa aberta a cada 5 s, só com a aba visível). Sem
    WebSocket nesta fase: a Vercel não mantém conexão aberta.

## Arquivos

- `lib/whatsapp/`:
  - `assinatura`, `aviso`, `janela`, `midia` e `telefone`: regras puras;
  - `meta`: cliente da Graph API;
  - `conta-server`, `receber-server` e `enviar-server`.
- `app/api/webhooks/whatsapp/route.ts`
- `app/api/configuracoes/whatsapp/` (`route.ts`, `testar`, `teste-envio`)
- `components/config/whatsapp-config-client.tsx` e `components/config/telas/whatsapp.tsx`
- `prisma/sql/2027-04-05_whatsapp_atendimento.sql`
- PR 2:
  - `lib/whatsapp/atendimento.ts` (regras puras), `atendimento-server.ts` e `rota-atendimento.ts`;
  - `app/api/atendimento/` e `app/(dashboard)/atendimento/page.tsx`;
  - `components/atendimento/atendimento-tela.tsx` e `components/calendario/solicitacoes-gaveta.tsx`;
  - `prisma/sql/2027-04-06_whatsapp_leituras.sql`.
- O passo a passo para conectar um número está em `docs/whatsapp-conectar-numero.md`.
