# Varredura de permissão e separação entre empresas, 23/12

Escopo: as telas e rotas novas ou mudadas nos PRs abertos do #1450 ao #1489, mais o #1430. Tudo na base local, com duas empresas fictícias e um usuário por perfil. Nada foi testado contra a produção. O repositório é público: cada falha está em uma linha, sem o modo de repetir.

## Resultado

- 2 PRs com defeito, com correção em PR próprio: [#1501](https://github.com/35231478/frivo/pull/1501) (sobre o #1473) e [#1506](https://github.com/35231478/frivo/pull/1506) (sobre o #1453).
- 1 defeito já na `master`: o recibo da conta a pagar não pede a permissão Folha. Os Pacotes H (#1440) e I (#1444) entraram sem a correção, que está no [#1477](https://github.com/35231478/frivo/pull/1477), agora com base na `master`. Sem ele o teste falha; com ele passa.
- O [#1476](https://github.com/35231478/frivo/pull/1476) e o [#1498](https://github.com/35231478/frivo/pull/1498) também ficaram fora dos pacotes e passaram a ter base na `master`.
- Nos demais, nenhuma rota conferida entregou dado de uma empresa à outra nem deixou gravar sem a permissão.

## O que foi provado em cada rota

- (a) O usuário da empresa B, com os ids da A, recebe "não encontrado" ou uma resposta sem nada da A.
- (b) Cada perfil pronto (Administrador, Supervisor, Financeiro, Técnico), quem só visualiza e quem não tem permissão conseguem só o que as 7 regras dizem.
- (c) O que some na tela é recusado no servidor (403), e a foto do banco antes e depois é a mesma.
- (d) Exportar e imprimir pedem a mesma permissão da tela, com folha e CPF.
- (e) O que chega ao Técnico não traz contato do cliente nem valores.

Cada recusa tem o controle: o mesmo pedido, feito por quem pode, passa da permissão.

## Por PR

| PR | Rota ou tela | Provado | Resultado |
|---|---|---|---|
| #1430 | assinatura, cancelar, reativar, faturamento, notas | a, b, c | Sem defeito. Só o administrador |
| #1450 | atividades/lote, linha-do-tempo/mover | a, b, c | Sem defeito |
| #1451 | contratos/[id]; contrato pela licitação | a, b, c | Sem defeito. A licitação de outra empresa não preenche nem se liga |
| #1452 | formularios/biblioteca | b, c | Sem defeito |
| #1453 | orcamentos/[id]/anexos/fotos-os | a, b, c | **Defeito**: copiar a foto da OS não pedia ver ordens. Corrigido no #1506. Só atinge perfil personalizado |
| #1454 | contratos/[id]/status, medicoes/[id]/acao | a, b, c | Sem defeito |
| #1455 | cancelamento da NFS-e e prazo da prefeitura | a, b, c | Sem defeito. Ver "Para decidir" |
| #1456 | portal Documentos, página da etiqueta | a, b | Sem defeito |
| #1457 | reajuste, aceite, percentual, carta, mensalidade | a, b, c | Sem defeito |
| #1458 | cadastros (lixeira repetida) | leitura | Sem rota nova. A exclusão usa a rota de antes |
| #1459, #1465, #1483, #1489 | documento, testes e compilação | leitura | Sem rota nem tela |
| #1460, #1471 | modelos de e-mail e de WhatsApp, Inadimplentes | a, b, c | Sem defeito |
| #1461 | equipamentos/em-quantidade, PMOC do contrato, link de assinatura | a, b, c | Sem defeito. O link vence, vale uma assinatura e só alcança o contrato dele |
| #1462 | respostas do formulário da OS | a, b, c | Sem defeito |
| #1463 | carregamento das telas; tabela de quem exporta | d | Sem defeito. A tabela mudou de arquivo, com as mesmas permissões |
| #1464 | app do colaborador (visual e textos) | leitura | Sem rota nova |
| #1466 | relatórios do financeiro, impressão, relatório da OS, proposta | a, b, d | Sem defeito |
| #1467, #1479 | cobrar por e-mail, garantia, obras da licitação, histórico de preço, resumo da manhã, ler documento, relatório mensal e vídeo do portal | a, b, c, d, e | Recibo da conta a pagar não pede Folha: corrigido no #1477, ainda aberto. No resto, sem defeito |
| #1468 | contas a receber, exportações, prazos, pedidos, PMOC, solicitações, etiquetas | a, b, c, d, e | Sem defeito |
| #1469 | contratos/reajustes, exportar notas, excluir fornecedor, ações em massa | a, b, c, d | Sem defeito |
| #1470 | quantidades do produto, empresa, consulta de CNPJ | a, b, e | Sem defeito |
| #1472 | Nova venda | a, b, c | Sem defeito. Categoria, conta, centro e vendedor de outra empresa são recusados |
| #1473 | Importações, ler documento, alertas da IA | a, b, c, d, e | **Defeito**: três caminhos lançavam ou abriam documento de folha sem a permissão Folha. Corrigido no #1501 |
| #1474, #1476, #1477 | encerramento de conta, resumo da manhã, recibo | a, b, c | Provado nos próprios PRs |
| #1475 | lembrete aos inadimplentes | a, b, c | Sem defeito |
| #1478 | contas a pagar e a receber, painel | a, b, d | Sem defeito |
| #1480 | renegociar, contexto do cliente | a, b, c | Sem defeito |
| #1481 | aprovação do mês do PMOC, laudos | a, b, c | Sem defeito. Só o RT do plano aprova |
| #1482 | faturar, fatura, notas da OS, atividade nova | a, b, c | Sem defeito |
| #1484 | conciliação em lote, pesquisar, revisar valores | a, b, c | Sem defeito |
| #1485 | transferência e Nova fatura no painel | a, b, c | Sem defeito |
| #1486 | pesquisa pelo valor | a, b, d | Sem defeito. O valor do salário não acha a conta nem a linha somada |
| #1487 | Pago e Recebido ao lançar | a, b, c | Sem defeito. Sem a permissão, nem a conta nem a baixa nascem |
| #1488 | Emitir NFS-e na lista em aberto | a, b, c | Sem defeito. Sem o Fiscal, nem tela nem emissão |

Nos PRs que mexem no financeiro também passaram os testes que já existiam das 7 regras: `sigilo-folha-pg`, `perfis-decisoes-pg`, `perfis-matriz` e `modulos-perfis-matriz`.

## Para decidir

Nada disto foi mudado.

1. **#1455**: o perfil Financeiro novo nasce podendo cancelar NFS-e. Os perfis que já existem não ganham a permissão.
2. **PMOC**: quem só visualiza o PMOC pode enviar o plano ao cliente. É a regra escrita na rota, anterior a estes PRs.
3. **#1488**: quem tem Fiscal sem Medições vê a fatura em aberto e emite a nota, mas o link da fatura leva a "sem permissão".

## O que não foi provado

- As rotas dos pacotes G, H e I que só chegam ao #1467 e ao #1479 pela junção foram conferidas nas varreduras anteriores, não aqui.
- As telas foram abertas no servidor, por perfil. O que cada componente faz no navegador não foi clicado.
- Itaú (certificado): só a permissão. O envio ao banco não foi chamado.
- E-mail e PlugNotas: a recusa foi provada, o envio de verdade não.

## Testes

| Arquivo | Cobre |
|---|---|
| `varredura-rotas-novas-pg.test.ts` | Tabela com uma linha por rota: a, b, c, e |
| `varredura-paginas-pg.test.ts` | Telas, recibos e impressões por perfil |
| `varredura-portal-pg.test.ts` | Portal do cliente e etiqueta |
| `varredura-venda-refs-pg.test.ts` | Nova venda e contrato pela licitação |
| `varredura-pmoc-assinatura-pg.test.ts` | Link público de assinatura |
| `varredura-exportar-cpf-pg.test.ts` | CPF nas exportações: o Supervisor não baixa a planilha e a lista exportada sai sem CPF |
| `varredura-{assinatura,baixa-ao-lancar,conciliacao-lote,em-aberto-nfse,pesquisa-valor,renegociar}-pg.test.ts` | #1430, #1487, #1484, #1488, #1486 e #1480 |

Cada um foi rodado na branch do PR correspondente. Na `master`, a parte que testa algo que ainda não entrou fica pulada e passa a valer sozinha quando o PR dela entrar. Rodar: `PG_TESTE_URL=<PostgreSQL local> npx vitest run tests/unit/varredura-rotas-novas-pg.test.ts`.
