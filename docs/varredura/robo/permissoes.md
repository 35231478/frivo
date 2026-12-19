# Robô de permissões: a matriz

Rodada **completo** de 2026-12-18 22:45 (UTC), 2 min. Gerado por `tests/robo/permissoes.mjs`: não editar à mão (as decisões ficam em `tests/robo/permissoes-relatorio.mjs` › SEG_CONHECIDOS).

## Resumo

- 96 permissões conferidas, 81 verificações.
- **2 achados**, 1 de severidade Alta (falha de permissão no servidor).
- 1 já registrados na varredura de segurança (apontam o SEG).
- Como ler a matriz: `ok` passou; `—` não se aplica (a permissão não tem menu, botão ou rota de API própria); `PERM-xx` é o achado.

## Achados

| Código | Severidade | Suíte | Verificação | O que aconteceu | Arquivo |
|---|---|---|---|---|---|
| SEG-10 | Alta | permissao | valores ocultos | orcamentos.verCusto: GET /api/produtos: [0].margemVenda=60, [1].margemVenda=60 para quem não pode ver custo |  |
| PERM-01 | Média | permissao | botão | ordens.editar: "Editar a OS-n" aparece em /ordens/[id] para quem não pode editar |  |

## Matriz: permissão × verificação

| Permissão | Menu | URL direta | Botão | API sem (403) | API com | Valores |
|---|---|---|---|---|---|---|
| Ordens de serviço › Visualizar (`ordens.visualizar`) | ok | ok | — | ok (48) | ok | — |
| Ordens de serviço › Criar (`ordens.criar`) | — | — | ok | ok (4) | ok | — |
| Ordens de serviço › Editar (`ordens.editar`) | — | — | PERM-01 | ok (44) | ok | — |
| Ordens de serviço › Concluir (`ordens.concluir`) | — | — | — | ok (1) | — | — |
| Ordens de serviço › Excluir (`ordens.excluir`) | — | — | — | ok (3) | ok | — |
| Ordens de serviço › Liberar sem pedido do cliente (`ordens.liberarSemPedido`) | — | — | — | — | — | — |
| Ordens de serviço › Enviar relatório ao cliente (`ordens.enviarRelatorio`) | — | — | — | — | — | — |
| Ordens de serviço › Conferir materiais do campo (`ordens.conferirMateriais`) | — | — | — | ok (2) | ok | — |
| Ordens de serviço › Concluir sem as fotos mínimas (`ordens.concluirSemFotos`) | — | — | — | — | — | — |
| Conversas › Visualizar (`conversas.visualizar`) | — | — | — | — | — | — |
| Conversas › Enviar ao cliente (`conversas.enviar`) | — | — | — | — | — | — |
| Clientes › Visualizar (`clientes.visualizar`) | ok | ok | — | ok (7) | ok | — |
| Clientes › Criar (`clientes.criar`) | — | — | ok | ok (1) | — | — |
| Clientes › Editar (`clientes.editar`) | — | — | ok | ok (12) | ok | — |
| Clientes › Excluir (`clientes.excluir`) | — | — | — | ok (2) | ok | — |
| Equipamentos › Visualizar (`equipamentos.visualizar`) | ok | ok | — | ok (7) | ok | — |
| Equipamentos › Criar (`equipamentos.criar`) | — | — | ok | ok (3) | — | — |
| Equipamentos › Editar (`equipamentos.editar`) | — | — | ok | ok (6) | — | — |
| Equipamentos › Excluir (`equipamentos.excluir`) | — | — | — | ok (2) | ok | — |
| PMOC › Visualizar (`pmoc.visualizar`) | — (fora do menu) | ok | — | ok (16) | ok | — |
| PMOC › Criar (`pmoc.criar`) | — | — | ok | ok (6) | ok | — |
| PMOC › Editar (`pmoc.editar`) | — | — | ok | ok (24) | ok | — |
| PMOC › Excluir (`pmoc.excluir`) | — | — | — | ok (3) | ok | — |
| Pendências técnicas › Tratar equipamento parado (`ocorrencias.tratarParado`) | — | — | — | — | — | — |
| Pendências técnicas › Tratar equipamento em atenção (`ocorrencias.tratarAtencao`) | — | — | — | — | — | — |
| Pendências técnicas › Tratar reclamação do cliente (`ocorrencias.tratarReclamacao`) | — | — | — | — | — | — |
| Pendências técnicas › Tratar impedimento em campo (`ocorrencias.tratarImpedimento`) | — | — | — | — | — | — |
| Retorno programado › Visualizar (`retornos.visualizar`) | — (fora do menu) | ok | — | ok (1) | ok | — |
| Retorno programado › Gerenciar (`retornos.gerenciar`) | — | — | — | ok (7) | ok | — |
| Obras › Visualizar (`projetos.visualizar`) | — (fora do menu) | ok | — | ok (19) | ok | — |
| Obras › Criar (`projetos.criar`) | — | — | ok | ok (1) | — | — |
| Obras › Editar (`projetos.editar`) | — | — | — | ok (41) | ok | — |
| Obras › Excluir (`projetos.excluir`) | — | — | — | ok (2) | ok | — |
| Obras › Ver custo e margem (`projetos.verCusto`) | — | — | — | — | — | ok (27 GET) |
| Obras › Medições (`projetos.medicoes`) | — | — | — | ok (12) | — | — |
| Agenda › Visualizar (`calendario.visualizar`) | ok | ok | — | — | — | — |
| QR Codes › Visualizar (`qrcodes.visualizar`) | — (fora do menu) | ok | — | — | — | — |
| QR Codes › Gerenciar (`qrcodes.gerenciar`) | — | — | — | ok (2) | — | — |
| Estoque › Visualizar (`estoque.visualizar`) | ok | ok | — | ok (3) | ok | — |
| Estoque › Gerenciar (`estoque.gerenciar`) | — | — | — | ok (9) | ok | — |
| Estoque › Separar material (`estoque.separar`) | — | — | — | ok (7) | ok | — |
| Estoque › Contar estoque (`estoque.contar`) | — | — | — | — | — | — |
| Estoque › Aprovar contagem (`estoque.aprovarContagem`) | — | — | — | — | — | — |
| Compras › Visualizar (`compras.visualizar`) | — (fora do menu) | — (sem tela) | — | — | — | — |
| Compras › Gerenciar (`compras.gerenciar`) | — | — | — | ok (3) | ok | — |
| Orçamentos › Visualizar (`orcamentos.visualizar`) | ok | ok | — | ok (8) | ok | — |
| Orçamentos › Criar (`orcamentos.criar`) | — | — | ok | ok (4) | ok | — |
| Orçamentos › Editar (`orcamentos.editar`) | — | — | — | ok (13) | — | — |
| Orçamentos › Aprovar (`orcamentos.aprovar`) | — | — | — | ok (1) | — | — |
| Orçamentos › Excluir (`orcamentos.excluir`) | — | — | — | ok (2) | ok | — |
| Orçamentos › Ver custo e margem (`orcamentos.verCusto`) | — | — | — | — | — | SEG-10 |
| Orçamentos › Alterar preço de tabela (`orcamentos.alterarPrecoTabela`) | — | — | — | — | — | — |
| Orçamentos › Trocar vendedor (`orcamentos.trocarVendedor`) | — | — | — | ok (2) | — | — |
| Contratos › Visualizar (`contratos.visualizar`) | ok | ok | — | ok (4) | ok | — |
| Contratos › Criar (`contratos.criar`) | — | — | ok | ok (3) | ok | — |
| Contratos › Editar (`contratos.editar`) | — | — | ok | ok (7) | ok | — |
| Contratos › Excluir (`contratos.excluir`) | — | — | — | — | — | — |
| Atendimento pelo WhatsApp › Atender (sem dono e as suas) (`atendimento.atender`) | — | — | — | — | — | — |
| Atendimento pelo WhatsApp › Ver todas as conversas (`atendimento.verTodas`) | — | — | — | — | — | — |
| Atendimento pelo WhatsApp › Gerenciar (`atendimento.gerenciar`) | — | — | — | ok (12) | ok | — |
| Documentos da empresa › Visualizar (`documentosEmpresa.visualizar`) | ok | ok | — | ok (3) | ok | — |
| Documentos da empresa › Criar (`documentosEmpresa.criar`) | — | — | ok | ok (1) | — | — |
| Documentos da empresa › Editar (`documentosEmpresa.editar`) | — | — | — | ok (2) | — | — |
| Documentos da empresa › Excluir (`documentosEmpresa.excluir`) | — | — | — | ok (1) | — | — |
| Licitações › Visualizar (`licitacao.visualizar`) | — (fora do menu) | ok | — | ok (4) | ok | — |
| Licitações › Criar (`licitacao.criar`) | — | — | ok | ok (1) | — | — |
| Licitações › Editar (`licitacao.editar`) | — | — | — | ok (6) | — | — |
| Licitações › Excluir (`licitacao.excluir`) | — | — | — | ok (1) | — | — |
| Financeiro › Visualizar (`financeiro.visualizar`) | ok | ok | — | ok (15) | ok | — |
| Financeiro › Medições (`financeiro.medicoes`) | — | — | — | ok (19) | ok | — |
| Financeiro › Contas a receber (`financeiro.contasReceber`) | — | — | — | ok (24) | ok | — |
| Financeiro › Fluxo de caixa (`financeiro.fluxoCaixa`) | — | — | — | ok (49) | ok | — |
| Financeiro › Custo de pessoal (`financeiro.folha`) | — | — | — | ok (11) | ok | — |
| Financeiro › Fiscal (NFS-e) (`financeiro.fiscal`) | — | — | — | ok (14) | ok | — |
| Financeiro › Perdas (marcar/reverter) (`financeiro.perdas`) | — | — | — | ok (4) | — | — |
| Financeiro › Antecipar reembolso (`financeiro.anteciparReembolso`) | — | — | — | ok (1) | — | — |
| Financeiro › Mudar multa e juros do boleto (`financeiro.encargosBoleto`) | — | — | — | — | — | — |
| Equipes / Colaboradores › Visualizar (`equipes.visualizar`) | ok | ok | — | ok (2) | ok | — |
| Equipes / Colaboradores › Gerenciar (`equipes.gerenciar`) | — | — | — | ok (17) | ok | — |
| Equipes / Colaboradores › Excluir (`equipes.excluir`) | — | — | — | ok (6) | ok | — |
| Veículos › Visualizar (`veiculos.visualizar`) | ok | ok | — | ok (6) | ok | — |
| Veículos › Checklist (`veiculos.checklist`) | — | — | — | ok (1) | — | — |
| Veículos › Gerenciar (`veiculos.gerenciar`) | — | — | — | ok (11) | — | — |
| Veículos › Excluir (`veiculos.excluir`) | — | — | — | ok (3) | ok | — |
| Desempenho › Visualizar (`desempenho.visualizar`) | — (fora do menu) | ok | — | ok (4) | ok | — |
| Desempenho › Revisar penalidades (`desempenho.revisar`) | — | — | — | ok (5) | ok | — |
| Desempenho › Gerenciar (`desempenho.gerenciar`) | — | — | — | ok (29) | ok | — |
| Admissão digital › Gerenciar (`admissao.gerenciar`) | — | — | — | — | — | — |
| Documentos do colaborador › Criar (`documentos.criar`) | — | — | — | — | — | — |
| Documentos do colaborador › Gerenciar (`documentos.gerenciar`) | — | — | — | — | — | — |
| Documentos do colaborador › Advertência e suspensão (`documentos.disciplinar`) | — | — | — | — | — | — |
| Documentos do colaborador › Enviar ao cliente (`documentos.enviar`) | — | — | — | — | — | — |
| Configurações › Visualizar (`configuracoes.visualizar`) | — | — (a página se guarda item a item) | — | ok (19) | ok | — |
| Configurações › Gerenciar (`configuracoes.gerenciar`) | — | — (a página se guarda item a item) | — | ok (52) | ok | — |
| Relatórios › Visualizar (`relatorios.visualizar`) | — | — | — | — | — | — |
| Relatórios › Exportar (`relatorios.exportar`) | — | — | — | ok (1) | ok | — |

## Multiempresa, portal, app do técnico e sem login

- ok · sem-login › API recusa sem login: 1049 chamadas
- ok · multiempresa › registros da empresa B: 314 de 314 recusados
- ok · tecnico › OS de outro técnico: GET /api/tecnico/atividades/[atividade] → 403
- ok · tecnico › OS de outro técnico: GET /api/ordens/[os] → 403
- ok · tecnico › OS de outro técnico: GET /api/ordens/[os]/anexos → 405
- ok · tecnico › sincronização: atividade alheia recusada (200: {"resultados":[{"id":"742fd2b1-367f-4ebf-9d55-31949a5e22bb","ok":false,"status":)
- ok · portal › contato de local: 14 GET e 6 telas sem o outro local
- ok · portal › administrador do cliente: 14 GET e 6 telas sem outro cliente
- ok · portal › bloqueio: caiu na hora: tela 307, API 401

## Para revisar: GET que devolve dados só com o login

Quem não tem permissão nenhuma recebe dados nestas rotas. Não é achado sozinho: muitas são de todos (perfil, preferências, avisos). As sessões caçadoras conferem se o dado deveria pedir permissão.

- `GET /api/alertas (só login)`
- `GET /api/busca (só login)`
- `GET /api/cargos (só login)`
- `GET /api/categorias-financeiras/padrao (só login)`
- `GET /api/categorias-financeiras/plano (só login)`
- `GET /api/categorias-financeiras (só login)`
- `GET /api/configuracoes/qr-code (só login)`
- `GET /api/configuracoes (só login)`
- `GET /api/empresa (só login)`
- `GET /api/fiscal/apoio-servico (só login)`
- `GET /api/ia/chat (só login)`
- `GET /api/municipios (só login)`
- `GET /api/pedidos-cliente/alvos (só login)`
- `GET /api/perfil/comissoes (só login)`
- `GET /api/produtos (só login)`
- `GET /api/push/chave (só login)`
- `GET /api/servicos (só login)`
- `GET /api/tecnico/desempenho (só login)`
- `GET /api/tipos-equipamento (só login)`
- `GET /api/tipos-os (só login)`
- `GET /api/tipos-problema (só login)`

## Para revisar: 200 para registro de outra empresa

A rota não mostra nada da outra empresa (por isso não é achado de permissão), mas responde 200 em vez de 404.

- `GET /api/ordens/[id]/atividades/[atividadeId]/proxima-manutencao: 200 para registro de outra empresa (sem dado dela; devia ser 404)`
- `GET /api/ordens/[id]/compartilhar: 200 para registro de outra empresa (sem dado dela; devia ser 404)`
- `GET /api/ordens/[id]/conferencia-materiais: 200 para registro de outra empresa (sem dado dela; devia ser 404)`
- `GET /api/ordens/[id]/equipamentos-removidos: 200 para registro de outra empresa (sem dado dela; devia ser 404)`
- `GET /api/ordens/[id]/vinculos: 200 para registro de outra empresa (sem dado dela; devia ser 404)`

