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
| Serviço já feito, com fotos | Sim | Aviso ao cliente | PR 3 |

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

**O que não foi possível abrir:** o texto completo da cláusula de fornecedores de IA (página da Meta montada por scripts bloqueados aqui) e a Política de Mensagens (`whatsappbusiness.com`, bloqueado). Pelas notícias e pelo texto em vigor desde 15/01/2026, conferidos pela coordenação, a proibição é do assistente de uso geral como função principal; IA acessória a um serviço segue aceita, que é o caso aqui. A busca mostra ainda que as regras proíbem treinar IA com os dados e pedem consentimento e um caminho claro para falar com uma pessoa. O código da conexão e a palavra Atendimento cobrem os dois últimos.

**Antes de ligar: ler o texto oficial das duas páginas e confirmar com a Meta.**

## Para ligar

1. Aplicar `prisma/sql/2027-07-27_whatsapp_comandos.sql` (já aplicado em produção).
2. Conectar o número da empresa (`docs/whatsapp-conectar-numero.md`), fora do aplicativo do celular.
3. Ler o texto oficial dos termos e confirmar o uso com a Meta.
4. Configurações › WhatsApp › Pedidos da equipe.
5. Cada pessoa conecta o próprio celular em Meu perfil.
