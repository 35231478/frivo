# Comando pelo WhatsApp

A pessoa da equipe manda o pedido para o número de WhatsApp da empresa, recebe o resumo do cartão e confirma na conversa. É o mesmo cartão do chat da Frivo IA, com as mesmas funções e permissões. Nasce **desligado** em toda empresa.

## O caminho de uma mensagem

1. A Meta entrega a mensagem no webhook de sempre, com a assinatura conferida.
2. Com a chave da empresa ligada, o Frivo olha de quem é o celular. Só o celular conectado por um usuário ativo daquela empresa vira pedido. Qualquer outro segue para o Atendimento, sem resposta e sem saber que o comando existe.
3. O pedido vai para a tabela própria (`whatsapp_comandos`), fora da caixa, dos alarmes e da resposta automática do Atendimento. O id da mensagem na Meta é único por conta: o reenvio não cria outro.
4. Depois do 200 à Meta, o servidor abre um pedido em nome da pessoa (`lib/acesso/identidade-servidor`), com o acesso lido do cadastro naquele momento, e chama a mesma preparação do chat.
5. Volta o resumo com os botões Confirmar e Cancelar. Se falta informação, volta o que falta, sem botão. Se há dois parecidos, volta a pergunta.
6. O Confirmar confere de novo a pessoa, o celular, a empresa e a situação do cartão, e passa pela rota do chat (`/api/ia/acoes`), que grava uma vez só.

Mensagem que começa com a palavra **Atendimento** vai para a caixa, para uma pessoa responder.

## Conectar o celular

O telefone do cadastro do usuário não serve de prova: qualquer um o digita. A pessoa entra no Frivo, abre Meu perfil › Preferências › Pedidos pelo WhatsApp, recebe um código de uso único (8 caracteres, 10 minutos, só o hash no banco) e o manda do próprio WhatsApp. O número que a Meta informa fica ligado ao usuário. Mandar o código é também o consentimento para receber as respostas.

Um celular vale para um usuário em cada empresa. A pessoa desconecta em Meu perfil; quem gerencia o atendimento desconecta em Configurações › WhatsApp. Usuário inativado vira número desconhecido na hora.

## Onde cada ação confirma

| Ação | Na conversa | Por link, dentro do Frivo | Entrega |
|---|---|---|---|
| Abrir OS | Sim, sem aviso ao cliente | Aviso ao cliente | PR 1 (este) |
| Fechar OS | Só quando não há fatura, boleto, nota nem envio ao cliente | O resto | PR 2 |
| Orçamento | Rascunho, com todos os preços ditos | Preço faltando e envio ao cliente | PR 2 |
| Serviço já feito, com fotos | Sim | Aviso ao cliente | PR 3 |
| Dinheiro, boleto, nota, mensagem ao cliente | Nunca | Sempre | PR 2 |

O cartão vale 30 minutos. Um cartão novo troca o anterior. "Confirmar" digitado só vale para o cartão que acabou de chegar.

## Áudio

O Frivo não tem serviço de transcrição hoje. Por enquanto a resposta ao áudio pede o texto. O PR 3 traz o encaixe, desligado. Falta a escolha do fornecedor, da chave e do custo, que é do Edione.

## Os termos da Meta (lidos em 01/01/2027)

**Conclusão:** pela leitura feita, o uso é compatível com os termos da Plataforma (a Cloud API, que o Frivo usa). Não é uma autorização da Meta: ela decide caso a caso. Antes de ligar em produção, confirmar com a Meta.

| O que dizem | Fonte | Efeito aqui |
|---|---|---|
| Os termos da **Plataforma** pedem uso só comercial e não proíbem uso interno. Descrevem a conversa com "consumer users on WhatsApp" | [Termos da Plataforma, em vigor desde 23/09/2026](https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-Platform) | Compatível; o uso pela equipe não é citado |
| Os termos do **aplicativo** WhatsApp Business dizem que ele não é para uso dentro da empresa ("not intended for intra-company usage") | Termos do WhatsApp Business App, mesma data, em whatsapp.com/legal | Não ligar em número que também é usado no aplicativo (coexistência) |
| Fornecedor de IA só pode oferecer assistente **de uso geral** onde a lei obriga a Meta a permitir | [AI providers, atualizado em 15/12/2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers.md) | O comando só prepara ações de trabalho. Sem pedido reconhecido, a mensagem não chega à IA |
| Mensagem de serviço pode ser respondida por pessoa ou por IA de terceiro, só na janela de 24 horas, e é **cobrada desde 01/10/2026** | [Mensagens sem modelo](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages.md) | Cada resposta do Frivo tem custo na conta da empresa na Meta |
| Aviso sem 200 é reenviado por até 7 dias e pode chegar repetido | [Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview.md) | Gravação única pelo id da mensagem; pedido com mais de 1 hora de atraso não vira cartão |

**O que não foi possível abrir:** o texto completo da cláusula de fornecedores de IA (página da Meta montada por scripts bloqueados aqui) e a Política de Mensagens (`whatsappbusiness.com`, bloqueado). Pelo que a busca mostra, elas proíbem IA como função principal, proíbem treinar IA com os dados e pedem consentimento e um caminho claro para falar com uma pessoa. O código da conexão e a palavra Atendimento cobrem os dois últimos. Ler as duas antes de ligar.

## Para ligar

1. Aplicar `prisma/sql/2027-07-27_whatsapp_comandos.sql`.
2. Conectar o número da empresa (`docs/whatsapp-conectar-numero.md`), fora do aplicativo do celular.
3. Confirmar o uso com a Meta.
4. Configurações › WhatsApp › Pedidos da equipe.
5. Cada pessoa conecta o próprio celular em Meu perfil.
