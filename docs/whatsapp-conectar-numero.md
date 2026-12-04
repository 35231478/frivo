# Conectar um número de WhatsApp ao Frivo (número de teste da Meta)

Passo a passo para ligar o **Atendimento pelo WhatsApp** de uma empresa à **WhatsApp Cloud API** da Meta, direto e sem
BSP. O exemplo usa o **número de teste** que a Meta dá de graça a todo app novo. Com um número real, o caminho é o
mesmo (veja "Número real" no fim).

> Nesta fase a configuração é **manual**: cada empresa cola os dados do próprio número em Configurações. O botão
> "Conectar WhatsApp" (Embedded Signup) chega quando o Frivo for **Provedor de Tecnologia** na Meta.
> Nenhum segredo vai para o código nem para o log: o token e o segredo do app ficam **cifrados** no banco.

## O que você vai precisar

- Uma conta no Facebook com acesso a um **portfólio empresarial** (Gerenciador de Negócios) da empresa.
- Um celular com WhatsApp para receber o teste. Pode ser o seu.
- No Frivo, um usuário com **Configurações › Gerenciar** (para ligar o módulo) e **Atendimento pelo WhatsApp › Gerenciar**
  (para configurar). O administrador tem as duas.

## 1. Criar o app na Meta

1. Entre em **developers.facebook.com** › **Meus apps** › **Criar app**.
2. Em "Caso de uso", escolha **Conectar-se com clientes pelo WhatsApp** e associe o app ao portfólio empresarial da
   empresa.
3. No painel do app, abra **WhatsApp › Configuração da API**. Ali já existe um **número de teste** e aparecem:
   - **Identificação do número de telefone** (*Phone number ID*);
   - **Identificação da conta do WhatsApp Business** (*WhatsApp Business Account ID*, a WABA).
   Anote os dois.
4. Ainda nessa tela, em **Para**, cadastre o seu celular como destinatário e confirme o código que chega por WhatsApp.
   O número de teste só conversa com até 5 números cadastrados aqui.

## 2. Gerar o token permanente

O token que aparece na Configuração da API vale só 24 horas. Para o Frivo, use um token **permanente** de usuário do
sistema:

1. Entre em **business.facebook.com** › **Configurações** › **Usuários** › **Usuários do sistema** › **Adicionar**.
   Crie um usuário do sistema com a função **Administrador**.
2. Em **Atribuir ativos**, dê **controle total** do **app** criado no passo 1 e da **conta do WhatsApp** (a WABA).
3. Clique em **Gerar token**, escolha o app, a validade **Nunca** e as permissões:
   - `whatsapp_business_messaging`;
   - `whatsapp_business_management`.
4. Copie o token. **Ele só aparece uma vez.**

## 3. Copiar o segredo do app

No painel do app: **Configurações do app › Básico › Chave secreta do aplicativo** (*App Secret*) › **Mostrar**. É com ele
que o Frivo confere a assinatura `X-Hub-Signature-256` de cada aviso: aviso sem assinatura certa é recusado.

## 4. Ligar e configurar no Frivo

1. **Configurações › Conta › Empresa › Módulos**: ligue **Atendimento pelo WhatsApp**. Ele nasce desligado para todas as
   empresas.
2. **Configurações › Conta › Acesso e pessoas › Perfis de acesso**: dê ao perfil de quem vai atender as permissões de
   **Atendimento pelo WhatsApp**:
   - **Atender**: vê as conversas sem dono e as suas, assume e responde;
   - **Ver todas as conversas**: vê as de todo mundo;
   - **Gerenciar**: configura o número e os modelos.
   Nenhum perfil existente ganha nada sozinho.
3. **Configurações › Conta › Integrações › WhatsApp**: preencha Phone number ID, WABA ID, token e segredo do app, e
   clique em **Salvar**.
4. Logo depois de salvar, aparecem a **URL de retorno de chamada** e o **verify token**. **Copie o verify token na
   hora**: ele não aparece de novo. Se perder, use **Gerar novo**. O antigo deixa de valer.

## 5. Ligar o webhook na Meta

1. No painel do app: **WhatsApp › Configuração › Webhook › Editar**.
2. Cole a **URL de retorno de chamada** e o **verify token** do Frivo e clique em **Verificar e salvar**. A Meta chama a
   URL e o Frivo responde só se o token conferir.
3. Em **Campos do webhook**, clique em **Gerenciar** e **assine `messages`**.

## 6. Testar

1. No Frivo, clique em **Testar conexão**. Os três passos devem ficar verdes:
   1. token e número;
   2. número pertence à WABA;
   3. avisos ligados. Esse passo inscreve o app na WABA (`subscribed_apps`).
2. Em **Enviar mensagem de teste**, informe o seu celular, o mesmo cadastrado em "Para". Chega o modelo `hello_world`
   da Meta.
3. **Responda pelo celular.** Isso abre a janela de 24 h. Em segundos, a tela de Configurações mostra "Último aviso da
   Meta em …" e a conversa entra na caixa. A tela de Atendimento chega no PR 2.

## Quando algo não funciona

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| A Meta diz que não conseguiu verificar a URL | verify token errado, ou o módulo/número não foi salvo | Gere um verify token novo no Frivo e cole de novo. |
| Testar conexão: "token de acesso … inválido ou expirou" | token de 24 h ou sem as permissões | Gere o token do usuário do sistema (passo 2). |
| Testar conexão: "não está na WABA informada" | WABA ID trocado | Copie de novo da Configuração da API. |
| A mensagem de teste falha: "lista de destinatários permitidos" | celular não cadastrado em "Para" | Cadastre e confirme o código (passo 1.4). |
| Responde pelo celular e nada chega | campo `messages` não assinado, ou o módulo foi desligado | Assine `messages` (passo 5.3) e confira os Módulos. |
| "Último aviso da Meta" muda, mas a mensagem não aparece | o aviso chegou com a assinatura de outro app | Confira o segredo do app (passo 3). |

## Número real

- Em **WhatsApp › Configuração da API › Adicionar número**, cadastre o número da empresa e confirme por SMS ou ligação.
  O número **não pode estar em uso** no app comum do WhatsApp. A coexistência com o WhatsApp Business App não foi
  testada nesta fase.
- A Meta pede a **verificação da empresa** e aprova o **nome de exibição**. O envio de modelos exige uma forma de
  pagamento na WABA.
- Coloque o app no modo **Ao vivo** (*Live*).
- No Frivo, troque Phone number ID e WABA ID e salve. O token pode ser o mesmo, se o usuário do sistema tiver a WABA.
  Teste de novo.

## Botão "Conectar WhatsApp" (Embedded Signup)

Quando o Frivo for **Provedor de Tecnologia** na Meta, cada empresa conecta o próprio número sozinha, sem copiar token:

1. Em Configurações › WhatsApp, clique em **Conectar WhatsApp**.
2. Entre com a conta da empresa no Facebook, escolha (ou crie) a conta do WhatsApp Business e o número.
3. Pronto: o Frivo guarda o token **cifrado**, liga os avisos e lê o número. Se informar o **PIN** de 6 números antes,
   o número também é registrado na Cloud API.

O botão só aparece com estas variáveis no ambiente do Frivo (veja `.env.example`):

- `META_APP_ID`: o id do app do Frivo na Meta;
- `META_ES_CONFIG_ID`: o id da configuração do Embedded Signup (Login do Facebook para Empresas › Configurações);
- `META_APP_SECRET`: o segredo do app (fica só no servidor; confere os avisos e troca o código pelo token);
- `WHATSAPP_VERIFY_TOKEN`: o verify token do webhook do app do Frivo.

No app do Frivo na Meta, o webhook é a URL **sem** `?c=` (`https://<domínio>/api/webhooks/whatsapp`), com o campo
**messages** assinado. Sem essas variáveis, nada muda: cada empresa configura o número à mão, como nos passos acima.

## Para quem mantém o Frivo

- O webhook é `/api/webhooks/whatsapp`. A URL de cada empresa leva `?c=<chave>`. A URL **sem** `c` é a do app do Frivo
  (Embedded Signup) e usa `META_APP_SECRET` e `WHATSAPP_VERIFY_TOKEN` do ambiente (veja `.env.example`).
- A versão da Graph API é `WHATSAPP_GRAPH_VERSION`, com padrão `v24.0`.
- Os testes simulam a Meta inteira: `tests/unit/whatsapp-pg.test.ts` e `tests/unit/whatsapp-regras.test.ts`; o
  Embedded Signup, os alarmes, a resposta automática e os modelos, em `tests/unit/whatsapp-pr5-pg.test.ts` e
  `tests/unit/whatsapp-pr5-regras.test.ts`.
