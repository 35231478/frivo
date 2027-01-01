# Faturar o mês

Decisão do Edione (16/12 20:15): sai o menu Medições. Entra o caminho "Faturar o mês": o usuário vê tudo o que há para cobrar na competência, agrupado por cliente, desmarca o que fica para depois e gera uma fatura por cliente. É a fatura consolidada do ServiceTitan (cada serviço continua separado dentro dela) com o faturamento de OS do Omie.

Uma fatura guarda uma retenção só (uma alíquota de cada imposto). Quando as origens do cliente têm retenções diferentes (um contrato com ISS retido e outro sem), sai uma fatura para cada retenção (`lib/faturamento/separar-por-retencao.ts`).

O motor não muda. A fatura continua sendo o modelo `Medicao`, com as mesmas travas contra cobrança dobrada, retenções, conta a receber, NFS-e e boleto Inter. O que muda é a tela e o caminho.

## O que o motor já tem (e onde)

| Peça | Onde | Observação |
|---|---|---|
| Mensalidade de contratos, uma medição por cliente | `gerarMedicaoDeContratos` (`lib/faturamento/medicao-contrato-server.ts`) | Trava os contratos com `FOR UPDATE`; reconfere `cobrancaDoContrato` e `contaLancadaDoContrato` dentro da trava. Contrato CONSOLIDADO já puxa as OS do mês; cliente FATURA_UNICA já puxa orçamentos. `porContrato: true` faz uma por contrato. |
| Gerar o mês hoje | `POST /api/medicoes/gerar-mes` | Uma por cliente; pula contrato com `faturamentoAutomatico` (fica com a rotina diária). |
| Faturar uma OS ou um orçamento | `faturarOs` / `faturarOrcamento` → `criarFatura` (`lib/faturamento/faturar-server.ts`) | Uma origem por fatura; nasce PC_RECEBIDO (sem aprovação) e já cria a conta a receber. |
| Travas de origem | `osJaFaturada`, `orcamentoJaFaturado`, `travarParaFaturar(tx, {osIds, orcamentoIds})` (`lib/faturamento-os.ts`) | Já aceitam várias OS e orçamentos de uma vez. Fatura cancelada libera a origem. |
| Itens cobráveis da OS | `itensFaturaveisDaOs` | Itens executados e extras "Cobrar" com preço. |
| Pedido do cliente | `travaFaturarOs`, `situacaoDaFaturaAprovada` (`lib/pedido-cliente`) | Sem o pedido, a OS não fatura. |
| Retenções previstas | `retencoesHerdadas` (`lib/financeiro/retencoes-server.ts`) | Calcula sem a fatura existir. |
| Conta a receber | `cobrarMedicaoNaTransacao` (`lib/financeiro-server.ts`) | Adota a conta PREVISTO do contrato/orçamento, sem duplicar. |
| NFS-e e boleto automáticos | `emitirNfseAuto`, `emitirBoletoAuto` (`lib/faturamento/rotina-contratos-server.ts`) | Os mesmos que a rotina diária usa. |

O que não existe: um campo "exige aprovação" no cliente, um "agrupar por contrato/local" e um dia de corte. Ver "Decisões" no fim.

## 1. Tela "A faturar" (PR1)

- Botão **Faturar o mês** no topo de Contas a receber e de Faturamento de contratos. Abre `/financeiro/faturar?competencia=AAAA-MM` (no PR1 o endereço ficou `faturar`, não `a-faturar`: a trilha do topo mostra "Faturar").
- Competência padrão: até o dia 10, o mês anterior; depois, o mês atual. O seletor de mês fica no topo.
- Lista agrupada por cliente. Cada cliente é um bloco com caixa de marcar, nome, total e retenções previstas. Dentro do bloco, uma linha por origem:
  - **Contrato**: mensalidade da competência (mesmo cálculo de `gerarMedicaoDeContratos`, sem gravar). Contrato CONSOLIDADO mostra as OS do mês dentro dele, como hoje.
  - **OS**: concluída, com valor (`itensFaturaveisDaOs` > 0), ainda não cobrada (`osJaFaturada`). Entra também a OS de contrato com adicionais SEPARADO.
  - **Orçamento**: aprovado, com saldo a faturar (`faturamentoDaOrigem`, a mesma regra de `lib/financeiro/a-faturar.ts`) e executado: a OS gerada por ele está concluída. Quando há essa OS, a linha é o orçamento (com o número da OS), para não contar duas vezes.
- Tudo vem **marcado**, menos a mensalidade de mês anterior à entrada do contrato no Frivo (pela data de criação do registro): vem livre e **desmarcada**, com o aviso de conferir se o sistema anterior já cobrou. Desmarcar deixa a origem para o próximo faturamento (nada é gravado).
- Linhas que não podem ser cobradas agora aparecem desmarcadas e travadas, com o motivo numa dica: aguarda pedido de compra, material de campo a conferir, contrato com faturamento automático que a rotina diária ainda vai cobrar nesse mês. A mensalidade do contrato automático que a rotina não cobra fica livre.
- Rodapé fixo: quantos clientes e itens marcados, total bruto, retenções previstas, total líquido, botão **Gerar faturas**.
- Dados: `GET /api/faturar-mes?competencia=` (função nova `aFaturarDoMes`, só leitura). Permissão: a mesma de hoje (`financeiro` › `medicoes`).

## 2. Gerar faturas (PR1)

- `POST /api/faturar-mes` com a competência e, por cliente, os contratos, OS e orçamentos marcados.
- Por cliente, numa transação: trava os contratos (`FOR UPDATE`) e as origens (`travarParaFaturar`), reconfere todas as travas e cria **uma fatura** com as linhas de cada origem (cada `MedicaoItem` guarda a sua `ordemServicoId`/`orcamentoId`, como hoje). Para isso o montador de linhas de `gerarMedicaoDeContratos` vira uma função exportada e ganha as linhas de OS e de orçamento. A função de hoje continua com o mesmo comportamento (a rotina diária e os testes não mudam).
- Cliente com a opção de fatura por contrato ligada: uma fatura por contrato (o `porContrato` que já existe), e as OS e orçamentos avulsos numa fatura à parte.
- Depois da fatura:
  - **Cliente que exige aprovação**: a fatura fica como hoje na medição de contrato (enviada pelo link público como **boletim de medição**). Aprovada, segue para nota e boleto.
  - **Os outros**: nasce aprovada (PC_RECEBIDO, como a fatura avulsa), cria a conta a receber e emite a NFS-e e o boleto com as funções da rotina (`emitirNfseAuto`, `emitirBoletoAuto`), respeitando as mesmas condições (emissor configurado, forma de recebimento boleto, Inter ligado).
- Uma falha de NFS-e ou boleto não desfaz a fatura: vira pendência no resumo e no detalhe da fatura, como na rotina.
- Clicar duas vezes não duplica: as travas reconferem dentro da transação e a origem já cobrada sai como "já cobrada".
- **Resumo no fim**: faturas geradas (quantas e valor), enviadas para aprovação, notas emitidas, boletos gerados, e o que ficou de fora com o motivo (desmarcado, já cobrado, aguarda pedido, sem valor, erro na nota ou no boleto, com link).

## 3. Faturas em Contas a receber e na OS (PR2)

- Contas a receber ganha o filtro **Faturas** (as contas que vêm de fatura), sem tela nova de lista.
- Detalhe da fatura no padrão do detalhe do lançamento (Conta Azul): cabeçalho com situação e **um botão com o próximo passo** (Enviar para aprovação, Emitir nota, Gerar boleto ou Informar recebimento); o que está dentro (contratos, OS, orçamentos, cada um com link); itens, retenções e totais; linha do tempo (gerada, enviada, aprovada, nota, boleto, paga); documentos (nota, boleto, PDF do boletim de medição quando houve aprovação).
- Ficha da OS e do orçamento: "Cobrada na fatura" com o número e o link. O estágio FATURADA da OS já é derivado da fatura viva; só muda o texto e o link.

Como ficou no PR2: a aba **Faturas** (`?fatura=1`) ao lado de "Todas as contas"; o detalhe em `/financeiro/faturas/[id]` com o título "Fatura N", situação, cliente, total, a receber, vencimento, a linha do tempo e o próximo passo como o único botão em destaque ("Emitir nota" abre a emissão da NFS-e no quadro de notas); "O que está nesta fatura" com os links. O que ainda diz "Medição" fora do boletim (a lista de medições, a origem "Medição" do filtro, os avisos das ações, a central de notas, o sino) muda no PR3, junto com os redirects.

## 4. Menu e endereços (PR3)

- Sai o item **Medições** do menu. `/financeiro/medicoes` e `/financeiro/medicoes/[id]` redirecionam (redirect temporário no `next.config.ts`, com a query) para Contas a receber filtrado e para o detalhe da fatura.
- "Medição" continua só como nome do documento que o cliente aprova (boletim de medição, página pública e PDF).
- Banco, enums e rotas de API não mudam.

Como ficou no PR3: o item Medições saiu do menu. As telas foram para `/financeiro/faturas` (lista, ficha, nova e editar). `/financeiro/medicoes` sem filtro abre a aba Faturas de Contas a receber; com filtro (o card "Faturas sem nota" da central de notas, favoritos) abre a lista de faturas com o mesmo filtro, que continua sem item no menu. `/financeiro/medicoes/...` redireciona no `next.config.ts`. Na gestão tudo diz "Fatura N" (origem do filtro, avisos das ações, título da emissão da NFS-e, central de notas, Faturamento de contratos). Continuam "Medição": o boletim que o cliente aprova (página pública e PDF), a referência na discriminação da NFS-e, as medições de obra e o histórico já gravado. O sino fica no `header.tsx`, que não foi mexido; os links dele passam pelo redirect.

## 5. Automático opcional (PR4)

- Configurações financeiras: "Faturar o mês sozinho" (desligado por padrão), o dia e o dia de corte. Ligado, a rotina diária roda o mesmo "Gerar faturas" com tudo o que vem marcado e avisa no sino com o resumo.
- SQL aditivo: colunas novas em `configuracoes` com padrão que mantém o comportamento de hoje.

Como ficou no PR4: Configurações › Comercial e financeiro › **Faturar o mês** (permissão Financeiro › Medições).
- **Dia de corte** (1 a 28, padrão 10): o mês que o Faturar o mês abre. Com o mês anterior já faturado, abre o atual, quando ele tem o que faturar; a geração automática segue só o corte.
- **Gerar as faturas sozinho** (desligado): no dia escolhido (1 a 28, padrão 5, horário de Brasília), a rotina diária (`/api/cron/faturar-contratos`) fatura o mês que acabou com tudo o que vem marcado, uma vez por competência. Mês anterior à entrada do contrato no Frivo nunca entra. As faturas saem em nome de quem ligou. Se essa pessoa ficar inativa ou perder a permissão, nada é gerado e o resumo diz o motivo.
- **Aviso:** a pendência "Faturas geradas sozinhas" (Painel de pendências, escopo de quem fatura) fica por 7 dias, com a quantidade e o valor. Se deu erro, leva ao Faturar o mês. A lista do sino fica no `header.tsx`, que esta frente não mexe; aparecer lá é uma linha (`doPainel("faturasAuto")`).
- **SQL:** `prisma/sql/2027-06-10_configuracao_faturar_mes.sql`, aditivo e idempotente.

## Testes que não podem quebrar

`boletos-regressao-inter-pg` (regressão do Inter), `faturamento-travas-pg`, `qa32-cobranca-em-dobro-pg`, `qa49-qa50-medicao-contrato-pg`, `decisoes-medicao-pg/ui`, `contrato-faturamento(-pg)`, `contrato-agrupa-adicionais(-pg)`, `contrato-recorrente-pr3a/pr3b(-pg)`, `qa-r3-faturamento-contratos-pg`, `faturar-avulso(-pg/-ui)`, `faturamento-parcial(-pg/-ui)`, `os-a-faturar(-pg)`, `pedido-cliente-pg`, `nfse-emissao-pg/ui`, `nfse-central-pg`, `boleto-na-fatura(-pg)`, `retencoes`, `medicao-retencoes-ui`, e o e2e `medicao-mes-ja-cobrado`. O PR1 ganha um teste pg do caminho inteiro: duas OS, um contrato e um orçamento do mesmo cliente viram uma fatura; repetir o pedido não cobra de novo; desmarcado fica para o mês seguinte.

## Decisões (pedem resposta do Edione)

1. **Quem exige aprovação.** Não há campo próprio. Proposta: usar o perfil de faturamento do cliente que já existe (`tipoFaturamento = COM_APROVACAO`, "Com aprovação" no cadastro), sem SQL. Consequência: hoje toda medição de contrato passa por aprovação; no "Faturar o mês", cliente sem "Com aprovação" vai direto para a nota. Antes de ligar, os clientes de órgão público, SESI e indústria precisam estar marcados assim.
2. **Agrupar por contrato/local.** Contrato existe no motor (`porContrato`); local (endereço ou unidade) não existe no faturamento. Proposta: no PR1, só "uma fatura por contrato", com um campo novo no cliente (SQL aditivo, desligado por padrão). Local fica para quando houver um caso.
3. **Dia de corte.** Não há configuração. Proposta: fixo "até o dia 10, mês anterior" no PR1; o dia vira configuração no PR4.
4. **Orçamento sem OS.** Proposta: não entra no "A faturar" (não dá para dizer que foi executado); continua faturável pelo "Faturar" do orçamento, como hoje.

## Ajustes depois dos prints do PR2 e do PR3

Sete pontos, sem SQL:

1. A fatura de cliente que não exige aprovação fica **Liberada**. A linha do tempo dela não tem os passos de envio e aprovação. Não há campo para isso: vale quando o cliente não é "Com aprovação", ninguém assinou pelo link e a aprovação foi gravada no mesmo minuto do envio, como o Faturar o mês faz (`faturaSemAprovacao`). Um envio e uma aprovação feitos à mão continuam na linha do tempo. A avulsa segue "A emitir".
2. O "Emitir NFS-e" do quadro de notas fica travado, com o motivo à vista, enquanto a fatura espera a aprovação ou o pedido. É a mesma regra da emissão.
3. O subtítulo do detalhe diz a competência e a origem ("Competência 12/2026 · 1 contrato, 2 OS"). Antes ele repetia o título.
4. O topo do detalhe tem um botão só, o próximo passo. As outras ações ficam em "Mais ações", o mesmo menu das listas.
5. O "Gerar medições do mês" saiu do Faturamento de contratos: o caminho é o "Faturar o mês" do topo. A rota `/api/medicoes/gerar-mes` ficou, porque o e2e do QA-32 a usa.
6. Na aba Faturas de Contas a receber, a conta sem categoria não mostra mais o "—" antes do cliente. Contas a pagar ganhou o mesmo ajuste.
7. Os contratos sem faturamento automático mostram a fatura e a conta no mesmo padrão: o documento e a situação ("Fatura 15 · Liberada", "CR-940 · Recebido").

### Decisão do Edione (17/12): "Aprovada" e "Liberada"

- Cliente "Com aprovação" que aprova pelo link (com ou sem pedido de compra): situação **Aprovada**, com a data da aprovação na linha do tempo, e a fatura segue para a nota. Antes aparecia "Pedido recebido".
- **Liberada** fica só para o cliente que não exige aprovação (`faturaSemAprovacao`).
- Enquanto a fatura aprovada ainda espera o pedido do cliente, continua "Aguardando pedido": a nota só sai depois dele.
- Regra em `rotuloStatusMedicao` (lib/faturamento/fatura.ts); vale para o detalhe, a lista de faturas, o painel de contratos e o boletim.
