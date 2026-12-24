# Passada de linguagem (7): o que chega à pessoa fora da tela

Data: 22/12/2026. Base: master.

Escopo:
- e-mails automáticos;
- mensagens de WhatsApp;
- notificações do celular e do sino;
- erros da API que aparecem na tela;
- PDFs, portal do cliente e links públicos.

Critério: frase curta, voz impessoal, nome da empresa cliente (nunca o do Frivo) quando o texto vai ao cliente dela, a ação dita, a mesma palavra na tela, no e-mail e no PDF. Nada foi enviado a ninguém: os e-mails foram montados só em HTML local, com os dados de demonstração da Polar Climatização.

O que o Pacote E (#1358) já cobre ficou de fora para não abrir conflito:
- o topo da empresa na admissão, na documentação da equipe e na ART;
- o documento da medição e o do pedido de compra;
- o texto de envio da medição;
- os avisos de técnico a caminho e no local;
- a nova senha;
- o mês futuro na folha.

## E-mails automáticos (modelos de fábrica)

| Modelo | Antes | Depois |
|---|---|---|
| Convite de usuário, assunto | Seu acesso ao sistema — {empresa} | Acesso ao sistema — {empresa} |
| Convite de usuário, corpo | O seu acesso ao sistema de {empresa} está pronto. Defina a sua senha… Se você não esperava este convite, ignore este e-mail. | O acesso ao sistema de {empresa} foi criado. Defina a senha… Quem não esperava este convite pode ignorar este e-mail. |
| Convite de usuário, botão | Definir minha senha | Definir a senha |
| Convite do portal | …está pronto. … Crie a sua senha… Se o prazo passar, use… Se não esperava este convite, ignore este e-mail. | …foi criado. … Crie a senha… Depois do prazo, use… Quem não esperava este convite pode ignorar este e-mail. |
| Convite do portal, botão | Criar minha senha | Criar a senha |
| Medição da obra | Pelo botão abaixo, você confere o boletim, as ordens de serviço do período e aprova a medição. | O boletim, as ordens de serviço do período e a aprovação estão no botão abaixo. |
| Aditivo da obra | Pelo botão abaixo, você confere os itens, o valor e o prazo e aprova o aditivo. | Os itens, o valor, o prazo e a aprovação estão no botão abaixo. |
| Orçamento sem resposta | …aguarda a sua resposta. Ficamos à disposição para dúvidas. | …aguarda resposta. A aprovação ou a recusa pode ser feita pelo botão abaixo. |
| Orçamento vencido | …Se ainda houver interesse, os valores podem ser atualizados. | …Para atualizar os valores, responda a este e-mail. |
| Cobrança em atraso | …está em aberto. | …está em aberto. (24/12: sem boleto, a mensagem leva a chave Pix da empresa) |
| Pedido de compra ao fornecedor | Pedido de Compra … Pedimos o preço, a validade da proposta e o prazo de entrega… | Pedido de compra … Informe o preço, a validade da proposta e o prazo de entrega… |
| Convite de admissão | Dá para fazer tudo pelo celular, e o preenchimento fica salvo se precisar parar no meio. Botão: Preencher a minha admissão | Tudo pode ser feito pelo celular, e o preenchimento fica salvo para continuar depois. Botão: Preencher a admissão |
| Relatórios agendados | Envio automático do agendador de relatórios. Para mudar os relatórios, a frequência ou quem recebe, acesse Relatórios › Agendador de relatórios no sistema. | Envio automático. Relatórios, frequência e destinatários ficam em Relatórios › Agendador de relatórios. |
| Assunto sem o nome da empresa | Boleto, relatório mensal do PMOC, orçamento aprovado sem OS | os três terminam em "— {empresa}", como os demais |
| Nome dos modelos em Configurações › E-mail | Boleto Emitido, Orçamento Vencendo, Orçamento Aprovado — OS Pendente… | Boleto emitido, Orçamento vencendo, Orçamento aprovado sem OS… |
| Modelo inativo (erro na tela) | Template inativo. | Modelo de e-mail inativo em Configurações › E-mail. |

Os modelos que a empresa já editou continuam com o texto dela; muda o modelo de fábrica.

## WhatsApp e mensagens prontas

| Onde | Antes | Depois |
|---|---|---|
| Convite de usuário | Olá, Rafael! Você recebeu acesso ao Frivo da {empresa}. Crie a sua senha… (pessoal, só funciona uma vez…) | Olá, Rafael. O acesso ao sistema de {empresa} foi criado. Crie a senha… (pessoal, de uso único…) |
| Acesso ao portal (senha provisória) | Seu acesso ao portal do cliente está pronto. | O acesso ao portal do cliente foi criado. |
| Convite do portal por outro contato | …liberou o seu acesso… Crie a sua senha… | …liberou o acesso… Crie a senha… |
| Pedido de compra ao fornecedor | Segue o Pedido de Compra Nº … Informe preço, validade e prazo de entrega. | Segue o pedido de compra Nº … Informe o preço, a validade e o prazo de entrega de cada item. |
| Relatório (botão Enviar da tela) | Segue o relatório … para avaliação: | Segue o relatório …: |

## Notificações e app do colaborador

| Onde | Antes | Depois |
|---|---|---|
| ⓘ de ativar notificações | Você fica sabendo na hora de OS nova… | Avisa na hora de OS nova… |
| ⓘ dos dados no primeiro acesso | São os dados do seu cadastro na empresa. Você não muda por aqui: se algo estiver errado, avise o escritório, que corrige. | Dados do cadastro na empresa. A correção é feita pelo escritório. |
| ⓘ da assinatura | Dá para refazer em Minha assinatura… | Pode ser refeita em Minha assinatura… |
| Gravação recusada | …As próximas gravações desta OS esperam você resolver. | …As próximas gravações desta OS aguardam a solução. |
| Etiqueta ilegível | Não deu para ler a etiqueta: digite os dados. | Não foi possível ler a etiqueta. Digite os dados. |
| Aparelho sem espaço | Não deu para guardar no aparelho (sem espaço?). Libere espaço… | Não foi possível guardar no aparelho. Libere espaço… |
| Despesa já aprovada | O escritório já aprovou esta despesa: não dá para reenviar. | Despesa já aprovada pelo escritório: o reenvio não é possível. |

A notificação "Nova OS para você" já foi trocada no #1327, que entra pelo Pacote E.

## Erros da API que chegam à tela

| Onde | Antes | Depois |
|---|---|---|
| Qualquer aviso de erro (toast) com o texto genérico da API | Não autorizado / Sem permissão / Dados inválidos / Não encontrado / Módulo desativado / Erro no envio. | Sessão encerrada. Entre de novo. / Sem permissão para esta ação. / Dados inválidos. Confira os campos e tente de novo. / Registro não encontrado. Atualize a página. / Módulo inativo nesta empresa (Configurações › Módulos). / Não foi possível enviar. Tente de novo. |
| Escolha de outra empresa ou inativa (todos os cadastros) | Cliente inválido(a). / Centro de custo inativo(a): escolha um(a) ativo(a). | Cliente: opção inválida. Escolha de novo. / Centro de custo: opção inativa. Escolha uma ativa. |
| Cliente e equipamento | Campo 'ativo' (boolean) é obrigatório. | Informe se o cadastro fica ativo. |
| Prazos da OS | Template inválido / Template não possui etapas | Modelo de prazos não encontrado. Escolha outro. / Modelo de prazos sem etapas. Escolha outro. |
| Situação do contrato | Status inválido. | Situação inválida. |
| Pedido de compra | Pedido cancelado: não dá mais para enviar ao fornecedor. | Pedido cancelado: o envio ao fornecedor não é mais possível. |
| Preço do produto | Não deu para calcular o preço por essa margem. | Não foi possível calcular o preço com essa margem. |
| Rateio | o valor não dá para dividir no rateio | o valor não pode ser dividido no rateio |
| Aprovação do orçamento pela equipe | O orçamento mudou enquanto você registrava. Recarregue a página. | O orçamento mudou durante o registro. Atualize a página. |

A tradução dos erros genéricos fica em `lib/ui/erro-generico.ts`, aplicada só no toast. A resposta da API, o status e o que é gravado não mudam. Assim, as mais de 300 rotas que devolvem esses textos não precisaram mudar, e nenhum PR aberto ganhou conflito.

## PDFs, portal e links públicos

| Onde | Antes | Depois |
|---|---|---|
| Rodapé do PDF (PMOC, relatórios), do orçamento, da medição da obra, do relatório, do aditivo e do termo | {empresa} · Documento eletrônico — Frivo | {empresa} · Documento eletrônico |
| Portal, acesso bloqueado | Seu acesso ao portal está bloqueado. Fale com a empresa. | Acesso ao portal bloqueado. Fale com a empresa. |
| Portal, entrar | Entre com o seu e-mail de acesso e a sua senha. | Entre com o e-mail de acesso e a senha. |
| Portal, página não encontrada | …para o seu acesso. | …para este acesso. |
| Portal e sistema, esqueci a senha | Verifique o seu e-mail | Confira o e-mail |
| Portal, convite | Criar sua senha | Criar a senha |
| Aprovação do orçamento, da medição e do relatório | Informe seu nome completo. / Como aparece no seu documento / Ao confirmar, registramos seu nome, CPF, a data e a hora e o endereço IP desta aprovação. | Informe o nome completo. / Como no documento de identidade / A aprovação registra nome, CPF, data, hora e endereço IP. |
| Confirmação do serviço (aceite) | Ao confirmar, registramos seu nome, a data e a hora e o endereço IP desta confirmação. | A confirmação registra nome, data, hora e endereço IP. |
| Pedido de compra, na proposta | Exige Pedido de Compra (PC) antes da emissão da NF | Exige pedido de compra (PC) antes da emissão da NF |

Datas e valores: os textos de saída já usam dd/mm/aaaa e R$ 1.234,56. A varredura não achou data em ISO nem valor com ponto decimal no que chega à pessoa.

## Prints (dados de demonstração)

Em `docs/linguagem/prints/`, `email-<modelo>-antes|depois-1440|390.png`:
- convite de usuário;
- orçamento sem resposta;
- orçamento vencido;
- medição da obra;
- pedido de compra;
- convite de admissão.

## Ficaram como estão

- "Precisa de você", no Início do portal: título aprovado (direção A do painel), registrado no baseline.
- "Link desativado", na documentação da equipe: termo fixado pela varredura de 16/12 e travado em teste.
- "Você", como autor da própria mensagem no chamado do portal: é o rótulo de quem escreveu, como em conversa.
- O envio da medição pelo WhatsApp e pelo e-mail ("para avaliação" no botão da tela, "para avaliação e aprovação" na rota) fica para depois do Pacote E, que mexe nessa mensagem.
