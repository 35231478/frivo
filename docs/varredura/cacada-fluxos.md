# Caçada de defeitos: fluxos de ponta a ponta (22/12/2026)

O alvo é a passagem entre módulos e o caminho de volta, não o interior de cada tela: orçamento, aprovação, OS, fatura,
nota, boleto e recebimento; contrato, cronograma e Faturar o mês; vistoria e orçamento; compra e estoque. Tudo rodou em
base local, com dados fictícios. "Antes" é a master e "depois" é este ramo, os dois em 1440 e 390. Os prints estão em
`docs/varredura/prints/cacada-fluxos/`. Os testes de banco estão em `tests/unit/cacada-fluxos-pg.test.ts`.

## Corrigidos

### FX-01. Fatura cancelada com o boleto ainda valendo no banco
- **Reproduzir:**
  1. Fatura com uma conta a receber e boleto emitido.
  2. Fatura › Mais ações › Cancelar fatura.
  3. A fatura e a conta ficavam canceladas, e o cliente ainda podia pagar o boleto. A trava só existia nas parcelas.
- **Correção:** a conta direta segue a regra da parcela (`cobrancasQueTravamMedicao`). A tela pede para resolver antes no Contas a Receber.
- **Prints:** `antes|depois-cancelar-fatura-boleto-{1440,390}.png`.

### FX-02. Fatura cancelada com a NFS-e autorizada
- **Reproduzir:** cancelar a fatura que já tem NFS-e. Ela cancelava sem dizer nada, e a nota seguia valendo na prefeitura.
- **Correção:**
  - Nota em processamento: recusa e pede para aguardar a resposta.
  - Nota autorizada: a tela avisa o número e só cancela com a confirmação "Nota já cancelada na prefeitura". O Frivo ainda não cancela NFS-e, então recusar sempre seria um beco sem saída. A confirmação fica no histórico da nota.
- **Teste de tela:** `padronizacao-leva8b-ui`.
- **Prints:** `antes|depois-cancelar-fatura-nota-{1440,390}.png`.

### FX-03. Fatura paga cancelada, e cancelamento gravado em partes
- **Reproduzir:** pedir o cancelamento de uma fatura paga (outra aba aberta, ou a API). Ela virava Cancelada com a conta Recebida.
- **Correção:**
  - Fatura paga ou com conta recebida não cancela: o estorno vem antes.
  - Cancelar e informar recebimento rodam cada um numa transação só, com a fatura e as contas trancadas.
- **Mudança de regra:** a Leva 8B tinha registrado que a fatura com conta recebida cancelava. O teste e `docs/padronizacao-leva8b.md` mudaram junto. É a mesma regra que Obras já segue.
- Sem print: a tela já escondia o botão na fatura paga.

### FX-04. Orçamento preso à OS cancelada
- **Reproduzir:**
  1. Orçamento aprovado, que gera a OS.
  2. Cancelar a OS.
  3. Orçamento › Ordem de serviço dizia "OS gerada" com a OS cancelada, sem opção de gerar outra. Reaprovar o orçamento também não gerava.
- **Correção:**
  - A aba informa a OS cancelada e oferece "Gerar OS".
  - A OS nova toma o lugar, e o histórico da antiga diz qual a substituiu.
  - A substituída não reabre: as duas abertas cobrariam o mesmo serviço. A cancelada sem substituta reabre como antes.
- **Teste de tela:** `gerar-os-orcamento-ui`.
- **Prints:** `antes|depois-os-cancelada-orcamento-{1440,390}.png`.

### FX-05. OS cancelada com a fatura do orçamento de pé
- **Reproduzir:** aprovar o orçamento (nascem a OS e a fatura) e cancelar a OS. A trava só olhava a fatura feita pela OS, e a cobrança seguia sem serviço.
- **Correção:** a inativação usa a mesma regra do faturamento (`osJaFaturada`), que conhece a fatura do orçamento de origem.
- **Efeito:** nessa OS, a fatura é cancelada antes.
- **Prints:** `antes|depois-inativar-os-faturada-{1440,390}.png`.

### FX-06. Orçamento reativado com o envio e a aprovação antigos
- **Reproduzir:** cancelar e reativar um orçamento aprovado. O rascunho mostrava a data do envio antigo e "Aprovada pelo cliente", e os lembretes ficavam desligados.
- **Correção:** reativar recomeça o ciclo, como "Voltar para rascunho", e religa os lembretes. A linha do tempo guarda o aceite anterior.
- **Prints:** `antes|depois-reativar-orcamento-{1440,390}.png`.

### FX-07. Boleto cancelado e estorno deixavam a fatura no passo errado
- **Reproduzir:**
  1. Cancelar o boleto na conta a receber: a fatura seguia em "Boleto gerado", sem oferecer outro.
  2. Receber por fora, com o boleto em aberto, e estornar: a fatura voltava a "NF emitida", como se não houvesse boleto.
- **Correção:** "Boleto gerado" vale enquanto existir boleto em aberto em alguma cobrança, ou o link registrado à mão (`lib/financeiro/fatura-boleto-server.ts`). A emissão do boleto não mudou.
- Sem print: depende da resposta do banco. O teste usa um banco simulado.

### FX-08. Previsão de receita de contrato que já saiu de Ativo
- **Reproduzir:** faturar o mês, encerrar ou suspender o contrato e cancelar a fatura. A conta voltava como prevista, sem ninguém para faturar.
- **Correção:** com o contrato fora de Ativo, ou a competência fora da vigência, a conta fica cancelada. Se o contrato voltar a Ativo, a previsão volta.
- Sem print: o efeito é a situação da conta, que o teste confere.

### FX-09. Vistoria fora da fila depois de cancelar o orçamento
- **Reproduzir:** a vistoria pede orçamento, o orçamento é feito e depois cancelado. A OS continuava "orçada" e não voltava a "Orçamento a fazer".
- **Correção:**
  - A pendência passa para outro orçamento válido da mesma OS. Sem outro, volta à fila com prazo novo.
  - Reativar o orçamento fecha a pendência de novo.
  - "Dispensar", com motivo, continua sendo a saída para quem não vai orçar.
- **Prints:** `antes|depois-vistoria-orcamento-cancelado-{1440,390}.png`.

### FX-10. Material preso em "Devolvido" depois de reabrir a OS
- **Reproduzir:**
  1. Separar o material da OS, cancelar a OS e devolver o material ao estoque.
  2. Reabrir a OS.
  3. A separação dizia "Tudo separado" com o material no estoque, e recusava separar ou informar o consumo. A OS ficava fora da fila "A separar".
- **Correção:** ao reabrir a OS, o material devolvido sem consumo volta a "A separar". O saldo não muda, porque a reserva e a devolução já se anularam. A sobra devolvida depois do consumo fica como está.
- **OS já reaberta antes desta correção:** "Desfazer" na tela de devolução resolve.
- **Prints:** `antes|depois-material-os-reaberta-{1440,390}.png`.

### Robô de fluxos
A assinatura usada em `tests/robo/fluxos.mjs` era um PNG inválido, e o app a recusava com razão. O fluxo 2 parava na aprovação. A constante foi corrigida.

## Rodada 3: o ano inteiro de uma empresa

Relógio simulado de 01/01/2027 a 08/01/2028, um dia por vez, com rotas e rotinas de verdade (`tests/unit/ano-inteiro-pg.test.ts`). Oito contratos (reajuste em março, dia 31, trimestral, renovado, encerrado, suspenso, dois do mesmo cliente numa fatura só), PMOC de 2027 renovado para 2028, ART e certificado vencendo, despesa recorrente, relatório mensal e cobrança em atraso. Em 7 dias críticos nenhuma rotina rodou. No dia seguinte rodaram duas ao mesmo tempo e mais uma. Nos prints de "antes", os registros foram criados com o código anterior.

| No fim do ano | Antes | Depois |
| --- | --- | --- |
| Competências sem fatura | 6 (contrato do dia 31 em março; dois contratos do Faturar o mês em janeiro e setembro; 31/12) | 0 |
| Contas do contrato em R$ 0,00 na fatura conjunta | 10 | 0 |
| Relatório mensal que não saiu | 2 (abril e junho) | 0 |
| Fatura, conta, OS ou despesa em dobro | 0 | 0 |

### FX-21. Fatura de dois contratos: tudo na conta de um, R$ 0,00 na do outro
- **Reproduzir:** cliente com dois contratos com itens, de R$ 1.000,00 e R$ 2.100,00. Faturar o mês com os dois. Uma conta ficava com R$ 3.100,00 e a outra com R$ 0,00. Margem, situação e histórico de cada contrato saíam errados.
- **Causa:** a divisão reconhecia o contrato pelo texto "Contrato N", que só o contrato antigo, sem itens, leva na linha.
- **Correção:** cada linha é ligada ao contrato pelo item (descrição e valor). As contas já gravadas não são alteradas.
- **Prints:** `antes|depois-fatura-dois-contratos-{1440,390}.png`.

### FX-22. "Faturar o mês sozinho" perdia o mês se a rotina falhasse no dia
- **Reproduzir:** dia 5 configurado e rotina parada no dia 5. O mês não era gerado nem avisado. O mesmo acontecia quando a rodada parava no meio, depois de marcar o mês como feito.
- **Correção:** gera no próximo dia do mês em que a rotina rodar, uma vez só. A rodada interrompida é retomada depois de uma hora e gera o que faltou. Ligar a opção depois do dia continua sem gerar o mês.

### FX-23. Contrato que fatura no fim do mês, com a rotina parada no último dia
- **Reproduzir:** contrato automático com dia 31 e rotina parada em 31/03. No dia 1º a rotina só olhava abril e março nunca era cobrado.
- **Correção:** até o dia 3, a rotina também olha o fim do mês anterior, se a parcela continua prevista e o contrato não foi salvo depois do dia. Ligar a chave no começo do mês continua sem faturar o mês passado.

### FX-24. E-mail com os detalhes da cobrança: perdido num dia, em dobro no outro
- **Reproduzir:** contrato com "Enviar os detalhes no dia 20" e rotina parada no dia 20: não saía. Com duas rodadas ao mesmo tempo, podia sair duas vezes.
- **Correção:** sai até 3 dias depois, só para a cobrança que já estava em aberto no dia. Uma trava por contrato impede o segundo envio.

### FX-25. Vencimento do contrato em feriado
- **Reproduzir:** contrato com vencimento no dia 21 e "Sábados, domingos e feriados nacionais" em "Postergar". A parcela de abril ficava em 21/04, Tiradentes.
- **Correção:** o ajuste considera os feriados nacionais, como o campo diz. As parcelas já gravadas ficam na data delas até a regra de vencimento do contrato ser alterada. Despesa e receita recorrentes seguem só o fim de semana, como o campo delas.
- **Prints:** `antes|depois-contrato-vencimento-feriado-{1440,390}.png`.

### FX-26. Relatório agendado que caía no dia da falha não saía
- **Reproduzir:** relatório mensal no dia 1º e rotina parada em 01/05. O de abril nunca era enviado.
- **Correção:** sai até 3 dias depois, com o período do dia certo e uma vez só.

### FX-27. Um passo da rotina de contratos derrubava os seguintes
- **Reproduzir:** erro ao empurrar as despesas recorrentes. O faturamento dos contratos, os e-mails e o Faturar o mês não rodavam naquele dia.
- **Correção:** cada passo roda por si. A rodada responde erro no fim, com o nome do passo que falhou.

### FX-28. Cobrança vencida avisada como "vence hoje"
- **Reproduzir:** cobrança vencida em 06/10 e detalhes no dia 20. O cliente recebia "cobrança vence hoje" em 20/10.
- **Correção:** depois do vencimento, sai o modelo "Cobrança em atraso", também no lembrete do dia que só sai no dia seguinte.

### Conferidos no ano, sem defeito
- Reajuste em março, renovação, encerramento, suspensão e volta: cada competência uma vez, com o valor certo.
- PMOC: uma OS por mês nos dois anos. Em junho a anual substitui a mensal, que é a regra do cronograma.
- Virada do ano: previsões, despesas e numeração seguem sem repetir. Certificado digital: a contagem de dias está certa antes e depois de vencer.
- O aviso de ART sai em dobro com duas rodadas ao mesmo tempo. A correção está no [PR 1325](https://github.com/35231478/frivo/pull/1325) e não foi repetida aqui.

## Conferidos, sem defeito
- Contrato › previsão › Faturar o mês › cancelar › faturar de novo: mesma conta e mesmo valor, sem duplicar.
- Contrato suspenso e reativado: as previsões saem e voltam uma vez só.
- Conta da fatura cancelada à mão, e depois a fatura: a competência volta ao Faturar o mês.
- Compra: a NF importada e lançada dá entrada no estoque e gera uma conta a pagar por duplicata.
- Separar, consumir, devolver a sobra e desfazer cada passo: o saldo do estoque volta ao valor inicial.
- OS cancelada com material já consumido: a baixa fica, porque o material foi usado. O acerto é pelo ajuste de estoque.

## Registrados, sem correção aqui
- **Pedido de compra com NF vinculada** pode ser cancelado. Travar deixaria sem saída o pedido recebido em parte, então ficou como está.
- **Cancelar NFS-e pelo Frivo** ainda não existe. Quando existir, a confirmação do FX-02 pode virar o cancelamento da própria nota.

---

# Rodada 2: produto avulso no estoque e os fluxos que faltavam

Obra com etapas e medição, contrato (parcela com valor próprio, reajuste, suspensão, renovação, locação), retorno e
garantia, despesa de campo até o reembolso, pedido recebido em partes, portal do cliente até a fatura, duas pessoas no
mesmo registro, voltar e recarregar. "Antes" é o ramo da rodada 1. Testes: `qa38-produto-avulso-pg`,
`qa38-produto-fora-separacao` e `cacada-fluxos-2-pg`, em `tests/unit/`.

## QA-38. Produto avulso do orçamento e o estoque
- **Com OS:** o produto com controle de estoque entra na separação, e o consumo baixa o saldo.
- **Sem OS:** a venda baixa ao faturar. Cancelar a fatura devolve.
- **Nunca em dobro:** gerar a OS depois de faturar devolve a baixa da venda. Cancelar essa OS volta a baixar como venda.
- **Não muda:** produto sem controle de estoque e empresa sem o módulo Estoque.
- **Regras a conhecer:**
  - Faturamento em partes baixa o produto inteiro na primeira parte, e só devolve com todas canceladas.
  - Onde a empresa exige o consumo para concluir a OS, o produto avulso também conta.
  - A medição de contrato não baixa produto avulso.
- **Sem SQL:** na OS que já existia, o produto sem material aparece como "fora da separação". Alterar o item na OS cria o material.
- **Prints:** `antes|depois-produto-avulso-separacao-{1440,390}.png` e `antes|depois-venda-sem-os-estoque-{1440,390}.png`.

## Corrigidos

### FX-11. Valor combinado só para uma parcela não chegava à fatura
- **Reproduzir:**
  1. Contrato de R$ 1.000,00. Mudar o valor para R$ 1.500,00 "apenas para a parcela prevista".
  2. Contas a Receber mostra R$ 1.500,00. Faturar o mês mostra e fatura R$ 1.000,00.
  3. Suspender e reativar o contrato, ou cancelar a fatura, também perdia o valor.
- **Correção:** a fatura, a linha do Faturar o mês, a reativação e o cancelamento leem o valor da parcela. O valor novo para todas as próximas passa por cima.
- **Efeito:** a previsão em aberto de um mês passado, com o valor de antes de uma troca, é faturada pelo valor que Contas a Receber mostra.
- **Prints:** `antes|depois-parcela-valor-proprio-{1440,390}.png`.

### FX-12. Duas pessoas no mesmo contrato ou orçamento
- **Reproduzir:**
  1. Abrir a edição do contrato em duas máquinas. Uma reajusta para R$ 1.100,00.
  2. A outra salva a tela antiga: o contrato voltava a R$ 1.000,00, sem aviso.
  3. No orçamento, dava para gravar um valor novo depois de a outra pessoa enviar ao cliente.
- **Correção:** salvar confere se o registro mudou desde a abertura. Se mudou, recusa e pede para recarregar. O que foi digitado continua na tela.
- **Prints:** `antes|depois-contrato-duas-pessoas-{1440,390}.png`.

### FX-13. Pedido recebido em parte perdia o recebimento ao ser editado
- **Reproduzir:** pedido com NF parcial. Editar e tirar o item já recebido, ou baixar a quantidade para menos que o recebido. O vínculo com a NF sumia e a situação ficava errada.
- **Correção:**
  - O item recebido não sai nem fica abaixo do recebido. Para isso, a NF é desvinculada antes.
  - A situação é recalculada: baixar ao que já chegou conclui o pedido.
  - Editar e cancelar ao mesmo tempo não se atropelam.
- **Prints:** `antes|depois-pedido-recebido-em-partes-{1440,390}.png`.

### FX-14. Conta do reembolso cancelada por fora da despesa
- **Reproduzir:** aprovar a despesa de campo e cancelar a conta em Contas a Pagar, ou mudar o valor dela. A despesa seguia "Aprovada" para sempre, sem pagamento, ou com valor diferente da conta.
- **Correção:** cancelar e mudar o valor são feitos pela despesa (desaprovar), inclusive na ação em lote.
- **Prints:** `antes|depois-reembolso-cancelado-{1440,390}.png`.

### FX-15. Retorno confirmado preso à OS cancelada
- **Reproduzir:** retorno programado, OS gerada e depois cancelada. O retorno seguia "Confirmado" e não voltava para a fila.
- **Correção:** cancelar a OS ou o orçamento devolve o retorno a Previsto ou Adiado. Reabrir confirma de novo, se ninguém o confirmou por outro caminho.
- **Prints:** `antes|depois-retorno-os-cancelada-{1440,390}.png`.

### FX-16. Etapa ou item já medido saía da obra
- **Reproduzir:** obra com R$ 6.000,00 medidos na etapa Dutos. Excluir a etapa, ou baixar o valor dela. O contratado caía abaixo do que já foi medido.
- **Correção:** a etapa medida não é excluída nem muda de valor, e o item medido não sai da planilha. Cancelar a medição libera.
- **Prints:** `antes|depois-obra-etapa-medida-{1440,390}.png`.

### FX-17. "Sair sem salvar?" depois de salvar o contrato
- **Reproduzir:** editar o contrato, "Salvar e continuar" e ir para outra tela, ou voltar pelo navegador logo depois de salvar. A pergunta aparecia com tudo já salvo.
- **Correção:** salvar o contrato avisa a trava de saída.
- **Prints:** `antes|depois-contrato-salvo-sair-{1440,390}.png`.

### FX-18. Duas pessoas confirmavam o mesmo retorno
- **Reproduzir:** duas pessoas em "Cliente confirmou" no mesmo retorno. Nasciam duas OS, ou dois orçamentos.
- **Correção:** a segunda recebe o aviso de que o retorno já foi confirmado, e nada é criado.
- **Prints:** `antes|depois-retorno-em-dobro-{1440,390}.png`.

### FX-19. Garantia da obra com a data da entrega desfeita
- **Reproduzir:** obra entregue com garantia de 12 meses. Reabrir a execução e entregar meses depois. O termo mostrava a data nova e os equipamentos, a antiga.
- **Correção:** reabrir a execução retira a garantia que a obra deu, e a nova entrega a aplica de novo. A garantia do fabricante fica.
- **Prints:** `antes|depois-obra-reaberta-garantia-{1440,390}.png`.

### FX-20. Recebimento pela fatura fora do extrato
- **Reproduzir:** Fatura › Informar recebimento, com a cobrança sem conta bancária. A fatura ficava paga e o dinheiro não aparecia em nenhuma conta nem no extrato.
- **Correção:**
  - A tela pede a "Conta de recebimento", já preenchida com a da cobrança ou a padrão da empresa. Sem conta, não recebe. É a regra de Contas a Receber.
  - A data inválida ou futura é recusada também no servidor.
  - Receber pela fatura exige também a permissão de Contas a Receber. Sem ela, o botão não aparece (decisão do dono).
- **Prints:** `antes|depois-fatura-conta-recebimento-{1440,390}.png`.

## Conferidos, sem defeito
- Renovar o contrato duas vezes ao mesmo tempo: uma renovação só. Locação segue o mesmo fluxo dos outros tipos.
- Aprovar o orçamento duas vezes: uma OS e uma fatura.
- Portal: o chamado aceito por duas pessoas gera uma atividade. Conferido e faturado duas vezes, sai uma fatura. A situação aparece certa no portal em cada passo.
- Receber e pagar a mesma conta duas vezes ao mesmo tempo: a segunda é recusada.
- Despesa de campo: aprovar, pagar e desaprovar. A despesa paga pede o estorno antes.
- Pedido concluído não aceita outra NF.
- Voltar para a edição do contrato depois de salvar mostra os dados novos.

## Registrados, sem correção aqui
- Cancelar a mesma OS duas vezes no mesmo instante grava a linha do histórico em dobro. A situação fica certa.
- O item da planilha já medido pode ter a quantidade reduzida, e a tela mostra o saldo negativo. É a regra atual da medição.
