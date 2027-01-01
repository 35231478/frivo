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

## Cinco anos de cliente grande

Sexta rodada, 24/12/2026: 58.880 parcelas a receber e a pagar, 20 mil OS com fotos e checklists, 1.500 clientes, 6 mil equipamentos, 300 contratos e 40 colaboradores (`tests/volume/empresa-cliente-grande.ts`, gravada por `npm run volume:cliente-grande`, só em banco local). Versão compilada e banco a 1 ms.

### Telas

Medidas 624 telas e consultas no servidor. No navegador, as 88 que mais demoravam, em 1440 e em 390, até a tela aceitar toque. Em 390 o processador é deixado 4 vezes mais lento.

| Tela | 1440, antes (ms) | 1440, depois | 390, antes (ms) | 390, depois |
|---|---:|---:|---:|---:|
| Etiquetas QR | 35.807 | 914 | não abria em 60.000 | 2.213 |
| Inadimplentes | 5.826 | 1.155 | 20.039 | 3.219 |
| Situação dos contratos | 3.137 | 787 | 5.769 | 2.339 |
| Estoque | 2.197 | 1.266 | 5.748 | 2.523 |
| Ficha do cliente | 1.369 | 930 | 4.957 | 3.845 |
| Editar cliente | 892 | 752 | 4.684 | 2.046 |
| Retornos | 1.796 | 1.510 | 4.593 | 3.011 |
| Novo contrato | 1.340 | 768 | 5.208 | 2.604 |
| Posição de contas | 4.790 | 830 | 4.670 | 1.748 |
| Giro e curva ABC | 2.082 | 1.486 | 4.517 | 2.906 |
| Relação de vendas | 3.080 | 700 | 5.859 | 1.669 |
| Itens vendidos | 1.676 | 868 | 2.855 | 1.947 |
| Vendas por cliente | 1.836 | 655 | 2.847 | 1.692 |
| Vendas por vendedor | 1.851 | 622 | 3.527 | 1.140 |
| Centros de custo | 3.452 | 1.063 | 3.094 | 2.212 |
| Categorias por mês | 2.469 | 2.052 | 3.449 | 3.378 |
| Visão de caixa | 2.373 | 1.875 | 2.695 | 2.750 |
| Margem por OS | 1.610 | 1.576 | 2.379 | 2.748 |
| Ordem de serviço, detalhe | 2.169 | 1.512 | 3.779 | 4.242 |
| Ordens de serviço | 1.695 | 708 | 3.161 | 1.622 |
| Ordens de serviço, ano | 2.057 | 747 | 3.974 | 1.991 |
| Ordens de serviço, todo o período | 1.898 | 804 | 2.706 | 1.731 |
| Contas a receber, ano | 1.473 | 1.119 | 4.316 | 2.476 |
| Contas a pagar, ano | 1.021 | 1.022 | 3.696 | 1.996 |
| Extrato, ano | 2.612 | 2.021 | 3.960 | 3.052 |
| Extrato para imprimir | 1.859 | 1.488 | 9.916 | 7.468 |
| Competência para imprimir | 1.777 | 901 | 8.626 | 5.921 |
| Início | 1.119 | 523 | 2.138 | 1.587 |
| Agenda | 1.174 | 997 | 2.352 | 2.194 |
| Painel financeiro | 1.774 | 1.077 | 2.589 | 2.389 |
| Contrato, detalhe | 1.416 | 1.194 | 3.084 | 3.019 |
| Contas a receber | 1.692 | 1.158 | 2.500 | 2.341 |
| Confirmar retornos | 2.009 | 1.417 | 3.480 | 3.056 |
| Relatório de contratos | 1.134 | 595 | 3.987 | 1.593 |
| Equipamentos | 946 | 754 | 2.123 | 1.665 |
| Orçamento, detalhe | 1.464 | 958 | 2.979 | 2.623 |

No antes ainda não estavam as correções de velocidade do mesmo dia (Pacote AC), que ajudam Extrato, Contas a receber, Contas a pagar e Categorias por mês.

Das 86 telas medidas nas duas versões:

- em 1440, 2 passam de 2 s, por menos de 0,1 s; antes, 15;
- em 390, o conteúdo aparece em até 2 s em 65; antes, em 30;
- em 390, 47 ainda passam de 2 s até aceitar toque; antes, 85. A tela quase vazia já leva 878 ms nesse processador;
- as mais lentas em 390 são Extrato para imprimir (7.468 ms) e Competência para imprimir (5.921 ms), que desenham o ano inteiro no papel, a Ordem de serviço (4.242 ms) e a Ficha do cliente (3.845 ms);
- em 390, sete telas saíram de 5% a 16% acima do antes: Ordem de serviço, Margem por OS, Fechamento do mês, Competência e três listas do financeiro. O servidor respondeu a elas no mesmo tempo ou em menos, salvo a Margem por OS (1.036 para 1.115 ms).

O servidor responde a todas em menos de 1,5 s. O que falta em 390 é o peso do código de cada tela no aparelho.

### Comissões

| Onde | Antes (ms) | Depois (ms) |
|---|---:|---:|
| Fechamentos de comissão | 27.129 | 663 |
| Relatório de comissões | 25.736 | 287 |
| Minhas comissões, no perfil | 23.495 | 483 |

### Arquivos do ano inteiro

| Arquivo | Planilha, antes → depois (ms) | CSV, antes → depois (ms) | PDF, antes → depois (ms) | Folhas do PDF |
|---|---:|---:|---:|---:|
| Contas a receber | – | 540 → 451 | – | – |
| Contas a pagar | – | 457 → 400 | – | – |
| Extrato | – | 985 → 1.108 | – | – |
| Competência | – | 436 → 442 | – | – |
| Lançamentos do fluxo | 1.360 → 1.271 | 1.267 → 1.309 | 5.385 → 3.627 | 329 |
| Ordens de serviço | – | 487 → 435 | – | – |
| Atividades | – | 2.725 → 1.555 | – | – |
| Movimentações do estoque | 1.369 → 1.293 | 1.359 → 1.125 | 9.700 → 5.740 | 723 |
| Giro e curva ABC | 1.624 → 881 | 1.532 → 802 | 6.454 → 2.016 | 138 |
| Relação de vendas | 1.463 → 390 | 1.285 → 299 | 10.238 → 3.959 | 435 |
| Recebimentos | 2.050 → 826 | 1.913 → 750 | 10.000 → 4.711 | 513 |
| Margem por OS | 1.347 → 861 | 1.451 → 826 | 5.717 → 2.483 | 268 |
| Posição de contas | 1.109 → 286 | 1.122 → 256 | 2.258 → 714 | 44 |
| Situação dos contratos | 1.594 → 255 | 1.693 → 264 | 1.857 → 451 | 11 |
| Vendas por cliente | 780 → 217 | 760 → 229 | 2.151 → 880 | 86 |
| Impostos por nota fiscal | 251 → 265 | 307 → 238 | 1.986 → 1.022 | 83 |
| Relação de contas do mês | 420 → 129 | 329 → 117 | 1.661 → 1.084 | 71 |
| DRE | 775 → 401 | 825 → 412 | 859 → 464 | 3 |

O PDF de centenas de folhas continua acima de 2 s. A planilha e o CSV do mesmo relatório saem em cerca de 1 s.

### Rotinas diárias

Com cada e-mail levando 300 ms. O prazo da hospedagem é de 300.000 ms.

| Rotina | Antes (ms) | Depois (ms) |
|---|---:|---:|
| Lembretes de orçamento, 1.975 e-mails | cortada aos 300.000, com 734 enviados | 240.322 + 128.201, em 2 partes |
| Régua de cobrança, 585 mensagens | 232.848 | 112.813 |
| Faturar contratos, 306 contratos | 220.655 | 152.151 |
| Lembretes do pedido, 199 e-mails | 93.734 | 43.613 |
| OS do PMOC, 411 | 72.093 | 57.908 |

### Os números

`tests/unit/cliente-grande-numeros-pg.test.ts` refaz a conta direto dos registros: realizado, competência e vencido iguais em todas as telas. Uma diferença achada e corrigida: a previsão de contrato passada da data contava como Vencido nos relatórios de vendas.

Nenhuma leitura cortada entra em soma: com o banco registrando cada consulta das 624 telas, as que encheram o limite são as da lista de `tests/util/limites-de-leitura.ts`.

### O que deixava lento

| Causa | Correção |
|---|---|
| Comissões consultavam OS por OS e venda por venda | leitura em lote; a OS já paga em fechamento sai do recálculo |
| Relatórios montavam cada conta com todas as relações | o filtro acha as contas e uma consulta só traz as colunas usadas |
| Telas desenhavam milhares de linhas de uma vez | lotes com "Ver mais"; o total é o da lista inteira |
| Nomes ordenados criando o comparador a cada comparação | comparador criado uma vez |
| PDF longo desenhado duas vezes | só o PDF curto é refeito para ajustar a última folha |
| Rotinas mandavam uma mensagem por vez | duas ao mesmo tempo, em partes que continuam de onde pararam |

## Dois anos de operação

Sétima rodada, 01/01/2027: 10 mil OS, 30 mil atividades, 3 mil equipamentos, 800 clientes, 40 colaboradores, checklists e fotos (`tests/volume/empresa-operacao.ts`, gravada por `npm run volume:operacao`, só em banco local). A base tem uma OS com 20 visitas de 60 equipamentos e um plano PMOC grande.

Tempo do servidor com a versão compilada, banco a 2 ms por consulta e 10 conexões. Mediana de 12 medidas, com as duas versões alternadas na mesma hora.

| Onde | Antes (ms) | Depois (ms) | Consultas antes | Consultas depois |
|---|---:|---:|---:|---:|
| Agenda, mês | 512 | 502 | 34 | 34 |
| Agenda, semana | 265 | 250 | 34 | 34 |
| Dia, na Linha do tempo | 237 | 245 | 29 | 29 |
| Dia, em Atividades do dia | 236 | 239 | 34 | 34 |
| Início, com a Equipe hoje | 270 | 269 | 79 | 79 |
| Atividades do dia, por equipe | 337 | 299 | 47 | 47 |
| Lista de OS | 310 | 278 | 60 | 60 |
| Lista de OS, com busca | 415 | 395 | 97 | 97 |
| Tela da OS | 501 | 476 | 196 | 196 |
| Tela da OS: Visitas | 221 | 117 | 18 | 19 |
| OS de 20 visitas: Visitas | 301 | 154 | 18 | 19 |
| OS de 20 visitas: Formulários | 857 | 589 | 845 | 46 |
| Pendências | 403 | 397 | 181 | 181 |
| Ficha do cliente | 298 | 280 | 56 | 56 |
| Ficha do cliente com mais OS | 335 | 313 | 59 | 59 |
| Ficha do equipamento | 348 | 325 | 91 | 91 |
| Plano PMOC grande | 174 | 164 | 27 | 27 |
| Plano PMOC grande: cronograma | 454 | 464 | 30 | 30 |
| App: agenda de 14 dias | 185 | 173 | 25 | 27 |
| App: uma visita | 547 | 348 | 215 | 206 |
| App: visita com 60 equipamentos | 625 | 420 | 203 | 194 |
| App: as 8 visitas da agenda, baixadas 2 por vez | 2.306 | 1.636 | 1.734 | 1.662 |

As telas sem mudança variam até 12% entre uma medida e outra. Nenhuma tela passa de 1 segundo. As 8 visitas do app baixam em segundo plano, para abrir sem sinal.

### O que deixava lento

| Causa | Correção |
|---|---|
| Formulários e conclusão da OS liam a execução visita por visita | as visitas da OS são lidas juntas, com as consultas de uma só |
| A visita do app fazia 43 leituras uma atrás da outra | cada leitura sai assim que tem o que precisa; a fila cai para 25 |
| As Visitas da OS e o cartão do app somavam tabelas inteiras, de todas as empresas | a pergunta é pela visita, com o índice |
| O relatório da OS era procurado sem índice | `prisma/sql/2027-07-29_indices_os_e_app.sql`: com 63 mil relatórios, de 6 ms para menos de 0,1 ms por busca |

A tabela foi medida **sem** os índices novos.
