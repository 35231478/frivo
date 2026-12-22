# Varredura do histórico (22/12/2026)

A pergunta: toda ação sensível fica com quem, quando, antes e depois? Resposta por assunto, depois da correção. As ações
que já tinham linha do tempo própria continuam nela; as que não tinham registro vão para a trilha da empresa. Sem SQL.

## Onde fica (decisão do Edione, 22/12)

O mesmo componente (`components/historico/historico-view.tsx`) nos três lugares:

| Lugar | O que mostra | Quem vê | Filtros |
|---|---|---|---|
| Configurações › Usuários e acesso › Histórico | Acesso, perfil, usuário, cadastros, colaboradores, veículos, exportações e exclusões de documentos e anexos | Só o administrador, conferido no banco | Pessoa, tipo, período e pesquisa |
| Ficha do produto e do serviço (e o produto no Estoque) | Preço: cadastro, estoque, nota de compra, planilha, reajuste em lote e tabela de preços | Quem abre a ficha (Configurações › Visualizar) | Não tem |
| Financeiro › Histórico | Receita, despesa, conciliação, fatura, nota, folha, comissão, conta bancária, categorias e centros de custo | Fluxo de caixa, e a permissão de cada assunto | Período e pesquisa |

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
| Perfil de acesso | Sem registro | Cada permissão ligada ou desligada | Configurações › Histórico |
| Usuário: criar, trocar perfil, inativar, convite, duas etapas, acesso do app e do contador | Sem registro | Antes e depois | Configurações › Histórico |
| Preço: produto, serviço, tabela de preços, estoque, nota de compra, planilha | Só o reajuste, sem aparecer na ficha | Antes e depois | Ficha do produto ou serviço |
| Preço de tabela alterado na fatura | Gravava, sem tela | Aparece | Financeiro › Histórico |
| Comissão: regra e teto; exclusão de premiação e de reclamação | Sem registro | Antes e depois | Financeiro › Histórico |
| Folha: salário, benefícios e lançamentos | Só quem mexeu por último | Antes e depois | Financeiro › Histórico |
| Cadastros: criar, editar, inativar, reativar, excluir | Sem registro | Antes e depois | Configurações › Histórico (categoria e centro de custo, no Financeiro) |
| Veículo, colaborador e equipe: inativar e reativar | Só o inativar, na observação | Os dois | Configurações › Histórico |
| Exclusão de ART, licitação (e lance e pedido dela), grupo do DRE, documento da empresa, conta bancária, categoria, endereço, manutenção de veículo, PMOC e anexos | Sem registro | Quem e o nome | Configurações › Histórico (PMOC, no plano; conta bancária, categoria e DRE, no Financeiro) |
| Exportação em massa: listas, relatórios, planilhas, notas em lote, pacote do contador | Sem registro consultável | O que saiu, quantas linhas, formato | Configurações › Histórico |
| Exportação completa da empresa | Já registrava | Igual | Configurações › Exportar dados |

## Quem vê

Em Configurações, só o administrador ativo da empresa: ter todas as permissões não basta. No Financeiro, a página pede Fluxo
de caixa, e comissão, folha, fatura, nota e despesa pedem também a permissão do assunto. Senha nunca é gravada; custo e margem
aparecem só como "Outros dados alterados". Nada de uma empresa aparece na outra. Nenhum perfil mudou.

## Limites

- O registro começa quando esta versão entrar. O que foi feito antes não tem como ser recuperado, menos o reajuste de preço
  de produto em lote, que já guardava o antes e o depois e aparece na ficha.
- A ficha mostra as 200 mudanças de preço mais recentes. Excluir a tabela de preços fica em Configurações, não na ficha de cada item.
- Com o módulo Financeiro desligado, o registro é gravado, mas a página não abre.
- Campos em lista (materiais do serviço, encargos) aparecem como "lista alterada", sem item por item.

## Ficaram de fora

Sem efeito em dinheiro, acesso ou documento fiscal: contagem de estoque sem item contado, retorno programado, modelos de e-mail e de WhatsApp, relatório personalizado e agendado, composição e modelo de
obra. Também os itens, exigências e prazos dentro da ficha da licitação, que são o rascunho da proposta.

## Prints

`docs/varredura/prints/historico/`, base fictícia, em 390 e 1440.
