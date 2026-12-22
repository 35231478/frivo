# Varredura do histórico (22/12/2026)

A pergunta: toda ação sensível fica com quem, quando, antes e depois? Resposta por assunto, depois da correção. As ações
que já tinham linha do tempo própria continuam nela; as que não tinham registro vão para a trilha da empresa, que aparece em
Financeiro › Histórico. Sem tela nova e sem SQL.

## Por assunto

| Assunto | Antes | Agora | Onde aparece |
|---|---|---|---|
| Receita e despesa: editar, cancelar, excluir, baixa, estorno, perda, renegociação | Já registrava | Igual | Financeiro › Histórico e a conta |
| Conciliação e transferência | Já registrava | Igual | Financeiro › Histórico |
| Despesa recorrente: valor, pausar, retomar, encerrar | Sem registro | Antes e depois, motivo | Financeiro › Histórico |
| Fatura: valor, excluir rascunho, aprovar à mão, cancelar | Sem registro de quem | Antes e depois | Financeiro › Histórico |
| Nota: cancelar, substituir | Já registrava | Igual | Nota e OS |
| Nota com falha excluída | Só com OS ligada | Sempre | Financeiro › Histórico |
| ISS por cidade | Sem registro | Antes e depois | Financeiro › Histórico |
| OS: cancelar, reabrir, excluir, situação | Já registrava | Igual | Histórico da OS |
| Item da OS: valor pelo formulário completo e exclusão | Sem registro | Antes e depois | Histórico da OS |
| Orçamento: cancelar e reabrir em massa | Só pela tela do orçamento | Os dois caminhos | Linha do tempo do orçamento |
| Orçamento: mudança do total | Sem registro | Antes e depois | Linha do tempo do orçamento |
| Contrato: valor, situação, reajuste, renovação, vendedor | Já registrava | Igual | Histórico do contrato |
| Contrato: vigência, cliente, periodicidade, dia do vencimento | Sem registro | Antes e depois | Histórico do contrato |
| Perfil de acesso | Sem registro | Cada permissão ligada ou desligada | Financeiro › Histórico |
| Usuário: criar, trocar perfil, inativar, convite, duas etapas, acesso do app e do contador | Sem registro | Antes e depois | Financeiro › Histórico |
| Preço: produto, serviço, tabela de preços, estoque, nota de compra, planilha | Só o reajuste em lote | Antes e depois | Financeiro › Histórico |
| Preço de tabela alterado na fatura | Gravava, sem tela | Aparece | Financeiro › Histórico |
| Comissão: regra e teto; exclusão de premiação e de reclamação | Sem registro | Antes e depois | Financeiro › Histórico |
| Folha: salário, benefícios e lançamentos | Só quem mexeu por último | Antes e depois | Financeiro › Histórico |
| Cadastros: criar, editar, inativar, reativar, excluir | Sem registro | Antes e depois | Financeiro › Histórico |
| Veículo, colaborador e equipe: inativar e reativar | Só o inativar, na observação | Os dois | Financeiro › Histórico |
| Exclusão de ART, licitação (e lance e pedido dela), grupo do DRE, documento da empresa, conta bancária, categoria, endereço, manutenção de veículo, PMOC e anexos | Sem registro | Quem e o nome | Financeiro › Histórico (PMOC, no plano) |
| Exportação em massa: listas, relatórios, planilhas, notas em lote, pacote do contador | Sem registro consultável | O que saiu, quantas linhas, formato | Financeiro › Histórico |
| Exportação completa da empresa | Já registrava | Igual | Configurações › Exportar dados |

## Quem vê

A página pede a permissão de sempre (Fluxo de caixa). Cada assunto novo pede também a permissão da tela dele: perfil, usuário,
preço, cadastro e exportação só para quem gerencia as Configurações; comissão, Desempenho › Gerenciar; folha, Custo de
pessoal; fatura, nota, equipe, veículo e os demais, a permissão do assunto. Senha nunca é gravada; custo e margem aparecem
só como "Outros dados alterados". Nada de uma empresa aparece na outra. Nenhum perfil mudou.

## Limites

- O registro começa quando esta versão entrar. O que foi feito antes não tem como ser recuperado.
- Com o módulo Financeiro desligado, o registro é gravado, mas a página não abre.
- Quem gerencia as Configurações sem ter Fluxo de caixa não abre a página.
- Campos em lista (materiais do serviço, encargos) aparecem como "lista alterada", sem item por item.

## Ficaram de fora

Sem efeito em dinheiro, acesso ou documento fiscal: contagem de estoque sem item contado, retorno programado, modelos de e-mail e de WhatsApp, relatório personalizado e agendado, composição e modelo de
obra. Também os itens, exigências e prazos dentro da ficha da licitação, que são o rascunho da proposta.

## Decisão para o Edione

**Onde ver o histórico de acesso e de preço.** Hoje fica em Financeiro › Histórico, o componente que já existe. Recomendação:
manter agora; se fizer falta sem o Financeiro, criar um atalho em Configurações para a mesma página.

## Prints

`docs/varredura/prints/historico/`, base fictícia, em 390 e 1440.
