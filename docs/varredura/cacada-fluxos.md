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
- **Correção:** ao reabrir a OS, à mão ou pelo contrato que volta a Ativo, o material devolvido sem consumo volta a "A separar". O saldo não muda, porque a reserva e a devolução já se anularam. A sobra devolvida depois do consumo fica como está.
- **OS já reaberta antes desta correção:** "Desfazer" na tela de devolução resolve.
- **Prints:** `antes|depois-material-os-reaberta-{1440,390}.png`.

### Robô de fluxos
A assinatura usada em `tests/robo/fluxos.mjs` era um PNG inválido, e o app a recusava com razão. O fluxo 2 parava na aprovação. A constante foi corrigida.

## Conferidos, sem defeito
- Contrato › previsão › Faturar o mês › cancelar › faturar de novo: mesma conta e mesmo valor, sem duplicar.
- Contrato suspenso e reativado: as previsões saem e voltam uma vez só.
- Conta da fatura cancelada à mão, e depois a fatura: a competência volta ao Faturar o mês.
- Compra: a NF importada e lançada dá entrada no estoque e gera uma conta a pagar por duplicata.
- Separar, consumir, devolver a sobra e desfazer cada passo: o saldo do estoque volta ao valor inicial.
- OS cancelada com material já consumido: a baixa fica, porque o material foi usado. O acerto é pelo ajuste de estoque.

## Registrados, sem correção aqui
- **Produto avulso do orçamento** não entra na separação da OS, então não baixa o estoque. É o QA-38, já conhecido, que hoje mostra um aviso. Mudar isso passa a exigir o consumo antes de concluir a OS, e pede decisão.
- **Pedido de compra com NF vinculada** pode ser cancelado. Travar deixaria sem saída o pedido recebido em parte, então ficou como está.
- **Cancelar NFS-e pelo Frivo** ainda não existe. Quando existir, a confirmação do FX-02 pode virar o cancelamento da própria nota.
