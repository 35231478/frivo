# Caçada, 10ª volta: assinatura do Frivo, contrato vindo de proposta, comissões e reembolso

Base: a branch da 9ª volta (`claude/cacada-financeiro9`) com o master. Sem SQL.

| Item | Gravidade | Onde | O que acontecia | Agora |
|---|---|---|---|---|
| A1 | Alta | Admin › Assinaturas, Isentar | A empresa isenta continuava sendo cobrada no Asaas | A cobrança para e as faturas em aberto são canceladas |
| A2 | Média | Assinatura, recebimento em dinheiro desfeito no Asaas | A fatura seguia paga no Frivo | A fatura reabre |
| A3 | Média | Assinatura cancelada, pagamento que chega depois | A empresa pagava o mês e ficava sem o acesso dele | O mês pago é devolvido |
| A4 | Média | Empresa que já pagou, cancelou e ganhou outro teste | Sem os avisos do fim do teste, e cancelar tirava os dias que restavam | É tratada como teste |
| C1 | Alta | Proposta convertida em contrato com data de fim | O contrato nascia ativo e nenhuma mensalidade aparecia em Contas a receber | A previsão nasce na conversão |
| C2 | Média | Comissão "% das mensalidades enquanto ativo" | Contrato vindo de proposta não gerava comissão | Gera, das mensalidades previstas |
| C3 | Média | Troca de vendedor na venda e no contrato | Se o vendedor anterior não tinha regra, o novo também ficava sem comissão | O novo ganha a dele |
| C4 | Média | Desempenho › Fechamento, Histórico | O total do mês fechado mostrava só o bônus, sem a comissão | Soma os dois, como a folha |
| C5 | Baixa | Fechamento, Estornos a revisar | Decidir o estorno não mudava a folha na tela | A folha é relida |
| C6 | Baixa | Fechamento, troca de mês | Dois cliques seguidos podiam deixar os valores de um mês no título de outro | Vale o último pedido |
| C7 | Baixa | Configurações › Comissões e Estornos | Sem conexão, o clique em Salvar não dizia nada | O erro aparece |
| C8 | Baixa | Comissões do mês, dica | Dizia que "por emissão" vale a comissão inteira da venda | Diz a regra em uso: a parte das faturas emitidas no mês |
| R1 | Alta | Despesas de campo, Antecipar | Dois cliques criavam duas contas a pagar do mesmo reembolso | Uma conta só |
| R2 | Alta | Dados de pagamento do colaborador | Depois do vencimento, o reembolso em aberto continuava com a chave PIX antiga | Recebe a chave nova |
| R3 | Média | Dados de pagamento apagados | A conta em aberto continuava com o destino antigo | O destino sai e a conta fica como incompleta |
| R4 | Baixa | Reembolso atrasado, Corrigir e Antecipar | O sistema dizia que a conta já foi paga | Corrigir funciona, e Antecipar diz que o dia passou |

## Assinatura do Frivo (A1 a A4)

Como reproduzir, com o Asaas simulado:

- A1: Admin › Assinaturas, uma empresa que assinou, Isentar. A assinatura continuava ativa no Asaas e gerava a próxima cobrança.
- A2: no Asaas, confirme um recebimento em dinheiro e desfaça.
- A3: cancele a assinatura e, depois, pague a fatura que tinha ficado em aberto.
- A4: dê outro teste a uma empresa que já pagou e cancelou.

Teste: `assinatura-asaas-falso-pg.test.ts` (quatro casos, que falham com o código de antes).

## Contrato vindo de proposta (C1 e C2)

Como reproduzir: aprove uma proposta de contrato com início e fim, clique em Converter em Contrato e abra Contas a receber. Não havia nenhuma mensalidade. Sem data de fim, elas só apareciam no dia seguinte, pela rotina diária.

O contrato criado direto já gerava a previsão; a conversão, não. Agora gera, antes da comissão, porque a comissão "enquanto ativo" nasce das mensalidades previstas.

Contratos já convertidos: a rotina diária completa a previsão dos que têm fim, ainda estão em vigor e nunca tiveram nenhuma. A previsão que alguém tirou de propósito não volta. A comissão desses contratos não é criada para trás.

Teste: `com12-contrato-pg.test.ts`.

## Comissões (C3 a C8)

Como reproduzir C3: com regra só para uma pessoa, aprove uma venda em nome de outra e troque o vendedor para a que tem regra. A comissão não nascia. Vale para vendas aprovadas e contratos criados depois da primeira regra da empresa: nada nasce para trás.

Como reproduzir C4: feche um mês com bônus e comissão. A folha mostra a soma, e o Histórico mostrava só o bônus.

Teste: `comissoes-pg.test.ts`, `com12-contrato-pg.test.ts` e `comissoes-ui.test.ts`.

## Reembolso (R1 a R4)

Como reproduzir R1: aprove duas despesas do mesmo colaborador e mande antecipar uma delas em duas abas ao mesmo tempo. Ficavam duas contas a pagar com o mesmo valor, uma delas sem nenhuma despesa.

Como reproduzir R2: deixe um reembolso passar do vencimento, abra o painel do financeiro e troque a chave PIX do colaborador. O painel marca a conta como vencida, e a troca só olhava as contas pendentes.

Teste: `reembolso-pg.test.ts` (os casos novos falham com o código de antes).

## Conferido sem defeito

- Venda (leitura do código): editar, trocar cliente e itens, estoque reservado e baixa.
- Comissão do vendedor e do técnico, teto do mês, retorno, fechar e reabrir o mês.
- Custos por empresa (Admin): conta, dólar, preço a definir e margem.
- Limites, sinais de atenção e aprovação em lote das despesas de campo.
- Reajuste, cupom e fim do desconto da assinatura.

Prints: `docs/varredura/prints/cacada-comissoes/` (QA, dados fictícios).
