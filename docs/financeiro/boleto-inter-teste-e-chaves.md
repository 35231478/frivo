# Boleto do Inter: o teste pela tela e as proteções

Vale para a correção dos pontos 1 (boleto em dobro), 2 (nova tentativa no mesmo dia) e 5 (muitos ao mesmo tempo).
Substitui o roteiro de terminal e o SQL das chaves. Tudo é feito pelo administrador, em
**Configurações › Integrações bancárias › Banco Inter › Proteção da emissão**.

Nada liga sozinho. Com as proteções desligadas, a emissão é a de sempre.

## Antes

1. SQL `prisma/sql/2027-07-13_inter_teste_emissao.sql` aplicado (uma tabela nova).
2. Banco Inter ligado, em **Produção**. Em Sandbox ou desligado, o teste não existe.
3. Dados da empresa com CEP, endereço, cidade e UF: o boleto de teste sai no CNPJ dela.

## O teste

1. **Testar a emissão** › **Começar o teste** › **Emitir boletos de teste**. A confirmação mostra o custo.
2. Deixar a janela aberta por uns 15 minutos. Fechada, o teste para. **Continuar o teste** segue de onde parou.
3. Ler o resultado.

| Etapa | O que o Frivo faz |
|---|---|
| Pedir o boleto | Um boleto de R$ 2,50, vencimento em 10 dias, com número reservado (15 números que começam com 99) |
| Encontrar na busca do banco | Procura de 30 em 30 segundos e mede quanto demorou |
| Repetir o pedido | Uma vez, a partir de 10 minutos, com os mesmos dados. É a hora em que a proteção repetiria |
| Contar os boletos | Espera o tempo que o primeiro levou para aparecer e conta de novo |
| Cancelar os boletos de teste | Todos, inclusive um que o banco tenha criado sem avisar |

Os boletos de teste não entram em contas a receber, caixa, e-mail nem relatório. No pior caso são três: o terceiro só
existe quando a janela fica fechada por mais de 27 minutos antes da repetição, e o teste precisa de um pedido novo.

## O resultado

| Resultado | Quando | O que fazer |
|---|---|---|
| **Pode ligar** | O boleto aparece na busca em até 3 horas, e a repetição devolve o mesmo boleto ou é recusada | Ligar a primeira proteção |
| **Não pode ligar** | A repetição cria outro boleto, a busca não mostra em 3 horas ou os campos são outros | Mandar o texto do resultado para ajuste |
| **Teste sem conclusão** | O banco recusou o boleto, não respondeu à repetição ou a janela ficou fechada no prazo | Resolver a causa e testar de novo |

O texto do resultado traz só nomes de campos e a resposta do banco. Pode ser copiado para o chat.

Se um boleto não for cancelado em cinco tentativas, a janela mostra o código e o botão **Cancelar de novo**.

## Ligar, uma por vez

Antes de tudo, a chave geral: criar `BOLETO_INTER_CONFIRMAR` com o valor `1` na Vercel (Production) e publicar de novo.
Sem ela, a tela não deixa ligar.

| Ordem | Proteção | Coluna |
|---|---|---|
| 1 | Pesquisar no banco antes de repetir | `boleto_confirmar` |
| 2 | Tentar de novo no mesmo dia | `boleto_nova_tentativa` |
| 3 | Fila para muitos boletos | `boleto_fila` |

A segunda e a terceira só ligam com a primeira ligada. O melhor é esperar alguns dias entre uma e outra.
Um teste novo com resultado diferente de "Pode ligar" tira a liberação para ligar. O que já está ligado continua.

## Desligar

A segunda e a terceira desligam a qualquer hora. A primeira só desliga depois das outras, e sem boleto esperando o
banco: desligada, a rotina não procura mais. A tela diz quantos esperam.

A chave geral da Vercel só sai com a primeira proteção desligada em todas as empresas.

Quem ligou, desligou ou testou fica em **Configurações › Histórico**, no tipo "Integrações bancárias".
