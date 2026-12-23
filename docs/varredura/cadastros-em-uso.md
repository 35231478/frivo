# O cadastro depois de em uso (22/12)

Quinta rodada. Um cadastro de cada tipo foi criado e usado em OS, orçamento, contrato, conta a pagar, conta a receber, obra e
PMOC. Depois: renomeado, com preço novo, inativado, excluído em uso e reativado, conferindo cada tela. Dados fictícios. Prints
em `docs/varredura/prints/cadastros-em-uso` (1440 e 390).

## O que já estava certo

- Renomear ou mudar o preço do produto e do serviço não altera orçamento (tela e link público), OS nem contrato já feitos.
- Conta a pagar e contrato mostram categoria, centro de custo e conta inativos com a marca; a OS trata tipo de OS inativo.
- Excluir em uso é recusado com o lugar onde está em uso e a orientação de inativar. Reativar devolve às listas.
- A planilha de Importar e exportar volta sem duplicar (`importacao-ida-e-volta-pg`), inclusive com inativos.

## O que se achou e o que mudou

| Onde | Antes | Agora |
| --- | --- | --- |
| PMOC, local inativado | Campo obrigatório vazio | O nome, com "(inativo)" |
| Orçamento, local inativado | "Unidade atual", sem nome | O nome, com "(inativo)" |
| Orçamento, equipamento coberto inativado | Sumia da lista | Continua na lista, marcado |
| Contrato, local coberto inativado | Sumia dos locais cobertos | Continua na lista, marcado |
| Equipamento, local inativado | Campo vazio | O nome, com "(inativo)" |
| Veículo, responsável inativado | "Sem responsável" | O nome, com "(inativo)" |
| Obra, equipe inativa | Era oferecida nas etapas novas | Só aparece na etapa que já a tem |
| Obra e etapa com vínculo inativo | Campo vazio, e salvar era recusado | Mostra o nome e salva; escolha nova de inativo é recusada no campo |
| PMOC e item do cronograma com quem executa inativo | Nada salvava, nem trocar só o nome do plano | Salva sem trocar; escolher um inativo continua recusado |
| Aviso ao inativar | Não contava a OS (produto e serviço), o contrato (serviço, categoria e conta) nem a obra (tipo de OS) | Conta todos |
| Aviso ao inativar equipamento | Nenhum, mesmo em OS aberta ou PMOC | Diz a OS em aberto e o plano |
| Aviso ao inativar colaborador e equipe | Não citava obra nem PMOC | Cita |
| Local do cliente | Não se excluía nem sem uso | Exclui sem uso; em uso, diz onde e oferece Inativar |
| Pedido de compra, documento do fornecedor | Produto renomeado mudava o documento já enviado | Só a descrição gravada no pedido |
| Exportar a seleção de produtos e serviços | A planilha era recusada em Importar | Leva o `id_sistema`: volta sem erro e sem duplicar |

## A regra

- As listas dos seletores trazem só os ativos. O formulário passa em `manter=` os ids que o registro já usa, e a lista os
  devolve com `ativo: false`, sempre da mesma empresa (`lib/cadastros/manter.ts`).
- No servidor, o vínculo que o registro já tem é aceito mesmo inativo; a escolha nova precisa estar ativa.
- Gerar OS da obra continua exigindo técnico ou equipe ativos.

## Fica com outros PRs

Excluir equipamento, equipe, colaborador e veículo sem uso e os botões de clonar (#1375); clonar produto (#1309); as OS futuras
do equipamento reativado (#1379); cliente e fornecedor (#1328).
