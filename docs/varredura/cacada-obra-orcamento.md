# Caçada de defeitos: o orçamento que virou obra (26ª volta)

Base de QA, com cliente, orçamentos e obras fictícios apagados no fim. Varridos: faturamento do orçamento, da OS e do mês contra a cobrança da obra, "A faturar" do painel e da lista, plano de recebimento da obra, sigilo da folha em Contas a pagar, painel financeiro, pedido de compra e todos os leitores das linhas de fatura.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| O1 | O orçamento já faturado virava obra e o plano de recebimento lançava as contas de novo. É o caminho padrão: a aprovação já cria a fatura | Aprovar um orçamento de R$ 30.000 › Gerar obra › Financeiro › plano "Tudo na entrega" › Salvar: ficam duas contas de R$ 30.000 | Recusado, com o número da fatura. Faturado em parte, o plano lança só o que falta |
| O2 | O orçamento cuja obra já cobra ainda oferecia Faturar, na tela dele e na OS gerada | Orçamento aprovado sem fatura › Gerar obra › gravar o plano › voltar ao orçamento › Cobrança › Faturar | A tela mostra "Cobrado pela obra OBR-N", com o valor lançado. O servidor também recusa |
| O3 | "A faturar" somava o orçamento inteiro ao lado das contas da obra: o mesmo dinheiro contava duas vezes no painel e no A receber do mês | O caminho do O2 › Financeiro › A faturar | Desconta o que a obra já lançou |
| O4 | O Faturar o mês e a fila "OS a faturar" traziam o orçamento e a OS que a obra já cobra | O caminho do O2, com a OS concluída › Financeiro › Faturar | No Faturar, a linha aparece travada com o motivo. A OS sai da fila |
| O5 | Inativar a obra e gerar outra do mesmo orçamento lançava tudo de novo: as contas da primeira continuam no Contas a receber | Obra com plano gravado › Inativar › gerar outra obra do orçamento › gravar o plano | Recusado, com o número da obra anterior. Canceladas as contas dela, grava |
| O6 | O orçamento que a obra cobra podia ser cancelado, e a obra seguia cobrando | Orçamento › Mais ações › Cancelar orçamento | Recusado, com o número da obra, como já era com contrato, OS e fatura |
| O7 | Cancelar ou inativar a obra não dizia que as contas dela continuam em aberto | Obra com plano gravado › Mais › Cancelar obra | A janela avisa quantas contas continuam no Financeiro |
| O8 | Gerar contrato de um orçamento que a obra cobra preenchia a mensalidade com o valor da obra inteira | Orçamento › Gerar contrato | A mensalidade vem vazia, como já era com o orçamento faturado |
| O9 | A fatura única do cliente levava a proposta de contrato assinada, o orçamento que a obra cobra e, ao lado da OS do contrato, o orçamento que gerou essa OS | Cliente com fatura única que agrupa adicionais › gerar as medições do mês (a rota da API; o Faturar da tela já pergunta o que entra) | Entra só o orçamento que ninguém mais cobra |
| S1 | Reabrir uma conta de folha cancelada não pedia a permissão de folha, e todas as outras ações pedem | Perfil sem a permissão Custo de pessoal › chamar a reabertura de uma conta de salário cancelada | Recusado, como nas outras ações |
| T1 | Em 390, o botão Faturar passava da borda do cartão | Orçamento aprovado sem fatura › Cobrança, no celular | Os botões quebram a linha |

## O que confere

- Obra sem plano: o orçamento fatura como sempre.
- Conta cancelada e obra cancelada sem conta não travam o orçamento.
- Conta da obra parcelada conta uma vez só.
- Plano que já estava em dobro ainda pode diminuir e mudar datas. Só não pode aumentar.
- Cancelada a fatura do orçamento, a obra volta a poder cobrar.

## Registrado, sem mudança

- **D-45 Cancelar a obra cancela as contas em aberto dela?** Hoje as contas ficam, e agora a janela avisa. Recomendação: uma caixa marcada "Cancelar as N contas em aberto", como já é com as OS futuras. A conta recebida, com boleto ou com nota não entra.
- Obra "Por medição" com plano gravado antes desta correção e orçamento já faturado: cada medição aprovada ainda gera conta. A aba Financeiro da obra mostra as duas cobranças.
- A Nova fatura feita à mão para uma obra continua livre, como o Edione decidiu na fase das obras.

## Lido, sem defeito

Pedido de compra no servidor, painel financeiro e operacional, comissões pela fatura, vendas por item, estoque da venda, NFS-e da fatura, divisão da fatura por contrato, resumo financeiro por e-mail, travas de permissão de todas as rotas da API e data de hoje no fuso de Brasília.
