# Permissão e separação entre empresas nos Pacotes AM, AN, AO e AP (24/12/2026)

Base local, duas empresas fictícias, um login de cada perfil pronto. Árvore conferida: `claude/soma-ap`, que contém AM, AN e AO.

## Resultado

| Conferência | Medido | Achados |
|---|---|---|
| Leitura pelo id da outra empresa | 321 rotas | 0 |
| Listas e buscas por perfil | 286 rotas em 9 logins | 0 |
| Telas do escritório e do app | 255 telas | 0 |
| Portal do cliente | 16 rotas e 20 telas, contato inativo incluído | 1, corrigido |
| Endereços e links públicos | 74 endereços, 7.497 trocas de foto, anexo ou item | 0 |
| Busca, com nomes e números iguais nas duas empresas | 496 rotas e telas, 7 termos | 0 |
| Rotinas automáticas | 21 tarefas | 0 |
| Gravação com id da outra empresa | 584 métodos, 10.384 tentativas | 0 |
| Usuário inativo | 9 perfis | 0 |
| Frivo IA | 75 ferramentas, 10.089 perguntas, com nomes diferentes e com nomes iguais | 1 por leitura do código, corrigido |
| Valor, custo, salário, comissão, CPF e RG por perfil | 1.229 endereços em 9 logins | 0 |
| Permissão ligada e desligada, uma a uma | 103 permissões, 1.469 métodos | 1 por leitura do código, corrigido |

53 rotas de leitura, 17 do portal e 44 públicas não têm registro de exemplo no banco do robô: nelas a prova é só a de que nada vazou. Entre as novas, o relatório mensal do contrato, os documentos do PMOC e os links por local foram conferidos à parte, com registro.

## O que passou a valer

| Pacote | Regra |
|---|---|
| AM | A lista da Frivo IA no orçamento mostra custo só com "Ver custo e margem". |
| AM | O agendador de relatórios avisa, ao salvar, os e-mails que não são de usuário ativo da empresa. |
| AM | O mês não feito do PMOC segue o "Ver só os próprios" das ordens, na leitura e na gravação. |
| AM | As visitas na Frivo IA do app seguem o "Exibir dados do cliente". |
| AO | O documento do PMOC no portal traz ao Usuário de local só os locais dele, como o relatório mensal. |

## Rotas novas, por perfil

"Abre" quer dizer que a rota aceita o perfil; o traço, que recusa. Os botões das telas novas seguem a mesma permissão da rota.

| Rota nova | Método | Adm. | Sup. | Vend. | Adm.vo | Fin. | Téc. | Aux. | Cont. |
|---|---|---|---|---|---|---|---|---|---|
| `/api/admin/assinaturas/custos/limite-ia/[empresaId]` | PUT | — | — | — | — | — | — | — | — |
| `/api/cadastros-perfis/juntar` | POST | abre | — | — | — | — | — | — | — |
| `/api/cadastros-perfis/parecidos` | POST | abre | abre | abre | abre | abre | abre | — | — |
| `/api/cadastros-perfis/repetidos` | GET | abre | abre | abre | abre | abre | — | — | — |
| `/api/clientes/[id]/portal-acessos/historico` | GET | abre | abre | abre | abre | abre | — | — | — |
| `/api/clientes/pendencias` | POST | abre | — | — | — | — | — | — | — |
| `/api/contas-pagar/chave-pix` | GET | abre | — | — | — | abre | — | — | abre |
| `/api/contas-pagar/comprovantes` | POST | abre | — | — | — | abre | — | — | — |
| `/api/contratos/[id]/desconto-meses` | GET | abre | — | — | — | abre | — | — | — |
| `/api/contratos/[id]/desconto-meses` | POST | abre | — | — | — | abre | — | — | — |
| `/api/contratos/[id]/relatorio-mensal` | GET | abre | — | abre | abre | abre | — | — | — |
| `/api/contratos/[id]/renovacao/recusa` | POST | abre | — | — | — | abre | — | — | — |
| `/api/contratos/cobranca` | GET | abre | — | — | — | abre | — | — | — |
| `/api/contratos/cobranca` | POST | abre | — | — | — | abre | — | — | — |
| `/api/despacho/empurrar` | GET | abre | abre | — | abre | — | — | — | — |
| `/api/despacho/empurrar` | POST | abre | abre | — | abre | — | — | — | — |
| `/api/despacho/encaixe` | GET | abre | abre | — | abre | — | — | — | — |
| `/api/despacho/encaixe` | POST | abre | abre | — | abre | — | — | — | — |
| `/api/despacho/livres` | GET | abre | abre | — | abre | — | — | — | — |
| `/api/despacho/proximo-dia` | GET | abre | abre | — | abre | — | abre | — | — |
| `/api/despacho/quem-pode` | POST | abre | abre | — | abre | — | — | — | — |
| `/api/equipamentos/[id]/mudanca` | GET | abre | abre | — | — | — | abre | — | — |
| `/api/equipamentos/[id]/trocar` | GET | abre | — | — | — | — | — | — | — |
| `/api/equipamentos/[id]/trocar` | POST | abre | — | — | — | — | — | — | — |
| `/api/financeiro/relatorios/dre-centro-custo/lancamentos` | GET | abre | — | — | — | abre | — | — | abre |
| `/api/fiscal/notas/importar` | POST | abre | — | — | — | abre | — | — | — |
| `/api/implantacao/conferencia` | PUT | abre | — | — | — | — | — | — | — |
| `/api/orcamentos/[id]/versoes` | GET | abre | — | abre | abre | abre | — | — | — |
| `/api/orcamentos/[id]/versoes` | POST | abre | — | abre | — | abre | — | — | — |
| `/api/orcamentos/[id]/versoes/[versaoId]` | POST | abre | — | abre | — | abre | — | — | — |
| `/api/orcamentos/[id]/versoes/comparar` | GET | abre | — | abre | abre | abre | — | — | — |
| `/api/ordens/[id]/aceite/ausente` | POST | abre | abre | — | abre | — | — | — | — |
| `/api/ordens/[id]/atividades/[atividadeId]/comprovante` | GET | abre | abre | — | abre | abre | — | abre | — |
| `/api/ordens/[id]/atividades/[atividadeId]/comprovante` | POST | abre | — | — | — | — | — | — | — |
| `/api/ordens/[id]/atividades/[atividadeId]/impacto` | GET | abre | abre | — | — | — | — | — | — |
| `/api/ordens/[id]/versao` | GET | abre | abre | — | abre | abre | abre | abre | — |
| `/api/pmocs/[id]/devolucao` | POST | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/[id]/devolucao` | PUT | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/[id]/locais` | GET | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/[id]/locais` | PUT | abre | abre | abre | — | — | — | — | — |
| `/api/pmocs/[id]/mes` | GET | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/[id]/mes` | POST | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/aprovacoes` | GET | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/troca-rt` | GET | abre | abre | — | — | — | — | — | — |
| `/api/pmocs/troca-rt` | POST | abre | abre | — | — | — | — | — | — |
| `/api/projetos/[id]/etapas/[etapaId]/materiais` | GET | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/etapas/[etapaId]/materiais` | POST | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/etapas/[etapaId]/repetir` | GET | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/etapas/[etapaId]/repetir` | POST | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/os/[vinculoId]/teste` | GET | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/os/[vinculoId]/teste` | POST | abre | — | — | — | — | — | — | — |
| `/api/projetos/[id]/planilhas/[planilha]/orcamento` | GET | abre | — | — | — | — | — | — | — |
| `/api/unidades/em-dobro` | GET | abre | abre | abre | — | — | — | — | — |
| `/api/unidades/em-dobro` | POST | abre | abre | abre | — | — | — | — | — |
| `/api/veiculos/[id]/visitas` | GET | abre | abre | — | abre | — | — | — | — |
| `/api/veiculos/[id]/visitas` | POST | abre | abre | — | abre | — | — | — | — |
| `/api/alertas/dispensados` | POST | abre | abre | abre | abre | abre | abre | abre | abre |
| `/api/importacao/reconhecer` | POST | abre | abre | abre | abre | abre | — | — | — |

A troca do link vencido do portal (`/api/portal/definir-senha/novo-convite`) é pública: envia o convite só ao e-mail já cadastrado.

## Telas criadas ou alteradas

- `/atividades-do-dia`
- `/calendario`
- `/clientes`
- `/clientes/[id]`
- `/clientes/[id]/editar`
- `/colaboradores`
- `/compras/pedidos/[id]`
- `/contratos`
- `/contratos/[id]`
- `/contratos/relatorio`
- `/dashboard`
- `/equipamentos`
- `/equipamentos/[id]`
- `/estoque`
- `/estoque/[produtoId]`
- `/estoque/notas`
- `/estoque/notas/[id]`
- `/financeiro`
- `/financeiro/contas-financeiras/[id]`
- `/financeiro/contas-pagar`
- `/financeiro/contas-pagar/nova`
- `/financeiro/custo-pessoal`
- `/financeiro/custo-pessoal/colaborador/[id]`
- `/financeiro/custo-pessoal/configurar-lancamento`
- `/financeiro/custo-pessoal/importar`
- `/financeiro/despesas-campo`
- `/financeiro/faturas/[id]`
- `/financeiro/importacoes`
- `/financeiro/relatorios/dre`
- `/financeiro/relatorios/dre-centro-custo`
- `/financeiro/relatorios/impostos-notas`
- `/frivo-ia`
- `/linha-do-tempo`
- `/obra/termo/[token]`
- `/ocorrencias`
- `/offline`
- `/orcamentos`
- `/orcamentos/[id]`
- `/ordens/[id]`
- `/ordens/[id]/relatorio`
- `/ordens/etapas`
- `/ordens/nova`
- `/pendencias`
- `/pmoc/aprovar` (nova)
- `/portal/dashboard`
- `/portal/definir-senha`
- `/portal/documentos`
- `/portal/documentos/local/[id]` (nova)
- `/portal/locais` (nova)
- `/projetos`
- `/projetos/[id]`
- `/qr/[token]`
- `/relatorio/aceite/[token]`
- `/relatorios`
- `/veiculos`
- `/veiculos/[id]/editar`
- `/veiculos/qrcode`

## Rotas alteradas

- `/api/admissoes/config`
- `/api/alertas`
- `/api/arts/config`
- `/api/atividades/export`
- `/api/atividades/lote`
- `/api/cadastros-perfis/fornecedor/[id]`
- `/api/cadastros/[entidade]/[id]/clientes`
- `/api/cadastros/[entidade]/[id]/contratos`
- `/api/categorias-financeiras/plano/[id]`
- `/api/checklist-diario/config`
- `/api/checklists`
- `/api/checklists/[id]`
- `/api/clientes`
- `/api/clientes/[id]`
- `/api/clientes/[id]/alteracoes`
- `/api/clientes/[id]/contatos/[contatoId]`
- `/api/clientes/[id]/contatos/[contatoId]/acesso-portal`
- `/api/clientes/[id]/contatos/[contatoId]/acesso-portal/bloqueio`
- `/api/clientes/[id]/contatos/[contatoId]/acesso-portal/convite`
- `/api/clientes/[id]/portal-acessos`
- `/api/clientes/[id]/resumo`
- `/api/cnpj/[cnpj]`
- `/api/comissoes`
- `/api/compras/recorrentes/[id]`
- `/api/configuracoes`
- `/api/configuracoes/agenda/fila`
- `/api/configuracoes/cobrancas`
- `/api/configuracoes/envio-relatorio`
- `/api/configuracoes/faturar-mes`
- `/api/configuracoes/horario-comercial`
- `/api/configuracoes/impressao-os`
- `/api/configuracoes/ocorrencias`
- `/api/configuracoes/preco-custo`
- `/api/configuracoes/qr-code`
- `/api/configuracoes/regua-cobranca`
- `/api/configuracoes/retornos`
- `/api/configuracoes/whatsapp/preferencias`
- `/api/contas-pagar`
- `/api/contas-pagar/[id]`
- `/api/contas-pagar/importacoes/[id]/anexar`
- `/api/contas-pagar/ler-documento`
- `/api/contas-receber/[id]`
- `/api/contas-receber/[id]/boleto`
- `/api/contas-receber/exportar`
- `/api/contas-receber/ler-documento`
- `/api/contratos`
- `/api/cron/assinaturas`
- `/api/desempenho/configuracao`
- `/api/despesas-campo`
- `/api/despesas-campo/[id]/aprovar`
- `/api/despesas-campo/[id]/foto`
- `/api/despesas-campo/[id]/previa`
- `/api/despesas-campo/[id]/recusar`
- `/api/despesas-campo/lote`
- `/api/despesas-campo/politica`
- `/api/email/config`
- `/api/email/processar-lembretes`
- `/api/empresa`
- `/api/equipamentos`
- `/api/equipamentos/[id]`
- `/api/equipamentos/em-quantidade`
- `/api/estoque/contagens/[id]/itens`
- `/api/estoque/contagens/planilha`
- `/api/financeiro/conciliacao/preferencias`
- `/api/financeiro/relatorios/dre-centro-custo`
- `/api/financeiro/relatorios/dre/configuracao`
- `/api/financeiro/relatorios/sugestao`
- `/api/fiscal/notas`
- `/api/fiscal/reconciliar`
- `/api/fiscal/regra-retencao`
- `/api/folha/colaboradores/[id]`
- `/api/folha/financeiro/configuracao`
- `/api/ia/acoes`
- `/api/ia/chat`
- `/api/importacao/[entidade]`
- `/api/importacao/fotos-equipamentos`
- `/api/importacao/lancamentos`
- `/api/integracoes/bancos/[banco]`
- `/api/integracoes/bancos/itau/certificado`
- `/api/linha-do-tempo/mover`
- `/api/medicoes/[id]/acao`
- `/api/medicoes/[id]/boleto`
- `/api/medicoes/[id]/retencoes`
- `/api/notificacoes`
- `/api/orcamentos`
- `/api/orcamentos/[id]`
- `/api/orcamentos/[id]/gerar-contrato`
- `/api/orcamentos/descricao-ia`
- `/api/orcamentos/destinatario`
- `/api/ordens`
- `/api/ordens/[id]`
- `/api/ordens/[id]/atividades/[atividadeId]`
- `/api/ordens/[id]/descricao-ia`
- `/api/ordens/[id]/despesas-campo`
- `/api/ordens/[id]/garantia`
- `/api/ordens/[id]/resumo`
- `/api/ordens/[id]/vinculos`
- `/api/pmocs/[id]`
- `/api/pmocs/[id]/aprovacao`
- `/api/pmocs/[id]/documento`
- `/api/pmocs/[id]/enviar`
- `/api/pmocs/[id]/relatorio-mensal`
- `/api/pmocs/configuracao`
- `/api/portal/chamados/[id]/video`
- `/api/portal/contratos/[id]/relatorio-mensal`
- `/api/portal/pmocs/[id]/documento`
- `/api/portal/pmocs/[id]/relatorio-mensal`
- `/api/portal/reclamacoes`
- `/api/portal/senha`
- `/api/projetos/[id]/entrega/startup`
- `/api/projetos/[id]/planilhas/[planilha]`
- `/api/publico/orcamentos/[token]`
- `/api/publico/orcamentos/[token]/ajuste`
- `/api/relatorios/operacional`
- `/api/tecnico/atividades/[atividadeId]`
- `/api/tecnico/atividades/[atividadeId]/antes-de-comecar`
- `/api/tecnico/atividades/[atividadeId]/contar`
- `/api/tecnico/atividades/[atividadeId]/resumo-conclusao`
- `/api/tipos-equipamento/[id]/checklist/modelos`
- `/api/unidades/[id]`
- `/relatorio/pmoc/[token]`
- `/relatorio/pmoc/[token]/[mes]`

## Arquivos, links e avisos

- PDF e planilha: relatório mensal do contrato, documento e relatório do PMOC, relatório da OS, termo da obra, DRE por centro de custo, relação de contas, folha e tabela dos relatórios.
- Links públicos: orçamento, aceite do relatório, termo da obra, QR Code e PMOC do plano ou de um local. O link de um local não abre outro local nem outro plano.
- Avisos do sino e pendências: seguem a permissão do assunto; o "dispensar" vale só para o usuário da sessão.
- Frivo IA, ferramentas novas: visitas, material das visitas, estoque baixo, compras, contratos, retornos previstos, avisos de veículos, preço de serviço, saldo dos bancos, baixas, gastos por categoria, resultado do mês, margem, resultado da obra, vendas, situação dos orçamentos, a faturar, notas fiscais, comissões e desempenho da equipe.

## Para decidir

- `/api/cadastros-perfis/parecidos` aceita o Técnico: pela regra de hoje, quem edita ordens de serviço vê fornecedores. Recomendação: manter.
- `clientes/pendencias` conta contas em aberto para quem pode excluir clientes sem ver o Financeiro. Só a quantidade aparece, sem valor. Recomendação: manter, porque evita inativar quem deve.
