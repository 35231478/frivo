# Clique duplo e duas pessoas ao mesmo tempo (23/12/2026)

Em fevereiro o sistema passa a cobrar cliente de verdade. O alvo aqui é toda ação que grava e não pode acontecer duas
vezes, e a edição de uma pessoa por cima da outra. Cada ação da lista recebeu 2, 5 e 20 pedidos no mesmo instante, com
as rotas reais e PostgreSQL local, com dados fictícios.

O esperado em todas: um resultado só, nenhum erro 500 e, para quem chega depois, o próprio resultado ou uma frase clara.

## Lista das ações

"Corrigida" = o teste falhava antes. "Já certa" = passou sem mudança no código.

| Ação | Situação | Prova |
|---|---|---|
| Informar recebimento e pagamento, total | Já certa | financeiro |
| Informar recebimento e pagamento, uma parte | Corrigida (AM-01) | financeiro |
| Estornar, renegociar, parcelar, marcar perda | Já certa | financeiro |
| Transferência entre contas | Corrigida (AM-01) | financeiro |
| Pagar fatura do cartão | Corrigida (AM-01) | usa a regra da transferência; sem teste próprio |
| Tornar recorrente | Corrigida (AM-01) | financeiro |
| Conciliar: linha, lote, novo lançamento e transferência pela linha | Já certa | financeiro |
| Aprovar orçamento (link, equipe, os dois juntos); gerar a OS | Já certa | vendas |
| Faturar orçamento ou OS inteiros; Faturar o mês junto com Faturar | Já certa | vendas |
| Faturar uma parte | Corrigida (AM-02) | vendas |
| Gerar contrato da proposta | Corrigida (AM-02) | vendas |
| Emitir NFS-e | Corrigida (AM-07) | nfse-emissao |
| Entrada e saída manual; material para o veículo | Corrigida (AM-03) | estoque-compras |
| Separar, consumir e devolver o material da OS | Já certa | estoque-compras |
| Receber o pedido de compra inteiro | Já certa | estoque-compras |
| Receber uma parte; Gerar agora do pedido recorrente | Corrigida (AM-03) | estoque-compras |
| Concluir OS no app com o envio repetido; app e escritório juntos | Corrigida (AM-04) | campo |
| Pausar com envio repetido; mudar a situação pelo escritório | Corrigida (AM-04) | campo |
| Material, comentário, despesa e adicional do app | Corrigida (AM-04) | campo |
| Item do cronograma do plano de manutenção | Corrigida (AM-04) | campo |
| Planos do contrato; Reagendar atividades (gera as OS) | Já certa | campo, rotinas |
| Aprovar despesa de campo, uma e em lote | Já certa | folha |
| Fechar comissão | Já certa | folha |
| Fechar o mês da folha | Corrigida (AM-05) | folha |
| Rotinas: faturamento automático, compra recorrente e conferência do boleto, junto com uma pessoa | Já certa | rotinas |

Os testes são `tests/unit/ao-mesmo-tempo-*-pg.test.ts` e `nfse-emissao-pg.test.ts`.

Só com leitura do código, sem prova com pedidos juntos: gerar as OS da obra (a obra fica travada e a etapa tem chave
única), lançar a nota de compra (reserva pela situação) e a régua de cobrança (reserva por parcela e etapa).

## Corrigidas

### AM-01. Lançamento igual em dobro no Financeiro
- **Reproduzir:** dois cliques em "Informar recebimento" de uma parte. Entravam duas baixas de mesmo valor. O mesmo valia para o pagamento parcial e a transferência. "Tornar recorrente" criava uma regra por clique.
- **Correção:** o lançamento igual (conta, valor e data) em menos de 24 horas é recusado com quem registrou e a hora. A tela pergunta se é para registrar outro igual. "Tornar recorrente" aceita uma regra por conta.

### AM-02. Fatura parcial em dobro e contrato com erro 500
- **Reproduzir:** dois cliques em "Faturar parcial" geravam duas faturas. Em "Gerar contrato", quem perdia a corrida via erro interno.
- **Correção:** a parte igual em menos de 24 horas pede confirmação. O contrato já gerado é devolvido a quem chegou depois.
- **Atenção:** 50% e 50% no mesmo dia pede confirmação na segunda.

### AM-03. Estoque e compras
- **Reproduzir:** dois cliques na entrada ou na saída manual moviam o saldo duas vezes. Receber uma parte do pedido entrava duas vezes no estoque e nas contas a pagar. "Gerar agora" criava dois pedidos.
- **Correção:** a mesma pergunta. No estoque manual o intervalo é de 2 minutos, porque repetir a mesma quantidade no dia é comum.

### AM-04. OS, app do técnico e plano de manutenção
- **Reproduzir:** o app sem sinal reenvia a conclusão enquanto a primeira ainda grava. O histórico ganhava duas conclusões, e a pausa entrava em dobro. Material, comentário, despesa e adicional não dobravam, mas o envio repetido voltava com erro ao aparelho.
- **Correção:** cada envio do app é reservado antes de gravar. O repetido espera e recebe o mesmo resultado. A mudança de situação só vale a partir da situação que a pessoa viu.
- **Plano de manutenção:** o item idêntico do cronograma entra uma vez.

### AM-05. Fechar o mês da folha
- **Reproduzir:** muitos pedidos juntos (falhou com 20; com 2 e 5, não). Alguns recebiam erro 500.
- **Correção:** o fechamento espera o outro terminar e devolve o mesmo resultado.

### AM-06. Edição ao mesmo tempo: a mudança do outro sumia
- **Reproduzir:** A abre a conta, B muda o valor e salva, A salva a observação. O valor voltava ao antigo, sem aviso. Conta a receber e a pagar regravavam a tela inteira. Na OS, na atividade e na data da visita, o mesmo campo era trocado sem aviso. Contrato e orçamento já recusavam, mas sem dizer quem mudou, e era preciso refazer tudo.
- **Correção:**
  - O campo que A não mexeu não é regravado: a mudança de B continua.
  - O campo que os dois mudaram mostra "Alterado por Fulano às HH:MM", com o valor de agora. "Salvar mesmo assim" grava; "Voltar" mantém a tela com o que foi digitado.
  - Quem trabalha sozinho não vê aviso. O que o sistema muda na conta (boleto conferido, situação) também não gera aviso.
- **Contrato e orçamento:** a conferência é do documento inteiro, porque os itens são regravados juntos. "Salvar mesmo assim" troca o documento todo.
- **Histórico:** o contrato e o orçamento passam a registrar a edição que não tinha linha própria, uma por pessoa a cada hora.
- **Prova:** `edicao-ao-mesmo-tempo-pg.test.ts` e `edicao-ao-mesmo-tempo.test.ts`. No código anterior, 18 dos 20 casos com PostgreSQL falhavam.
- **Limites:** arrastar a visita na Agenda não pergunta, vale o último movimento. Pedido de compra e equipamento seguem com a recusa que já tinham, sem o nome de quem mudou. Cliente, fornecedor, colaborador, veículo, obra e rascunho da fatura: [35ª volta](cacada-mesmo-cadastro.md).

### AM-07. NFS-e: muitas emissões juntas deixavam a própria emissão sem conexão
- **Reproduzir:** 20 emissões da mesma fatura ao mesmo tempo. Com 2 e 5, certo.
- **Causa:** com a fatura travada, a busca da nota a substituir (#1455) ia por outra conexão com o banco. As demais emissões, na espera da trava, ocupavam as conexões, e uma delas terminava em erro 500.
- **Correção:** a busca usa a mesma conexão da trava. Está no PR de vendas (#1516).
- **Prova:** `nfse-emissao-pg.test.ts`, com 2, 5 e 20. Sem a correção, 2,3 s e erro; com ela, 0,4 s e a frase.

## Boleto do Inter: só leitura, nada alterado

Já protegido:
- A conta fica travada enquanto o banco responde. O segundo clique, ou a rotina junto com uma pessoa, encontra o boleto do primeiro.
- O banco emitiu e a gravação falhou: o sistema tenta gravar de novo; se não der, cancela no banco; se nem isso, mostra o código para cancelar à mão.
- Pago no banco depois da baixa à mão: não entra segunda baixa, e a conta aparece como "Pago no banco e já baixado à mão".

Riscos, por ordem:

1. **Resposta perdida do banco pode virar dois boletos.** `emitirBoletoInter` (`lib/inter-api.ts`) espera 20 segundos. Se o banco registra o boleto e a resposta não chega, o sistema mostra falha e não guarda código nenhum. Emitir de novo cria um segundo boleto para a mesma conta. O cliente pode receber os dois pelo banco (DDA), e o Frivo não conhece o primeiro.
   - **Sugestão:** antes de repetir, consultar no banco as cobranças pelo número da conta (`seuNumero`), que já vai na emissão, e aproveitar a que existir.
   - **Até lá:** depois de "O banco não respondeu", conferir no Internet Banking antes de emitir de novo.
2. **A baixa total à mão não cancela o boleto.** O boleto continua pagável. O aviso de pago em dobro só aparece depois que o dinheiro entrou.
   - **Sugestão:** oferecer o cancelamento do boleto junto da baixa.
3. **Banco lento segura a conta por até 45 segundos.** Quem edita ou baixa a mesma conta nesse intervalo espera, e a espera pode terminar em erro.

## Observação sobre carga
Os testes usam 25 conexões com o banco. Com poucas conexões por instância, 20 pedidos no mesmo segundo podem falhar por
espera de conexão, sem gravar nada em dobro.
