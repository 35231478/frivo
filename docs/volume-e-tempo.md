# Volume e tempo

Quarta rodada da conferência dos números, 22/12/2026: uma empresa com 5 anos de dados. Três perguntas: os totais continuam certos, alguma tela corta sem avisar, quanto demora cada tela.

## A empresa de teste

`tests/volume/empresa-5-anos.ts` cria, num PostgreSQL local, 10.000 OS, 60.000 lançamentos (30.000 a receber e 30.000 a pagar), 3.000 clientes, 8.000 equipamentos, 4.000 orçamentos, 3.000 faturas, 2.000 produtos e 20.000 movimentações de estoque. Canceladas, a vencer, vencidas, parciais e pagas saem de uma regra fixa; o valor esperado é somado à parte, em centavos.

Para montar a base: `DATABASE_URL=… npm run volume:semear` (nunca em produção).

## Os totais

Todos iguais à conta à parte (`tests/unit/volume-5-anos-pg.test.ts`):

- contas a receber e a pagar em todo o período (29.400 de cada lado, fora as canceladas) e com filtro;
- a soma das páginas de um ano igual ao total do período, em 4 ordenações, sem repetir nem pular conta;
- planilha com as 29.400 linhas e o mesmo total;
- saldo das contas, extrato, fluxo de caixa, competência, DRE e inadimplência.

## Os limites escondidos

Saíram mais de 130 limites de leitura. Os que davam número errado ou escondiam registro:

| Onde | Parava em | Agora |
|---|---:|---|
| Planilha de Contas a receber e a pagar | 20.000 linhas | todas as linhas, lidas em lotes |
| Histórico financeiro | 1.000 por tipo de registro | paginado no banco |
| Painel de prazos de atendimento | 2.000 OS | conta todas |
| OS a faturar e conferência de materiais | 1.000 OS | conta e soma todas |
| Despesas de campo com alerta | 2.000 | todas |
| Despesas duplicadas | 500 grupos, contando os já conferidos | todos os não conferidos |
| Etapas com prazo | teto na ordem por urgência | ordena todas e pagina |
| Mapa de clientes | 2.000 | todos |
| Catálogo do app do técnico | 5.000 | todo |
| Itens vencendo no painel inicial | 50 ou 200 por tipo | todos do prazo |
| Atividade esquecida em andamento (aviso) | 50 | todas: a 51ª nunca era avisada |
| Contagens de estoque | 200 | paginado |
| Local do cliente na Frivo IA | 30: o 31º virava "não tem local ativo" | todos |
| Planilha das respostas do formulário | 50.000 respostas | todas |
| Histórico de alterações do formulário | 300 | todas |
| Locais do cliente na OS aberta pelo técnico | 100 | todos |
| Rotina que gera as OS do PMOC | 200 planos: o 201º nunca era gerado | todos |
| Sua semana: PMOC, técnicos, visitas e equipamentos | 100, 200, 5.000 e 50 | todos |
| Pesquisa sem acento | acima de 5.000 achados, ignorava o acento | 10.000 |
| Orçamentos e chamados do portal | 300 e 500 | todos |
| Históricos (equipamento, projeto, conta, PMOC, comissão, chat) | 12 a 500 | tudo; lista longa com "Mostrar mais" |

Os que ficaram estão em `tests/util/limites-de-leitura.ts`, cada um com o tratamento: a tela pagina, avisa que há mais, mostra só os recentes de propósito, é busca enquanto se digita, é rotina que continua na próxima passada ou é amostra para sugestão. `tests/unit/limites-de-leitura.test.ts` reprova limite novo fora dessa lista.

## O tempo

Mediana de 3 aberturas em cada tela, com build de produção, a mesma base e 2 ms de ida e volta até o banco. São 213 endereços. Acima de 2 segundos eram 14; agora, com os mesmos dados, o maior é 1,9 s.

As telas acima de 1 segundo, antes ou depois:

| Tela | Antes | Depois |
|---|---:|---:|
| `/financeiro/faturar` | 15,5 s | 0,5 s |
| `/financeiro` | 13,8 s | 1,1 s |
| `/financeiro/extrato?periodo=todos` | 5,0 s | 0,9 s |
| `/financeiro/extrato` | 4,5 s | 1,0 s |
| `/financeiro/fluxo-caixa` | 4,2 s | 0,8 s |
| `/financeiro/relatorios/posicao-contas` | 4,0 s | 1,9 s |
| `/financeiro/extrato/imprimir` | 3,6 s | 1,4 s |
| `/financeiro/relatorios/categorias-mensal` | 3,5 s | 1,3 s |
| `/financeiro/relatorios/visao-de-caixa` | 3,2 s | 1,2 s |
| `/financeiro/fluxo-caixa/categorias` | 3,0 s | 0,8 s |
| `/financeiro/competencia` | 3,0 s | 0,8 s |
| `/financeiro/contas-financeiras` | 3,0 s | 0,8 s |
| `/financeiro/fluxo-caixa/imprimir` | 2,7 s | 0,7 s |
| `/estoque/relatorios/giro-abc` | 2,3 s | 0,9 s |
| `/financeiro/relatorios/margem` | 1,4 s | 1,4 s |
| `/financeiro/contas-bancarias` | 1,4 s | 1,0 s |
| `/financeiro/contas-pagar?periodo=todos&ordem=situacao&dir=asc` | 1,4 s | 1,4 s |
| `/financeiro/competencia/imprimir` | 1,2 s | 1,2 s |
| `/financeiro/relatorios/dre` | 1,2 s | 1,1 s |
| `/financeiro/contas-receber?periodo=todos&ordem=situacao&dir=asc` | 1,2 s | 1,1 s |
| `/financeiro/relatorios/vendas-clientes` | 1,1 s | 1,6 s |
| `/financeiro/relatorios/analise-centros` | 1,1 s | 1,0 s |
| `/financeiro/contas-pagar/[id]` | 1,1 s | 1,0 s |
| `/ordens/conferir-materiais` | 1,0 s | 1,0 s |
| `/financeiro/custo-pessoal/colaborador` | 1,0 s | 1,0 s |
| `/ordens/[id]` | 1,0 s | 1,1 s |

Vendas por cliente ficou igual: na repetição lado a lado, 1,6 s nas duas versões.

`/financeiro/faturar` foi medido sem nada a faturar no mês. Com 227 clientes a faturar, só o cálculo da lista foi de 22,1 s para 2,2 s, e a tela inteira abre em 3,5 s.

A medição foi repetida depois de juntar a master de 22/12 (Pacote E), nas telas do escritório: os mesmos ganhos, com a Posição de contas em 2,2 s e Vendas por cliente em 1,8 s.

As planilhas de contas demoram mais porque saem inteiras: a receber, de 3,5 s com 20.000 linhas para 5,7 s com 29.400; a pagar, de 2,8 s para 5,0 s.

### O que deixava lento

| Causa | Correção |
|---|---|
| Faturar o mês fazia uma consulta por OS (1.753 repetições de cada) | os itens a cobrar de todas as OS vêm de uma vez |
| O "a faturar" do painel conferia orçamento por orçamento (1.002) | uma consulta diz quais têm fatura; só esses são conferidos um a um |
| Saldo, extrato e fluxo liam todas as baixas dos 5 anos | o banco soma por dia e conta; só o período da tela é lido linha a linha |
| Posição de contas lia rateio e origem de cada conta sem usar | lê só a pessoa e os valores |
| Posição de contas e Curva ABC desenhavam milhares de linhas | 100 por vez, com "Mostrar mais"; o total é o da lista inteira |

O resultado não mudou: saldos, extrato em 6 períodos, fluxo diário e mensal, "a faturar", posição de contas e Faturar o mês saíram idênticos nas duas versões, na mesma base. `tests/unit/leitura-em-lote-pg.test.ts` compara a leitura nova com a regra de origem, com estorno, cancelada, excluída, recebida antiga e instantes na meia-noite de Brasília.

## Empresa grande: 3 anos

Quinta rodada, 24/12/2026: 5 mil clientes, 30 mil OS, 60 mil contas, 8 mil produtos e 3 anos de dados (`tests/volume/empresa-grande.ts`, gravada por `tests/volume/semear-grande.ts`, só em banco local). Foram 78 medidas em versão compilada: abrir, filtrar, pesquisar, trocar de página, ordenar e exportar em 17 telas, mais o sino e a busca geral. Os tempos são a mediana no servidor, sem a rede da internet.

Extrato, Fluxo de caixa e DRE, antes e depois:

| Medida | Antes (ms) | Depois (ms) |
|---|---:|---:|
| Extrato: abrir | 534 | 349 |
| Extrato: ano | 1.477 | 580 |
| Extrato: todo o período | 446 | 299 |
| Extrato: pesquisar no ano | 1.486 | 736 |
| Extrato: filtrar no ano | 1.289 | 1.149 |
| Extrato: página 20 do ano | 1.297 | 1.004 |
| Extrato: exportar o ano | 1.412 | 1.385 |
| Fluxo de caixa: abrir | 481 | 294 |
| Fluxo de caixa: mensal | 2.108 | 1.130 |
| Fluxo de caixa: exportar o mensal | 2.135 | 1.123 |
| DRE: abrir | 1.881 | 506 |
| DRE: ano anterior | 1.739 | 456 |

As planilhas saíram iguais, byte a byte. O filtro do Extrato no ano e o Fluxo mensal ficaram em torno de 1 segundo.

O que deixava lento: as três telas montavam em memória cada conta, com a pessoa, a origem e o rateio, mesmo quando só o valor e a data entravam na conta. Agora elas leem só as colunas que usam (`lib/financeiro/leitura-direta.ts`), e o Extrato busca os detalhes só das linhas da página. `tests/unit/leitura-direta-pg.test.ts` compara a leitura nova com a anterior.

As outras telas abrem em menos de 0,7 segundo nessa base, sem mudança.

## Índices

`prisma/sql/2027-06-30_indices_volume.sql` cria 4 índices: pagamentos por conta a pagar e itens da fatura por fatura, OS e orçamento. É aditivo, pode rodar mais de uma vez e o sistema funciona sem ele. Os tempos acima foram medidos **sem** esses índices: nessa base eles poupam milissegundos por consulta, e pesam mais quando as tabelas juntam muitas empresas.

## As demais telas

<details><summary>Antes e depois, em milissegundos</summary>

| Tela | Antes (ms) | Depois (ms) |
|---|---:|---:|
| `/admin/empresas` | 495 | 452 |
| `/admissoes` | 475 | 412 |
| `/anotacoes` | 460 | 461 |
| `/arts` | 546 | 564 |
| `/atendimento` | 400 | 425 |
| `/atividades` | 530 | 550 |
| `/calendario` | 649 | 619 |
| `/clientes` | 612 | 606 |
| `/clientes/[id]` | 681 | 678 |
| `/clientes/[id]/editar` | 557 | 523 |
| `/clientes/novo` | 507 | 580 |
| `/clientes/v-cli-1` | 790 | 829 |
| `/clientes?pagina=20` | 719 | 729 |
| `/colaboradores` | 538 | 600 |
| `/colaboradores/[id]/editar` | 692 | 869 |
| `/colaboradores/novo` | 550 | 599 |
| `/compras/pedidos` | 434 | 442 |
| `/compras/pedidos/novo` | 568 | 562 |
| `/configuracoes` | 460 | 498 |
| `/configuracoes/admissao` | 653 | 578 |
| `/configuracoes/cargos` | 648 | 571 |
| `/configuracoes/categorias-produto` | 653 | 617 |
| `/configuracoes/checklists-veiculo` | 494 | 460 |
| `/configuracoes/classificacoes` | 587 | 604 |
| `/configuracoes/conta` | 542 | 561 |
| `/configuracoes/contador` | 547 | 555 |
| `/configuracoes/dados-fiscais` | 694 | 628 |
| `/configuracoes/email` | 603 | 600 |
| `/configuracoes/email/templates` | 666 | 589 |
| `/configuracoes/financeiras` | 557 | 579 |
| `/configuracoes/financeiro/categorias` | 639 | 627 |
| `/configuracoes/financeiro/centros-custo` | 699 | 590 |
| `/configuracoes/formularios` | 613 | 766 |
| `/configuracoes/formularios-por-tipo` | 691 | 679 |
| `/configuracoes/frivo-ia` | 572 | 598 |
| `/configuracoes/horario-comercial` | 558 | 630 |
| `/configuracoes/impressao-os` | 662 | 647 |
| `/configuracoes/integracoes/inter` | 568 | 620 |
| `/configuracoes/kits-material` | 693 | 651 |
| `/configuracoes/marcadores` | 590 | 552 |
| `/configuracoes/modelos-documento` | 598 | 542 |
| `/configuracoes/motivos-pausa` | 577 | 654 |
| `/configuracoes/nfe-produto` | 665 | 609 |
| `/configuracoes/numeracao` | 571 | 614 |
| `/configuracoes/operacionais` | 492 | 545 |
| `/configuracoes/orcamento` | 571 | 617 |
| `/configuracoes/perfis` | 785 | 713 |
| `/configuracoes/portal` | 719 | 661 |
| `/configuracoes/prazos` | 589 | 582 |
| `/configuracoes/produtos` | 628 | 643 |
| `/configuracoes/qr-code` | 611 | 572 |
| `/configuracoes/retornos` | 555 | 564 |
| `/configuracoes/servicos` | 689 | 628 |
| `/configuracoes/tabelas-preco` | 725 | 564 |
| `/configuracoes/termos` | 519 | 515 |
| `/configuracoes/tipos-equipamento` | 559 | 649 |
| `/configuracoes/tipos-os` | 628 | 649 |
| `/configuracoes/usuarios` | 612 | 617 |
| `/configuracoes/whatsapp` | 513 | 498 |
| `/contratos` | 431 | 527 |
| `/contratos/[id]` | 485 | 541 |
| `/contratos/[id]/editar` | 474 | 514 |
| `/contratos/novo` | 488 | 497 |
| `/contratos/reajustes` | 432 | 422 |
| `/contratos/relatorio` | 485 | 354 |
| `/conversas` | 426 | 468 |
| `/dashboard` | 592 | 610 |
| `/desempenho` | 457 | 495 |
| `/desempenho/configuracao` | 809 | 449 |
| `/desempenho/fechamento` | 503 | 549 |
| `/desempenho/premiacoes` | 570 | 508 |
| `/desempenho/revisao` | 523 | 471 |
| `/documentacao-equipe` | 561 | 499 |
| `/documentacao-equipe/novo` | 489 | 488 |
| `/documentos-empresa` | 528 | 487 |
| `/equipamentos` | 806 | 749 |
| `/equipamentos/[id]` | 871 | 787 |
| `/equipamentos/[id]/editar` | 630 | 614 |
| `/equipamentos/conferir` | 552 | 597 |
| `/equipamentos/novo` | 544 | 575 |
| `/equipamentos/novo/foto` | 485 | 495 |
| `/equipamentos/v-equ-1` | 865 | 759 |
| `/equipamentos?pagina=50` | 771 | 673 |
| `/equipes` | 751 | 794 |
| `/equipes/app-colaborador` | 669 | 740 |
| `/equipes/app-colaborador/metricas` | 511 | 547 |
| `/equipes/montador` | 765 | 775 |
| `/equipes/novo` | 784 | 759 |
| `/estoque` | 557 | 631 |
| `/estoque/contagens` | 474 | 479 |
| `/estoque/devolucao` | 466 | 464 |
| `/estoque/notas` | 494 | 483 |
| `/estoque/relatorios/movimentacoes` | 746 | 716 |
| `/estoque/separacao` | 450 | 485 |
| `/financeiro/agendador` | 540 | 471 |
| `/financeiro/categorias` | 511 | 551 |
| `/financeiro/centros-custo` | 601 | 538 |
| `/financeiro/contas-pagar` | 671 | 706 |
| `/financeiro/contas-pagar/duplicadas` | 447 | 509 |
| `/financeiro/contas-pagar/importar` | 510 | 532 |
| `/financeiro/contas-pagar/nova` | 591 | 682 |
| `/financeiro/contas-pagar?periodo=todos` | 708 | 661 |
| `/financeiro/contas-receber` | 616 | 834 |
| `/financeiro/contas-receber/[id]/recibo` | 244 | 266 |
| `/financeiro/contas-receber/importar` | 393 | 517 |
| `/financeiro/contas-receber/nova` | 528 | 608 |
| `/financeiro/contas-receber?periodo=todos` | 832 | 728 |
| `/financeiro/contas-receber?periodo=todos&busca=volume` | 687 | 711 |
| `/financeiro/custo-pessoal` | 517 | 578 |
| `/financeiro/custo-pessoal/encargos` | 527 | 584 |
| `/financeiro/custo-pessoal/importar` | 423 | 488 |
| `/financeiro/despesas-campo` | 448 | 550 |
| `/financeiro/faturamento-contratos` | 449 | 464 |
| `/financeiro/faturas` | 647 | 598 |
| `/financeiro/faturas/nova` | 601 | 615 |
| `/financeiro/fiscal` | 492 | 530 |
| `/financeiro/fornecedores` | 561 | 614 |
| `/financeiro/historico` | 535 | 527 |
| `/financeiro/historico?periodo=todos` | 590 | 501 |
| `/financeiro/medicoes` | 946 | 995 |
| `/financeiro/notas-fiscais` | 499 | 473 |
| `/financeiro/notas-recebidas` | 446 | 466 |
| `/financeiro/relatorios` | 497 | 476 |
| `/financeiro/relatorios/baixas` | 595 | 548 |
| `/financeiro/relatorios/compras-categorias` | 466 | 447 |
| `/financeiro/relatorios/dre-centro-custo` | 566 | 625 |
| `/financeiro/relatorios/impostos-notas` | 503 | 511 |
| `/financeiro/relatorios/inadimplentes` | 722 | 810 |
| `/financeiro/relatorios/relacao-contas` | 725 | 643 |
| `/financeiro/relatorios/retencoes` | 457 | 487 |
| `/financeiro/relatorios/situacao-contratos` | 955 | 974 |
| `/financeiro/relatorios/situacao-orcamentos` | 647 | 597 |
| `/financeiro/relatorios/vendas-vendedores` | 574 | 587 |
| `/frivo-ia` | 456 | 401 |
| `/inicio` | 728 | 744 |
| `/instalar` | 425 | 385 |
| `/leads-site` | 496 | 450 |
| `/licitacoes` | 497 | 429 |
| `/linha-do-tempo` | 567 | 487 |
| `/mapa` | 574 | 421 |
| `/ocorrencias` | 521 | 451 |
| `/orcamentos` | 671 | 599 |
| `/orcamentos/[id]` | 892 | 909 |
| `/orcamentos/[id]/editar` | 972 | 894 |
| `/orcamentos/novo` | 621 | 675 |
| `/ordens` | 708 | 690 |
| `/ordens/[id]/relatorio` | 729 | 684 |
| `/ordens/cumprimento` | 591 | 473 |
| `/ordens/etapas` | 464 | 467 |
| `/ordens/nova` | 517 | 545 |
| `/ordens/v-os-9990` | 947 | 861 |
| `/ordens?periodo=todos` | 674 | 729 |
| `/ordens?periodo=todos&pagina=50` | 731 | 605 |
| `/pendencias` | 585 | 578 |
| `/perfil` | 440 | 464 |
| `/perfis-acesso` | 654 | 679 |
| `/pmoc` | 541 | 550 |
| `/pmoc/[id]` | 680 | 682 |
| `/pmoc/novo` | 591 | 585 |
| `/portal/agenda` | 365 | 361 |
| `/portal/chamados` | 377 | 382 |
| `/portal/chamados/novo` | 278 | 265 |
| `/portal/dashboard` | 389 | 335 |
| `/portal/documentos` | 353 | 282 |
| `/portal/equipamentos` | 471 | 388 |
| `/portal/equipamentos/[id]` | 470 | 404 |
| `/portal/financeiro` | 322 | 229 |
| `/portal/obras` | 256 | 219 |
| `/portal/orcamentos` | 301 | 232 |
| `/portal/pedidos-compra` | 274 | 212 |
| `/portal/perfil` | 277 | 229 |
| `/portal/pessoas` | 526 | 415 |
| `/portal/reclamacao` | 313 | 247 |
| `/prazos` | 957 | 602 |
| `/projetos` | 481 | 455 |
| `/qrcodes` | 922 | 863 |
| `/qrcodes/imprimir` | 478 | 472 |
| `/retornos` | 502 | 435 |
| `/retornos/confirmar` | 478 | 461 |
| `/sem-permissao` | 445 | 429 |
| `/tecnicos` | 772 | 771 |
| `/tecnicos/[id]/editar` | 819 | 772 |
| `/tecnicos/novo` | 664 | 674 |
| `/veiculos` | 557 | 507 |
| `/veiculos/checklist` | 434 | 495 |
| `/veiculos/[id]/editar` | 570 | 615 |
| `/veiculos/novo` | 574 | 486 |

</details>

Fora da medição: `/financeiro/contas-pagar/[id]/editar`, que redireciona sozinha e interrompe o cronômetro.
