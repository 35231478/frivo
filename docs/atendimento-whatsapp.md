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
| **1 — Fundação** (este) | Tabelas, módulo desligado por padrão, RBAC, Configurações › WhatsApp, cliente da Cloud API, webhook (assinatura, verify token, idempotência, mídia no Blob), envio na janela de 24 h | `2027-04-05_whatsapp_atendimento.sql` |
| 2 — Tela de Atendimento e caixa | 3 colunas (conversas, conversa, ficha), resposta e anexo, aviso da janela, "em atendimento por", lido/não lido; a conversa aberta na caixa de Solicitações | leituras |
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

## Arquivos

- `lib/whatsapp/`:
  - `assinatura`, `aviso`, `janela`, `midia` e `telefone`: regras puras;
  - `meta`: cliente da Graph API;
  - `conta-server`, `receber-server` e `enviar-server`.
- `app/api/webhooks/whatsapp/route.ts`
- `app/api/configuracoes/whatsapp/` (`route.ts`, `testar`, `teste-envio`)
- `components/config/whatsapp-config-client.tsx` e `components/config/telas/whatsapp.tsx`
- `prisma/sql/2027-04-05_whatsapp_atendimento.sql`
- O passo a passo para conectar um número está em `docs/whatsapp-conectar-numero.md`.
