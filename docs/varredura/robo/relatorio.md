# Robô de varredura — relatório

Gerado pelo robô (`tests/robo`, modo **completo**) em 2026-12-18 22:29 UTC, no commit `e2becb73a`, em 48 min. Não edite à mão: rode o robô de novo (README em `tests/robo/README.md`).
Os prints de cada achado ficam no artefato `robo-varredura` do GitHub Actions (pasta `prints/`), não no repositório.

## Resumo

- Rotas descobertas: 237 (178 fixas, 59 com registro); visitadas: 223; sem cobertura: 14.
- Telas abertas: 804; cliques: 3080; escritas bloqueadas na exploração: 495.
- Achados: 63 (76 ocorrências), mais 3 aceitos na lista de exceções.

| Tipo | Gravidade | Achados |
|---|---|---|
| Erro de servidor | grave | 2 |
| Diferença entre servidor e navegador (hidratação do React) | media | 35 |
| Requisição com 4xx/5xx inesperado | media | 2 |
| Erro no console | media | 2 |
| Botão que não faz nada | leve | 14 |
| Texto cortado no topo | leve | 8 |

| Perfil | Telas em 1440 | Telas em 390 | Cliques | Observação |
|---|---|---|---|---|
| Administrador | 170 | 170 | 2397 |  |
| Financeiro | 170 | 148 | 464 |  |
| Técnico (app) | 1 | 1 | 0 | a sessão caiu em /tecnico |
| Portal: contato administrador | 15 | 15 | 73 |  |
| Portal: contato de um local | 15 | 15 | 69 |  |
| Visitante (sem login) | 42 | 42 | 77 |  |

Outras suítes do robô, no mesmo relatório (cada achado com código fixo PERM-xx ou ROBO-xx): [permissões](permissoes.md), [fluxos de ponta a ponta](fluxos.md), [empresa nova do zero](empresa-nova.md), [PDFs, exportações e importações](pdfs.md), [rotinas](rotinas.md), [e-mails](emails.md), [dados extremos](extremos.md), [desempenho](desempenho.md), [acessibilidade](acessibilidade.md) e [celular de verdade (Safari)](webkit.md).

## Achados por módulo e tela

Cada linha é um achado; "Onde" diz em quais perfis e larguras ele apareceu. Gravidade: grave (a tela não funciona), média (algo falha por trás), leve (acabamento).

### calculadora

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/calculadora` | Botão que não faz nada (leve) | Quarto [button] | publico 1440 | prints/0046-publico-1440-calculadora-Quarto.png |

### calendario

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/calendario` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0001-admin-1440-calendario.png |

### colaboradores

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/colaboradores` | Botão que não faz nada (leve) | Lista [button] | admin 1440 | prints/0002-admin-1440-colaboradores-Lista.png |

### configuracoes

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0004-admin-1440-configuracoes.png |

### configuracoes/admissao

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/admissao` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0005-admin-1440-configuracoes_admissao.png |

### configuracoes/cargos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/cargos` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0006-admin-1440-configuracoes_cargos.png |

### configuracoes/categorias-produto

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/categorias-produto` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0008-admin-1440-configuracoes_categorias-produto.png |

### configuracoes/email

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/email` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0016-admin-1440-configuracoes_email.png |
| `/configuracoes/email/templates` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0018-admin-1440-configuracoes_email_templates.png |

### configuracoes/financeiro

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/financeiro/categorias` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | admin 1440 | prints/0020-admin-1440-configuracoes_financeiro_categorias.png |
| `/configuracoes/financeiro/centros-custo` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0022-admin-1440-configuracoes_financeiro_centros-custo.png |

### configuracoes/formularios-por-tipo

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/formularios-por-tipo` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0032-admin-1440-configuracoes_formularios-por-tipo.png |

### configuracoes/horario-comercial

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/horario-comercial` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0033-admin-1440-configuracoes_horario-comercial.png |

### configuracoes/produtos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/produtos` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0058-admin-1440-configuracoes_produtos.png |

### configuracoes/servicos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/servicos` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0069-admin-1440-configuracoes_servicos.png |

### configuracoes/tipos-os

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/configuracoes/tipos-os` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0070-admin-1440-configuracoes_tipos-os.png |

### desempenho

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/desempenho/colaborador/[id]` (/desempenho/colaborador/cmxkucdtc000i7dram26cr32i) | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | admin 390 | prints/0055-admin-390-desempenho_colaborador_cmxkucdtc000i7dram26cr32i.png |

### equipamentos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/equipamentos/[id]/editar` (/equipamentos/cmxkuce5j00dq7dra1m7gli9a/editar) | Botão que não faz nada (leve) | Identificação [button] | admin 1440 | prints/0025-admin-1440-equipamentos_cmxkuce5j00dq7dra1m7gli9a_editar-Identifica_o.png |

### equipes

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/equipes` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por div.absolute.inset-0.bg-ink\/40 | admin 1440 | prints/0003-admin-1440-equipes.png |
| `/equipes` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por p.text-sm.text-ink-muted.flex "Montar equipes" | admin 390 | prints/0050-admin-390-equipes.png |
| `/equipes/app-colaborador` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | financeiro 1440 | prints/0036-financeiro-1440-equipes_app-colaborador.png |
| `/equipes/montador` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por div.absolute.inset-0.bg-ink\/40 | admin 1440 | prints/0007-admin-1440-equipes_montador.png |
| `/equipes/montador` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por p.text-sm.text-ink-muted.flex "Montar equipes" | admin 390 | prints/0051-admin-390-equipes_montador.png |
| `/equipes/novo` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por div.absolute.inset-0.bg-ink\/40 | admin 1440 | prints/0012-admin-1440-equipes_novo.png |
| `/equipes/novo` | Texto cortado no topo (leve) | h1.page-title.truncate "Colaboradores" coberto por p.text-sm.text-ink-muted.flex "Montar equipes" | admin 390 | prints/0052-admin-390-equipes_novo.png |

### estoque

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/estoque` | Botão que não faz nada (leve) | PRODUTO [th] | admin 1440 | prints/0071-admin-1440-estoque-PRODUTO.png |
| `/estoque/notas` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | admin 1440 | prints/0072-admin-1440-estoque_notas.png |

### financeiro/categorias

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/categorias` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | financeiro 1440 | prints/0039-financeiro-1440-financeiro_categorias.png |

### financeiro/competencia

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/competencia` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0009-admin-1440-financeiro_competencia.png |

### financeiro/contas-bancarias

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/contas-bancarias` | Botão que não faz nada (leve) | BANCO [th] | admin 1440, financeiro 1440 | prints/0010-admin-1440-financeiro_contas-bancarias-BANCO.png |
| `/financeiro/contas-bancarias` | Botão que não faz nada (leve) | NOME DA CONTA [th] | admin 1440, financeiro 1440 | prints/0011-admin-1440-financeiro_contas-bancarias-NOME_DA_CONTA.png |

### financeiro/contas-financeiras

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/contas-financeiras` | Botão que não faz nada (leve) | BANCO [th] | financeiro 1440 | prints/0044-financeiro-1440-financeiro_contas-financeiras-BANCO.png |
| `/financeiro/contas-financeiras/[id]` (/financeiro/contas-financeiras/cmxkucfz103tl7draznlqxvyk) | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | financeiro 1440 | prints/0067-financeiro-1440-financeiro_contas-financeiras_cmxkucfz103tl7draznlqxvyk.png |
| `/financeiro/contas-financeiras/[id]` (/financeiro/contas-financeiras/cmxkucfz103tl7draznlqxvyk) | Botão que não faz nada (leve) | Mais filtros › Baixa [menuitem] | financeiro 1440 |  |

### financeiro/contas-pagar

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/contas-pagar` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0013-admin-1440-financeiro_contas-pagar.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0031-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Botão que não faz nada (leve) | Esconder o detalhe dos valores [button] | admin 1440, financeiro 1440 | prints/0026-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d-Esconder_o.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Botão que não faz nada (leve) | Abrir Observações [button] | admin 1440, financeiro 1440 | prints/0027-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d-Abrir_Obse.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Botão que não faz nada (leve) | Abrir Anexos [button] | admin 1440, financeiro 1440 | prints/0028-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d-Abrir_Anex.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Botão que não faz nada (leve) | Abrir Informações de categoria e centro de custo [button] | admin 1440, financeiro 1440 | prints/0029-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d-Abrir_Info.png |
| `/financeiro/contas-pagar/[id]` (/financeiro/contas-pagar/cmxkucg73041b7draux1wf39d) | Botão que não faz nada (leve) | Abrir Histórico [button] | admin 1440, financeiro 1440 | prints/0030-admin-1440-financeiro_contas-pagar_cmxkucg73041b7draux1wf39d-Abrir_Hist.png |
| `/financeiro/contas-pagar/nova` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | admin 1440 | prints/0038-admin-1440-financeiro_contas-pagar_nova-cadastro.png |

### financeiro/contas-receber

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/contas-receber` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440, financeiro 1440 | prints/0017-admin-1440-financeiro_contas-receber.png |
| `/financeiro/contas-receber/nova` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | admin 1440 | prints/0019-admin-1440-financeiro_contas-receber_nova.png |

### financeiro/despesas-campo

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/despesas-campo` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440, financeiro 1440 | prints/0021-admin-1440-financeiro_despesas-campo.png |

### financeiro/extrato

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/extrato` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | financeiro 1440 | prints/0053-financeiro-1440-financeiro_extrato.png |

### financeiro/faturamento-contratos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/faturamento-contratos` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | financeiro 1440 | prints/0054-financeiro-1440-financeiro_faturamento-contratos.png |

### financeiro/fiscal

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/fiscal` | Requisição com 4xx/5xx inesperado (media) | GET /api/fiscal/municipio → 404 (depois de um clique) | admin 1440, financeiro 1440 | prints/0023-admin-1440-financeiro_fiscal.png |
| `/financeiro/fiscal` | Erro no console (media) | Failed to load resource: the server responded with a status of 404 (Not Found) (depois de um clique) | admin 1440, financeiro 1440 | prints/0023-admin-1440-financeiro_fiscal.png |

### financeiro/fornecedores

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/financeiro/fornecedores` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0024-admin-1440-financeiro_fornecedores.png |

### linha-do-tempo

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/linha-do-tempo` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0073-admin-1440-linha-do-tempo.png |

### orcamentos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/orcamentos/[id]/editar` (/orcamentos/lead-demo-1/editar) | Texto cortado no topo (leve) | h1.font-display.text-2xl.font-bold "Editar ORC-LD-1" começa 944px acima da tela | admin 1440, financeiro 1440 | prints/0034-admin-1440-orcamentos_lead-demo-1_editar.png |
| `/orcamentos/[id]/editar` (/orcamentos/lead-demo-1/editar) | Texto cortado no topo (leve) | h1.font-display.text-2xl.font-bold "Editar ORC-LD-1" começa 1276px acima da tela | admin 390 | prints/0056-admin-390-orcamentos_lead-demo-1_editar.png |

### perfis-acesso

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/perfis-acesso` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) (depois de um clique) | admin 1440 | prints/0035-admin-1440-perfis-acesso.png |

### pmoc

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/pmoc` | Botão que não faz nada (leve) | NOME [th] | admin 1440 | prints/0015-admin-1440-pmoc-NOME.png |
| `/pmoc/novo` | Requisição com 4xx/5xx inesperado (media) | POST /api/arts → 400 | admin 1440 | prints/0040-admin-1440-pmoc_novo-cadastro.png |
| `/pmoc/novo` | Erro no console (media) | Failed to load resource: the server responded with a status of 400 (Bad Request) | admin 1440 | prints/0040-admin-1440-pmoc_novo-cadastro.png |

### portal

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/portal/documentos` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | portal-local 1440 | prints/0045-portal-local-1440-portal_documentos.png |
| `/portal/financeiro` | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | portal-local 390 | prints/0065-portal-local-390-portal_financeiro.png |

### relatorio

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/relatorio/aceite/[token]` (/relatorio/aceite/BDKk7z5Y5XQrGeeuxqUFlPR9nJBDBS8D) | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | publico 1440 | prints/0048-publico-1440-relatorio_aceite_BDKk7z5Y5XQrGeeuxqUFlPR9nJBDBS8D.png |
| `/relatorio/os/[token]/imprimir` (/relatorio/os/30b2df1c-8b4a-4e6b-b6f3-9fa7b50e1f42/imprimir) | Diferença entre servidor e navegador (hidratação do React) (media) | React #418 (HTML) | publico 390 | prints/0066-publico-390-relatorio_os_30b2df1c-8b4a-4e6b-b6f3-9fa7b50e1f42_imprimir.png |

### tecnico

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/tecnico` | Erro de servidor (grave) | a sessão caiu: /tecnico levou ao login | tecnico 1440, tecnico 390 | prints/0041-tecnico-1440-tecnico.png |

### veiculos

| Tela | Achado | Detalhe | Onde | Print |
|---|---|---|---|---|
| `/veiculos/novo` | Erro de servidor (grave) | a tela não abriu: page.goto: Navigation to "http://localhost:3399/veiculos/novo" is interrupted by another navigation to "http://localhost:3399/sem-permissao?de=%2Fveiculos%2Fchecklist" | financeiro 1440 | prints/0037-financeiro-1440-veiculos_novo.png |

## Cadastros (novo, vazio, salvar, lista, editar, excluir)

| Rota | Abriu | Validou vazio | Salvou | Na lista | Editou | Excluiu | Parou em |
|---|---|---|---|---|---|---|---|
| `/clientes/novo` | sim | sim | sim | sim | sim | sim |  |
| `/colaboradores/novo` | sim | sim | sim | sim | sim | sim |  |
| `/compras/pedidos/novo` | sim | — | — | — | — | — | sem botão de salvar |
| `/contratos/novo` | sim | sim | — | — | — | — | salvar: Data de início é obrigatória |
| `/documentacao-equipe/novo` | sim | — | — | — | — | — | sem botão de salvar |
| `/equipamentos/novo` | sim | sim | — | — | — | — | salvar: Preencha marca, modelo e tipo de equipamento. |
| `/equipes/novo` | — | — | — | — | — | — | abrir: redirecionou para /colaboradores |
| `/financeiro/contas-pagar/nova` | sim | sim | sim | sim | sim | — | excluir: sem botão de excluir ou inativar |
| `/financeiro/contas-receber/nova` | — | — | — | — | — | — | salvar gera cobrança/boleto (fora do robô) |
| `/financeiro/faturas/nova` | — | — | — | — | — | — | salvar gera cobrança/boleto (fora do robô) |
| `/orcamentos/novo` | sim | sim | — | — | — | — | salvar: Adicione ao menos um serviço ou produto. \| Nenhum item encontrado.Criar “Robô varredura tjb0fg” |
| `/ordens/nova` | sim | — | — | — | — | — | sem botão de salvar |
| `/pmoc/novo` | sim | sim | — | — | — | — | salvar: Informe o número da ART. |
| `/tecnicos/novo` | — | — | — | — | — | — | abrir: redirecionou para /colaboradores/novo |
| `/veiculos/novo` | sim | sim | — | — | — | — | salvar: não saiu da tela nem confirmou |

"Parou em" sem achado é limite do preenchimento genérico do robô (campo que ele não sabe preencher), não erro do sistema: confira à mão antes de abrir correção.

## Rotas sem cobertura

Rotas que a varredura não abriu: com registro (`[id]`, `[token]`) que nenhum link das telas levou, ou fora do alcance dos perfis.

- `/estoque/contagens/[id]` — nenhuma tela levou a um registro deste tipo
- `/estoque/contagens/[id]/contar` — nenhuma tela levou a um registro deste tipo
- `/estoque/devolucao/[osId]` — nenhuma tela levou a um registro deste tipo
- `/estoque/separacao/[osId]` — nenhuma tela levou a um registro deste tipo
- `/financeiro/contas-financeiras/[id]/editar` — nenhuma tela levou a um registro deste tipo
- `/financeiro/contas-pagar/[id]/editar` — nenhuma tela levou a um registro deste tipo
- `/financeiro/contas-receber/[id]/recibo` — nenhuma tela levou a um registro deste tipo
- `/financeiro/faturas/[id]/editar` — nenhuma tela levou a um registro deste tipo
- `/ordens/[id]/atividades/[atividadeId]/executar` — nenhuma tela levou a um registro deste tipo
- `/portal/[...naoExiste]` — rota de captura (qualquer caminho): coberta pelo 404
- `/portal/obras/[id]` — nenhuma tela levou a um registro deste tipo
- `/projetos/[id]` — nenhuma tela levou a um registro deste tipo
- `/relatorio/atividade/[id]` — nenhuma tela levou a um registro deste tipo
- `/tecnicos/[id]/editar` — nenhuma tela levou a um registro deste tipo

## Rede de fora bloqueada

O robô bloqueia toda chamada para fora (servidor e navegador). Estes são os destinos que o sistema TENTOU durante a varredura (nenhum saiu):

- Servidor: nenhum
- Navegador: a.tile.openstreetmap.org, b.tile.openstreetmap.org, c.tile.openstreetmap.org, nominatim.openstreetmap.org, wa.me

## Aceitos (lista de exceções)

| Tela | Achado | Detalhe | Motivo |
|---|---|---|---|
| `/configuracoes/dados-fiscais` | Requisição com 4xx/5xx inesperado | GET /api/fiscal/municipio → 404 (depois de um clique) | a busca do código IBGE depende de ViaCEP/BrasilAPI, bloqueados pelo robô; o 404 vem com o motivo e a tela o mostra |
| `/financeiro/competencia` | Requisição com 4xx/5xx inesperado | GET /api/contas-pagar/cmxkucg76041f7draszhouybs/editar → 409 (depois de um clique) | conta paga ou cancelada: o 409 traz o motivo ("Conta já paga não muda") e a edição o mostra (previsto) |
| `/configuracoes/dados-fiscais` | Erro no console | Failed to load resource: the server responded with a status of 404 (Not Found) (depois de um clique) | o mesmo 404 da busca do código IBGE (ViaCEP/BrasilAPI bloqueados pelo robô), registrado pelo navegador |

