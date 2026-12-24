# Mensagens que o Frivo manda ao cliente final (24/12)

Base de QA, dados fictícios, provedores falsos: nenhuma mensagem saiu de verdade. Um cliente (condomínio com 5 contatos, 2 locais, contrato, orçamentos, OS, cobranças, PMOC e ART) passou por novembro de 2026 com tudo ligado, nos horários reais das rotinas.

| Mês simulado | Antes | Depois |
|---|---|---|
| Mensagens ao cliente | 98 | 86 |
| De madrugada, à noite ou no domingo | 17 | 0 |
| Mesmo assunto, mesma pessoa, mesmo dia | 9 casos | 0 |
| Fora da linha do tempo do escritório | 16 | 0 |
| Cobrança com depósito aguardando conciliação | 4 | 0 |

## Lista completa

Canal: E = e-mail, W = WhatsApp automático, link = abre o WhatsApp com o texto pronto e a pessoa envia.

| Mensagem | Quando sai | Quem recebe | Canal | Pode parar |
|---|---|---|---|---|
| Convite do portal e nova senha | A pedido | O contato convidado | E | Não |
| Chamado aberto | Não sai (decisão 1) | | | |
| Chamado respondido | A pedido, na OS | Os contatos escolhidos | E | Não |
| Visita marcada | Não sai (decisão 1) | | | |
| Visita remarcada | Só pelo Despacho, com "Avisar clientes" (decisão 2) | Quem abriu e os contatos de Ordens do local | E | Não |
| Técnico a caminho e no local | Toque do colaborador no app | Quem abriu e os contatos de Ordens do local | E | Sim |
| Relatório de serviço | Ao concluir ou a pedido | Contatos de Ordens do local | E, link | Não |
| Aceite e avaliação | A pedido | Contatos de Ordens do local | E, link | Não |
| Orçamento enviado | A pedido | A/C do orçamento, com cópia aos contatos de Orçamentos | E, link | Não |
| Lembretes de orçamento | Rotina | Os mesmos do envio | E | Sim |
| Fatura do contrato ou medição | Rotina ou a pedido | Contatos de Ordens (decisão 3) | E, link | Não |
| Nota fiscal de serviço | Autorização da nota ou a pedido | Contatos do Financeiro | E | Não |
| Boleto | Emissão | Contatos do Financeiro | E | Não |
| Lembrete antes e no dia do vencimento | Régua | Contatos do Financeiro | E, W | Sim (e-mail) |
| Cobrança em atraso | Régua ou a pedido | Contatos do Financeiro | E, W | Não |
| Detalhes do contrato no mês | Rotina, no dia escolhido | Contatos do Financeiro | E | Sim |
| Confirmação de pagamento | Baixa registrada | Contatos do Financeiro | E | Sim |
| Reajuste do contrato | A pedido | E-mails de faturamento do cadastro ou o contato principal (decisão 3) | E, com a carta | Não |
| Contrato para assinar | A pedido | O signatário | E | Não |
| PMOC e relatório mensal | A pedido | Contato principal | E, link | Não |
| ART | Não vai ao cliente: responsável técnico e escritório (decisão 4) | | | |
| Pedido de compra pendente ou recusado | Rotina ou conferência | O e-mail de compras | E | Sim (lembrete) |
| Documentação da equipe | A pedido | Os contatos escolhidos | E, link | Não |

## O que foi corrigido

| Assunto | Defeito | Agora |
|---|---|---|
| Horário | Lembrete às 6h, relatório às 22h40, régua no domingo | O que ficaria fora de hora sai na manhã seguinte, de segunda a sábado |
| Orçamento | Lembrete repetido em dias seguidos; o A/C do orçamento ficava sem o lembrete | Um por intervalo, um por validade, para quem recebeu o orçamento |
| Cobrança | Cobrava com o depósito aguardando conciliação; o e-mail do contrato repetia a régua | Espera a conciliação; um aviso só |
| Visita e relatório | Duas atividades na mesma OS geravam dois avisos e dois relatórios | Um por visita e um por conclusão |
| Linha do tempo | Faltavam lembretes, nota, boleto, PMOC, convite e as falhas | Tudo o que saiu, para quem, e o motivo da falha |
| Remetente e assunto | Três cobranças com o mesmo assunto; sem nome configurado, só o endereço | O assunto diz qual cobrança ou OS; vale o nome da empresa |
| Parar de receber | Não havia como | Link no rodapé, chave no portal e aviso na ficha do cliente |

## Links

| Link | Validade |
|---|---|
| Orçamento, fatura, relatório e aceite | 180 dias do último envio; reenviar renova |
| Boleto | Até ser pago, cancelado ou trocado (decisão 13) |
| Portal | Sempre; pede login e abre a tela do aviso |
| Parar de receber | Sempre |

## Decisões de negócio

1. **Avisar "chamado aberto" e "visita marcada"?** Hoje nada sai. Recomendação: sim, com chave em Configurações, desligada para quem já usa.
2. **Avisar quando a visita muda pela Agenda ou pela OS?** Hoje só o Despacho pergunta. Recomendação: a mesma pergunta nas três telas.
3. **Fatura e reajuste do contrato para o Financeiro?** Hoje a fatura vai aos contatos de Ordens e o reajuste, ao contato principal. Recomendação: Financeiro, com cópia a quem hoje recebe.
4. **ART ao cliente?** Hoje só o responsável técnico e o escritório. Recomendação: enviar a ART nova a pedido, nunca o aviso de vencimento.
5. **Boleto e nota fora de hora.** Saem na hora da emissão, inclusive à noite. Recomendação: manter, porque alguém acabou de emitir.
6. **Feriado conta como domingo?** Recomendação: sim, depois do cadastro de feriados ([#1676](https://github.com/35231478/frivo/pull/1676)).
7. **Várias parcelas no mesmo dia num e-mail só?** Hoje sai um por parcela. Recomendação: juntar, porque o cliente vê uma cobrança.
8. **Cobrança enviada à mão com depósito em conciliação.** Hoje envia sem avisar. Recomendação: perguntar antes.
9. **Cliente inativo com dívida.** Continua na régua. Recomendação: manter e mostrar na prévia.
10. **Recibo quando a baixa vem do banco.** Hoje a confirmação só sai na baixa feita no Frivo. Recomendação: sair nos dois casos, com o recibo anexo.
11. **Parar de receber por WhatsApp.** O link vale para e-mail. Recomendação: tratar a resposta "parar" quando o atendimento por WhatsApp estiver ligado.
12. **Assunto do pedido de compra.** Leva o nome do cliente, e quem recebe é o próprio cliente. Recomendação: trocar pela empresa.
13. **Link de boleto já pago.** A página diz "Peça um novo a quem cobrou", mesmo com a cobrança quitada. Recomendação: dizer "Boleto pago" ou "Boleto cancelado", no trabalho dos boletos.
