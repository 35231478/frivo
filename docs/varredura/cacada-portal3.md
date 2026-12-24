# Caçada do portal, 3ª volta (23/12)

Portal do cliente, página pública do QR, links públicos, garantia e obras. Base: a volta "financeiro 5".
Prints em `docs/varredura/prints/cacada-portal3/` (base de QA, dados fictícios, 1440 e 390).
Cada teste abaixo falha com o código de antes e passa com a correção. Sem SQL.

| # | O que acontecia | Correção |
|---|---|---|
| P6-1 | Manutenção do PMOC concluída depois das 21h aparecia com o dia seguinte no portal e no QR | O dia é o de Brasília |
| P6-2 | Obra: "Assinado em", "Enviado em" e a data do documento da noite apareciam com o dia seguinte | O dia é o de Brasília |
| P6-3 | OS de garantia ficava "Aguardando pedido", mandava lembrete ao cliente e travava o início do técnico | A OS de garantia não é cobrada, então não espera pedido |
| P6-4 | OS marcada como garantia ainda gerava fatura e conta quando o cliente aprovava o link antigo | A aprovação vale e não cobra |

## P6-1: dia da manutenção do PMOC

**Como reproduzir:** conclua às 22h30 a OS do cronograma do PMOC. No portal, em Documentos, e na página do QR do equipamento, a manutenção aparecia no dia seguinte.

**Por quê:** a hora da conclusão era cortada no horário universal, 3 horas à frente de Brasília.

**Teste:** `pmoc-c-pg` (portal e QR, com a OS concluída às 22h30).

## P6-2: datas da obra

**Como reproduzir:** peça a assinatura do termo de entrega e assine depois das 21h. A obra mostrava "Assinado por … em" com o dia seguinte. O mesmo no envio do termo, na data dos documentos e na mudança de situação da obra.

**Teste:** `projetos-entrega-regras` › P6-2.

## P6-3: garantia e pedido do cliente

**Como reproduzir:** cliente com "Exige pedido: Para executar e faturar". Abra uma OS dele e marque como garantia. A OS continuava com a etiqueta "Aguardando pedido", entrava no painel de pendências, no lembrete ao cliente e no portal, e o técnico não conseguia iniciar a atividade.

**Teste:** `pedido-cliente-pg` › P6-3 (retirar a garantia volta a esperar o pedido).

## P6-4: garantia e link de aprovação

**Como reproduzir:** gere a medição de uma OS e mande o link ao cliente. Cancele a fatura, marque a OS como garantia, e o cliente aprova o link. Nascia outra fatura, com conta a receber.

**Teste:** `seg-relatorio-aprovacao-atomica-pg` › P6-4.

## Decisões para o Edione

**Decidido em 23/12: quem fez o serviço original não recebe de novo; outro técnico e a cortesia recebem normal ([regra](../com-2a-comissao-tecnico.md)).**

**D-34, comissão do técnico na OS de garantia.** Hoje a OS de garantia com itens gera comissão de execução como qualquer outra, mesmo sem cobrança. Recomendação: não pagar comissão na OS de garantia, e pagar normalmente na garantia por cortesia, porque ali o retorno não é falha do serviço.

**D-35, garantia em OS que veio de orçamento aprovado (aprovada em 23/12 e feita: ver garantia-com-orcamento.md).** A OS marcada como garantia não fatura, mas o orçamento de origem continua em "A faturar". Recomendação: ao marcar a garantia, avisar que há um orçamento aprovado e deixar a pessoa escolher entre cobrar o orçamento ou cancelá-lo.

## Conferido sem defeito

- Encerramento de conta: nome, senha, prazo pelo dia de Brasília, dois pedidos juntos, somente leitura.
- Exportação completa: nenhuma coluna de senha, chave ou link público; paginação e separação por empresa.
- Modelos de e-mail: 9.000 edições aleatórias dos modelos padrão, sem perder texto.
- Cancelar NFS-e: dois cliques, mês fechado, conta com boleto, conta recebida e efeitos aplicados uma vez.
- Portal, Equipamentos: cliente anterior, local do contato, OS cancelada.
- "Registro do mês" do PMOC segue a permissão de Documentos, sem depender de "Ver OS". É o documento da fiscalização e foi mantido.
