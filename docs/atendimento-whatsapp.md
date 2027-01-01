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
| **2 — Tela de Atendimento e caixa** (#393, no master) | 3 colunas (conversas, conversa, ficha), resposta e anexo, aviso da janela, "em atendimento por", lido/não lido; a conversa aberta na caixa de Solicitações | `2027-04-06_whatsapp_leituras.sql` |
| **3 — Cliente** (#395, no master) | Identificação pelo telefone, escolha entre vários cadastros, cadastro rápido ou vínculo, painel direito | nenhum |
| **4 — Conversa → OS** (#396, no master) | Abrir OS (Solicitação de origem `WHATSAPP`, mídia anexada), vincular a uma OS, criar orçamento, a conversa na OS e no cliente | `2027-04-07_whatsapp_os.sql` |
| **5 — Alarmes, modelos e Embedded Signup** | Alarmes no horário comercial (Pendências, sino e celular), resposta automática fora do expediente, modelos (cadastro e envio), botão "Conectar WhatsApp" preparado | `2027-04-08_whatsapp_modelos.sql` |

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
  - **a ficha**: telefone, número da empresa e o atendimento (dono, desde quando). O cliente entrou no PR 3.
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

## O que o PR 3 entrega

- **Identificação pelo telefone** quando a conversa nasce. O número é comparado pela chave **DDD + 8 últimos dígitos**,
  que acha o mesmo número com ou sem o 9 da frente e com ou sem o 55, com:
  - o celular, o telefone e o WhatsApp de faturamento do cliente;
  - o WhatsApp e o telefone dos contatos do cliente.

  Só cadastros ativos, só da empresa. Achou **um** cliente: a conversa nasce vinculada (e ao contato, se o número é de
  um contato só) e ganha a linha "Cliente identificado pelo telefone: Alfa Frio". Achou vários ou nenhum: nasce sem
  cliente.
- **O painel direito** mostra o cliente:
  - vinculado: o nome (com link para o cadastro), razão social, documento, cidade e o contato;
  - as OS do cliente: quantas em aberto e as 5 mais recentes, com o status e o link;
  - sem cliente: os cadastros com o mesmo telefone, cada um com "Vincular", e a escolha de outro cliente;
  - **cadastro rápido** no mesmo seletor da OS, já com o telefone e o nome do WhatsApp;
  - **Trocar**, **Desvincular** e **Guardar o número** (vira um contato do cliente, com o nome do perfil).
- Cada mudança vira uma linha na conversa ("Ana vinculou a conversa ao cliente Alfa Frio").
- A **busca da lista** também acha pelo nome do cliente vinculado.
- Rota nova: `GET` e `POST /api/atendimento/conversas/[id]/cliente`.

## O que o PR 4 entrega

- **Abrir OS** no painel da conversa (com o cliente vinculado). É a **Solicitação do cliente**, do mesmo jeito que o
  portal e o QR Code:
  - a OS nasce com origem `WHATSAPP`, em "Aguardando atendimento", com o número da OS e o número do chamado;
  - entra na caixa de Solicitações com o canal **WhatsApp** e o atalho "Abrir conversa";
  - o **Aceitar** de sempre agenda; o **Recusar** de sempre cancela, com o motivo no histórico.
  - O formulário traz:
    - o endereço e o equipamento do cliente;
    - a prioridade;
    - a **descrição já preenchida** com o que o cliente escreveu neste atendimento;
    - as **fotos e os documentos da conversa** para marcar (até 10). Eles viram anexos da OS, com a legenda
      "Do WhatsApp", pelo mesmo armazenamento dos anexos (`lib/arquivos`).
- **Vincular a uma OS** do cliente que já existe, podendo anexar arquivos da conversa nela.
- **Anexar arquivos** numa OS já vinculada, e **Desvincular** (a OS e os anexos ficam).
- **Criar orçamento**: abre o construtor de orçamento com o cliente da conversa. Ao salvar, o orçamento fica ligado.
- Cada ligação vira uma linha na conversa ("Ana abriu a solicitação CH-0007 com 2 arquivos da conversa") e no
  histórico da OS.
- **A conversa aparece na OS** (no cabeçalho, "Conversa com …", para quem vê a conversa) e **no cliente** (aba
  Atendimento, "Conversas do WhatsApp"). A lista de OS e o cabeçalho mostram a origem WhatsApp.
- Rota nova: `GET` e `POST /api/atendimento/conversas/[id]/os` (`?opcoes=1` para os formulários).

## O que o PR 5 entrega

- **Alarmes** (Configurações › WhatsApp › Alarmes), contados **só no horário comercial da empresa** (Configurações ›
  Horário comercial):
  - **Sem resposta**: o cliente escreveu por último e ninguém respondeu em X minutos (padrão 30);
  - **Sem OS**: a conversa aberta há X minutos sem OS nem orçamento ligado (padrão 120).
  - Mensagem fora do expediente começa a contar na abertura do dia seguinte: na jornada padrão, a de sexta às 20h vira
    alarme na segunda às 8h30.
  - A conversa em alarme aparece nas **Pendências** (área Operação: "WhatsApp sem resposta" e "WhatsApp sem OS"), no
    **sino** e no filtro **"Em alarme"** da tela de Atendimento, com a pílula "Sem resposta desde 14:05".
  - **Aviso no celular** (push "Conversa do WhatsApp em alarme") para o dono da conversa; sem dono, para quem atende.
- **Resposta automática fora do expediente** (Configurações › WhatsApp › Fora do expediente): opcional, nasce desligada,
  com o texto da empresa (vazio = "Recebemos sua mensagem. Nosso atendimento retorna a partir das 8h.", com a hora em
  que o expediente da empresa abre). Sai **uma vez por conversa por período** fora do expediente e fica na conversa
  como "Resposta automática".
- **Modelos de mensagem** (Configurações › WhatsApp › Modelos): cadastro (nome, idioma, categoria e corpo com {{1}},
  {{2}}… como foram aprovados na Meta), ativar/desativar e excluir. Na conversa, o botão **Enviar modelo** pede as
  variáveis, mostra o texto pronto e envia — é o único jeito de escrever com a janela de 24 h fechada. Nenhum modelo
  vem pronto: os modelos reais entram na Fase 2.
- **Embedded Signup preparado**: o botão **Conectar WhatsApp** (self-service) aparece em Configurações › WhatsApp
  quando o Frivo for Provedor de Tecnologia na Meta e o ambiente tiver `META_APP_ID`, `META_ES_CONFIG_ID` e
  `META_APP_SECRET`. Sem eles, nada muda: a configuração manual continua sendo o caminho.
- Rotas novas:
  - `GET/PUT /api/configuracoes/whatsapp/preferencias`;
  - `GET/POST /api/configuracoes/whatsapp/modelos` e `PUT/DELETE /api/configuracoes/whatsapp/modelos/[id]`;
  - `POST /api/configuracoes/whatsapp/conectar` (o fim do Embedded Signup);
  - `GET /api/atendimento/modelos`; `POST /api/atendimento/conversas/[id]/mensagens` aceita `{ modeloId, variaveis }`.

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

### PR 3

21. **Sem SQL.** As colunas `cliente_id` e `contato_cliente_id` da conversa já vieram no PR 1. Nenhum dado existente
    muda: o vínculo é só na conversa, e o contato só é criado quando alguém pede "Guardar o número".
22. **Vínculo automático só com um cliente achado, e só quando a conversa nasce.** Com vários, ninguém é escolhido
    sozinho: o painel mostra os cadastros. Quem desvincula não vê o Frivo vincular de novo na próxima mensagem.
23. **A chave é DDD + 8 últimos dígitos.** Absorve o 9 da frente e o 55, que são o jeito mais comum de o mesmo número
    estar escrito diferente. Número sem DDD no cadastro não identifica ninguém, porque existe em todo DDD.
24. **Número de fora do Brasil não identifica pelo cadastro**: um número dos EUA não pode passar por um de Bauru
    (DDD 14). Vincula-se à mão.
25. **Permissões do cliente vêm do módulo Clientes**, além do Atender:
    - vincular, trocar e desvincular: Atender e Clientes › Visualizar (é preciso ver os clientes para escolher);
    - cadastro rápido: também Clientes › Criar; guardar o número como contato: também Clientes › Editar;
    - razão social, documento e cidade: Clientes › Visualizar; as OS: Ordens › Visualizar;
    - o nome do cliente vinculado aparece para quem vê a conversa.
26. **O cadastro rápido é o mesmo da OS** (CNPJ com consulta à Receita, nome, fantasia, telefone, e-mail), já com o
    telefone do WhatsApp. Um jeito só de cadastrar cliente rápido no Frivo.
27. **Guardar o número** cria um contato do cliente com o nome do perfil do WhatsApp (ou "Contato do WhatsApp") e o
    número; não mexe no celular nem no telefone do cadastro. Se o número já está no cliente, nada é criado.

### PR 4

28. **Abrir OS cria a Solicitação, não a OS agendada.** É o mesmo caminho do portal e do QR Code: um jeito só de
    receber chamado de cliente. Quem atende o WhatsApp nem sempre agenda; o Aceitar, na caixa, decide data e técnico.
29. **Tabela de vínculo em vez de coluna na OS.** Uma conversa pode gerar ou tocar várias OS e orçamentos, e a mesma OS
    pode vir de mais de uma conversa. A tabela nova (`whatsapp_vinculos`) evita mexer nas tabelas grandes
    (`ordens_servico`, `orcamentos`) e guarda quem ligou e como (ABRIU, VINCULOU, CRIOU). O plano citava só o valor de
    enum; o SQL também cria essa tabela, vazia.
30. **Só foto e documento viram anexo**, nos tipos e no limite de 5 MB que a OS já aceita. Áudio e vídeo continuam só
    na conversa. O arquivo é copiado para a OS: apagar a conversa não apaga o anexo.
31. **Permissões vêm dos módulos Ordens e Orçamentos**, além do Atender:
    - abrir OS: Ordens › Criar;
    - vincular e desvincular: Ordens › Visualizar; anexar arquivos: também Ordens › Editar;
    - criar orçamento: Orçamentos › Criar, com o módulo Orçamentos ligado;
    - "Ver só os próprios" vale aqui também: a OS de outra pessoa não aparece nem vincula.
32. **O orçamento só fica ligado com o mesmo cliente da conversa.** Se a pessoa trocar o cliente no construtor, o
    orçamento é salvo normalmente, sem ligação. Ligar nunca impede salvar.
33. **A descrição sugerida é só o que o cliente escreveu** desde que o atendimento atual começou (não as respostas nem
    as conversas antigas), até 1.500 caracteres, ficando o mais recente.
34. **App do técnico e Portal não foram tocados** (estão em andamento em paralelo). Ajustes que ficam para essas áreas:
    - `lib/tecnico/topo-os.ts`: o campo Origem mostra o código `WHATSAPP` em vez de "Chamado do cliente";
    - `lib/tecnico/dia.ts`: o selo de chamado do cliente só olha `PORTAL_CLIENTE`;
    - `app/(portal)/`: o portal marca como chamado só a OS de origem `PORTAL_CLIENTE`.

    Depois de aceita, a OS do WhatsApp é uma OS agendada como outra qualquer para o técnico.

### PR 5

35. **Alarmes e resposta automática sem SQL.** Ficam na coluna `config` (JSON) de `whatsapp_contas`, que veio no
    PR 1 já pensada para isso. Conta sem nada gravado usa os padrões. O único SQL do PR é a tabela nova dos modelos.
36. **Padrões: 30 minutos sem resposta e 120 minutos sem OS**, de 5 a 3.000 minutos. Deixar o campo vazio desliga
    aquele alarme. Uma gravação torta nunca desliga um alarme sem querer: volta ao padrão.
37. **O horário comercial é o da empresa** (o mesmo dos prazos de atendimento); sem configuração, segunda a sexta das
    8h às 18h. O feriado (docs/feriados.md) não conta, como nos prazos.
38. **"Sem resposta" conta da última mensagem do cliente**, e só uma pessoa da empresa tira o alarme. A resposta
    automática não conta como resposta.
39. **"Sem OS" se resolve com OS ou orçamento ligado neste atendimento** (abrir, vincular ou criar orçamento, do PR 4),
    ou com o encerramento da conversa (engano, dúvida resolvida). Uma OS ligada num atendimento antigo da mesma
    conversa não resolve o de agora.
40. **Quem vê os alarmes vê as conversas**: quem atende, as sem dono e as suas; quem vê todas, todas. Nas Pendências e
    no sino, os alarmes ficam na área Operação, antes de "OS atrasadas". O lido do sino volta a contar quando entra
    uma conversa nova em alarme. "Em alarme" é um filtro da tela, e o chip só aparece quando há alguma.
41. **Aviso no celular: o responsável é o dono da conversa.** Sem dono, a fila é de todos que atendem, e todos recebem.
    Sai uma vez por alarme (a chave leva a mensagem que começou a contar). Como no aviso de atividade esquecida, quem
    dispara a conferência é o sino de qualquer pessoa da empresa com o Frivo aberto, no máximo a cada 5 minutos; não há
    agendador. O tipo só aparece nas preferências de notificação de quem tem o módulo ligado.
42. **A resposta automática nasce desligada.** O texto do dono é o sugerido, com a hora em que o expediente da empresa
    abre (8h na jornada padrão; 7h30 numa empresa que abre às 7h30).
43. **Uma vez por conversa por período fora do expediente.** De sexta às 18h até segunda às 8h é um período só.
    Também não sai se alguém da equipe já respondeu a conversa naquele período: quem está de plantão já está
    conversando. Sai pelo envio único, sem autor, depois de o webhook responder à Meta.
44. **Modelos: só cadastro e envio.** A empresa cria e aprova o modelo na Meta e copia aqui como foi aprovado. O Frivo
    não cria, não aprova e não sincroniza modelos com a Meta nesta fase, e só o corpo tem variáveis (sem cabeçalho nem
    botões). Um modelo por número, nome e idioma. Cadastrar é de quem gerencia; enviar é de quem pode responder a
    conversa. Excluir um modelo não mexe nas mensagens que já saíram (elas guardam o nome e o texto).
45. **O modelo também sai com a janela aberta** (o botão fica ao lado do anexo), para avisos padronizados.
46. **Embedded Signup só preparado.** Depende de o Frivo ser Provedor de Tecnologia na Meta, por isso o botão fica
    escondido até o ambiente ter as três variáveis. Foi testado com a Meta simulada, não com a Meta real. Detalhes:
    - o número conectado pelo botão **substitui** o da empresa (um número por empresa nesta fase);
    - os avisos chegam pelo webhook do app do Frivo (a URL sem `?c=`), então o quadro "Webhook" some para essa conta;
    - o PIN de 6 números é opcional e registra o número na Cloud API;
    - se ligar os avisos ou registrar falhar, a conta fica salva e a tela mostra o aviso ("Testar conexão" refaz).
47. **App do técnico e Portal não foram tocados.**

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
- PR 3:
  - `lib/whatsapp/cliente.ts` (regras puras), `identificar-server.ts` e `cliente-server.ts`;
  - `app/api/atendimento/conversas/[id]/cliente/route.ts`;
  - `components/atendimento/painel-cliente.tsx`.
- PR 4:
  - `lib/whatsapp/os.ts` (regras puras) e `os-server.ts`; `lib/solicitacoes.ts` (as origens de Solicitação);
  - `app/api/atendimento/conversas/[id]/os/route.ts`;
  - `components/atendimento/painel-os.tsx` e `components/clientes/conversas-whatsapp.tsx`;
  - `prisma/sql/2027-04-07_whatsapp_os.sql`.
- PR 5:
  - `lib/whatsapp/comando/` (os pedidos da equipe pelo WhatsApp, desligados por padrão): `docs/frivo-ia/comando-pelo-whatsapp.md`;
  - `lib/whatsapp/preferencias.ts`, `alarmes.ts`, `modelos.ts` e `embedded-signup.ts` (regras puras);
  - `lib/whatsapp/alarmes-server.ts`, `resposta-automatica-server.ts`, `modelos-server.ts` e `embedded-signup-server.ts`;
  - o sino e as Pendências: `lib/alertas/` (`sino`, `sino-server`, `pendencias`, `lidos`); o push: `lib/push/tipos.ts` e `eventos.ts`;
  - `app/api/configuracoes/whatsapp/` (`preferencias`, `modelos`, `conectar`) e `app/api/atendimento/modelos/route.ts`;
  - `components/config/whatsapp-preferencias.tsx`, `whatsapp-modelos.tsx` e `whatsapp-conectar.tsx`;
  - `components/atendimento/enviar-modelo.tsx`;
  - `prisma/sql/2027-04-08_whatsapp_modelos.sql`.
- O passo a passo para conectar um número está em `docs/whatsapp-conectar-numero.md`.
