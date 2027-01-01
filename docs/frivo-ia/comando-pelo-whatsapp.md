# Comando pelo WhatsApp

A pessoa da equipe manda o pedido para o número de WhatsApp da empresa, recebe o resumo do cartão e confirma na conversa. É o mesmo cartão do chat da Frivo IA, com as mesmas funções e permissões. Nasce **desligado** em toda empresa.

## O caminho de uma mensagem

1. A Meta entrega a mensagem no webhook de sempre, com a assinatura conferida.
2. Com a chave da empresa ligada, o Frivo olha de quem é o celular. Só o celular conectado por um usuário ativo daquela empresa vira pedido. Qualquer outro segue para o Atendimento, sem resposta e sem saber que o comando existe.
3. O pedido vai para a tabela própria (`whatsapp_comandos`), fora da caixa, dos alarmes e da resposta automática do Atendimento. O id da mensagem na Meta é único por conta: o reenvio não cria outro.
4. Depois do 200 à Meta, o servidor abre um pedido em nome da pessoa (`lib/acesso/identidade-servidor`), com o acesso lido do cadastro naquele momento, e chama a mesma preparação do chat.
5. Volta o resumo com os botões Confirmar e Cancelar, ou com o botão que abre o cartão no Frivo (veja "Onde cada ação confirma"). Se falta informação, volta o que falta, sem botão. Se há dois parecidos, volta a pergunta.
6. O Confirmar confere de novo a pessoa, o celular, a empresa e a situação do cartão, e passa pela rota do chat (`/api/ia/acoes`), que grava uma vez só.

Mensagem que começa com a palavra **Atendimento** vai para a caixa, para uma pessoa responder.

## Conectar o celular

O telefone do cadastro do usuário não serve de prova: qualquer um o digita. A pessoa entra no Frivo, abre Meu perfil › Preferências › Pedidos pelo WhatsApp, recebe um código de uso único (8 caracteres, 10 minutos, só o hash no banco) e o manda do próprio WhatsApp. O número que a Meta informa fica ligado ao usuário. Mandar o código é também o consentimento para receber as respostas.

Um celular vale para um usuário em cada empresa. A pessoa desconecta em Meu perfil; quem gerencia o atendimento desconecta em Configurações › WhatsApp. Usuário inativado vira número desconhecido na hora.

## Onde cada ação confirma

| Ação | Na conversa | Por link, dentro do Frivo | Entrega |
|---|---|---|---|
| Abrir OS | Sim. O aviso ao cliente não sai por aqui | | PR 1 |
| Fechar OS | Material usado e conclusão | Qualquer passo de fatura, boleto, nota ou relatório; e a própria conclusão, quando a empresa manda o relatório sozinho ao cliente | PR 2 |
| Orçamento | Rascunho, com todos os preços | Preço faltando ou local a escolher | PR 2 |
| Serviço já feito, com fotos | Sim | Quando a empresa manda o relatório sozinho ao cliente | PR 3 |

Dinheiro, boleto, nota e mensagem ao cliente só existem como passos do fechamento da OS, e sempre por link. Pedido solto de despesa, cobrança, boleto ou nota não é aceito pelo WhatsApp. O orçamento nunca é enviado por aqui: nasce em rascunho.

A regra vale em três lugares: ao montar o cartão, ao receber o Confirmar (botão ou palavra) e dentro da rota que grava. Um botão forjado também não passa. Ela mora em `lib/whatsapp/comando/cartao.ts`: o que não está escrito ali não confirma na conversa.

O cartão vale 30 minutos. Um cartão novo troca o anterior. "Confirmar" digitado só vale para o cartão que acabou de chegar. Dois pedidos na mesma mensagem: um vira cartão, e a resposta avisa que os outros não entraram.

## O link

O endereço é `/frivo-ia/pedido/<id>`. Ter o link não dá direito a nada:

- **Exige login.** Sem sessão, a pessoa entra e volta para o cartão.
- **Só abre para quem pediu, na empresa do pedido.** Para um colega, mesmo administrador, ou para outra empresa, a página não existe.
- **Vale uma vez.** Depois de confirmado, mostra o que foi gravado. Dois toques ao mesmo tempo, ou a página junto com a conversa, gravam uma vez.
- **Vence em 30 minutos**, com o cartão.
- **Cai antes disso** se o cartão foi cancelado ou trocado, se o celular foi desconectado, se a empresa desligou os pedidos ou se a pessoa perdeu a permissão.
- **O selo do cartão fica no servidor.** Não vai na mensagem nem no navegador.

A página é o mesmo cartão do chat: dá para corrigir os campos, tirar um passo e informar o preço que falta. Se o servidor recusar um campo, nada grava e a pessoa corrige no mesmo cartão.

## Serviço já feito, com fotos

A leitura, o cartão e a gravação são os da tela Serviço já feito (`lib/os/ja-feita`). O que é próprio da conversa fica em `lib/whatsapp/comando/ja-feito`.

- **O pedido.** "Fiz ontem a preventiva na padaria, das 14h às 15h30". A mensagem que fala em abrir, fechar, orçar ou em dinheiro segue o caminho de antes.
- **As fotos.** Podem vir antes do relato, com ele na legenda ou depois do cartão. A primeira sozinha pede o relato; as outras entram sem resposta, porque cada resposta é cobrada. Valem as dos últimos 30 minutos, até 20, só as de quem mandou.
- **O que falta é perguntado.** A resposta completa ou corrige o cartão. Com dois parecidos, a pergunta traz as opções numeradas.
- **Quem fez.** O nome dito. "Fiz" vale como a pessoa que escreve, se ela for um colaborador.
- **O Confirmar.** Só então as fotos são baixadas da Meta, reduzidas ao tamanho da foto do app e gravadas. Com um equipamento, ficam nele; com vários, na OS. A data original da foto não entra: o WhatsApp a retira.
- **Uma OS só.** Dois toques, a repetição da Meta ou a queda no meio não criam outra. Se cair depois de abrir a OS, o Confirmar de novo termina a mesma, e nenhum texto diz que nada foi gravado.
- **O que não entrou é dito:** foto que a Meta não entregou, item obrigatório do checklist que segurou a conclusão.
- **Medição dita** ("corrente 6,2 amperes") não é lançada, porque fica no checklist. O resumo mostra a medição antes do Confirmar e diz onde lançar. Só conta número com a grandeza ou a unidade; faixa, valor ideal, ajuste do controle e peso do gás não contam.
- **Cancelar** devolve as fotos para o cartão seguinte.

Ficha do checklist, medição e foto de antes e depois seguem na tela: pela conversa a OS que exige esses itens é registrada e não conclui.

## Áudio (desligado, à espera de decisão do Edione)

O Frivo não tem serviço de transcrição. A resposta ao áudio pede o texto. A API do Claude, que a Frivo IA já usa, não recebe áudio, então é preciso escolher um fornecedor.

Preços de lista em dólar, levantados em 01/01/2027. "Lido" é da página oficial. "Trecho" é do resultado da busca sobre a página do fornecedor, que não abriu daqui: conferir antes de contratar.

| Opção | US$ por minuto | Conferência | Onde processa e o que faz com o áudio | Fonte |
|---|---|---|---|---|
| Groq, Whisper v3 turbo | 0,0007 (de US$ 0,04 por hora) | Trecho, um deles antigo | Estados Unidos. Cobra no mínimo 10 segundos. Guarda registros por até 30 dias, salvo opção contrária | [Preço](https://console.groq.com/docs/speech-to-text), [dados](https://console.groq.com/docs/your-data) |
| Deepgram Nova-3 | 0,0043 a 0,0052 | Trecho | Sem Brasil. Usa o áudio para treino, salvo opção contrária em cada pedido | [Preço](https://deepgram.com/pricing), [dados](https://developers.deepgram.com/trust-security/your-data) |
| OpenAI gpt-transcribe | 0,0045 | Trecho | Sem Brasil. Não treina com os dados por padrão | [Preço](https://developers.openai.com/api/docs/pricing) |
| Azure, transcrição rápida | 0,006 (de US$ 0,36 por hora); outro trecho diz 0,011 | Trecho, divergente | **Brasil disponível.** Não guarda o áudio | [Preço](https://azure.microsoft.com/en-us/pricing/details/speech/), [regiões](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/regions) |
| Amazon Transcribe | 0,0070 | Trecho; preço de São Paulo não encontrado | **Brasil disponível.** Usa o áudio para melhorar o serviço, salvo opção contrária na conta | [Preço](https://aws.amazon.com/transcribe/pricing/), [opção contrária](https://docs.aws.amazon.com/transcribe/latest/dg/opt-out.html) |
| Google Speech-to-Text, Chirp 3 | 0,016 | Lido | Estados Unidos ou Europa | [Preço](https://cloud.google.com/speech-to-text/pricing) |

Para comparar: 1.000 áudios de 30 segundos por mês são 500 minutos, de US$ 0,35 (Groq) a US$ 8 (Google). A diferença é pequena; pesam mais onde o áudio é processado e o que o fornecedor faz com ele.

**Recomendação:** Azure ou Amazon, pelo processamento no Brasil, depois de conferir o preço da região. Não foi encontrada medição independente de acerto em português do Brasil: antes de escolher, testar com áudios de obra da própria equipe, sem dado de cliente.

## Os termos da Meta (lidos em 01/01/2027)

**Conclusão:** pela leitura feita, o uso é compatível com os termos da Plataforma (a Cloud API, que o Frivo usa). Não é uma autorização da Meta: ela decide caso a caso. Antes de ligar em produção, confirmar com a Meta.

| O que dizem | Fonte | Efeito aqui |
|---|---|---|
| Os termos da **Plataforma** pedem uso só comercial e não proíbem uso interno. Descrevem a conversa com "consumer users on WhatsApp" | [Termos da Plataforma, em vigor desde 23/09/2026](https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-Platform) | Compatível; o uso pela equipe não é citado |
| Os termos do **aplicativo** WhatsApp Business dizem que ele não é para uso dentro da empresa ("not intended for intra-company usage") | Termos do WhatsApp Business App, mesma data, em whatsapp.com/legal | Não ligar em número que também é usado no aplicativo (coexistência) |
| Fornecedor de IA só pode oferecer assistente **de uso geral** onde a lei obriga a Meta a permitir | [AI providers, atualizado em 15/12/2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers.md) | O comando só prepara ações de trabalho. Sem pedido reconhecido, a mensagem não chega à IA |
| Mensagem de serviço pode ser respondida por pessoa ou por IA de terceiro, só na janela de 24 horas, e é **cobrada desde 01/10/2026** | [Mensagens sem modelo](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages.md) | Cada resposta do Frivo tem custo na conta da empresa na Meta |
| Aviso sem 200 é reenviado por até 7 dias e pode chegar repetido | [Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md) | Gravação única pelo id da mensagem; pedido com mais de 1 hora de atraso não vira cartão |

**O que não foi possível abrir:** o texto completo da cláusula de fornecedores de IA (página da Meta montada por scripts bloqueados aqui) e a Política de Mensagens (`whatsappbusiness.com`, bloqueado). Pelas notícias e pelo texto em vigor desde 15/01/2026, conferidos pela coordenação, a proibição é do assistente de uso geral como função principal; IA acessória a um serviço segue aceita, que é o caso aqui. A busca mostra ainda que as regras proíbem treinar IA com os dados e pedem consentimento e um caminho claro para falar com uma pessoa. O código da conexão e a palavra Atendimento cobrem os dois últimos.

**Antes de ligar: ler o texto oficial das duas páginas e confirmar com a Meta.**

## Para ligar

1. Aplicar `prisma/sql/2027-07-27_whatsapp_comandos.sql` (já aplicado em produção) e `prisma/sql/2027-07-28_whatsapp_comandos_dados.sql` (PR 3).
2. Conectar o número da empresa (`docs/whatsapp-conectar-numero.md`), fora do aplicativo do celular.
3. Ler o texto oficial dos termos e confirmar o uso com a Meta.
4. Configurações › WhatsApp › Pedidos da equipe.
5. Cada pessoa conecta o próprio celular em Meu perfil.
