# Caçada de defeitos: rotinas automáticas da madrugada (24/12/2026)

Cada rotina foi simulada em base local, com dados fictícios e envio simulado. Nada foi emitido, enviado nem gravado em produção.
A emissão de boleto do Inter não mudou. Nenhum SQL novo.

## Corrigido

| Nº | O que acontecia | O que muda | PR |
|---|---|---|---|
| RM-01 | Empresa com teste vencido, fatura em atraso ou assinatura cancelada (somente leitura) seguia ganhando fatura, conta a pagar e pedido de compra, e os clientes dela recebiam lembrete | Fica fora dessas rotinas. Ao regularizar, a rodada seguinte retoma | #2157 |
| RM-02 | Rotina que não disparou não aparecia em lugar nenhum. A cortada pela Vercel ficava "Rodando" para sempre | `/admin/rotinas` mostra o que fez, "Interrompida" e "Não rodou em…". Quem administra o Frivo recebe aviso no sino e por e-mail, uma vez por dia por rotina | @B |
| RM-03 | Com muitas empresas, a rodada passava do limite de 300 s, e as do fim da lista ficavam sem vez, sempre as mesmas. Em 200 empresas com e-mail de 2,5 s, a régua levava 500 s | Para antes do limite, continua em partes e começa por quem está há mais tempo sem vez | @C |
| RM-04 | Erro de uma empresa em contratos, compras recorrentes, resumo financeiro, IA e orçamentos a fazer não aparecia para o administrador dela | A falha fica no registro da empresa e some quando volta a dar certo | @C |
| RM-05 | O resumo das pendências técnicas que caía no meio não voltava no mesmo dia para quem faltou | Sai só para quem ainda não recebeu | @C |
| RM-06 | Um erro na conferência das faturas do Frivo segurava o aviso do fim do teste, que tem dia certo | Cada passo roda sozinho. A rodada sai como falha e diz quais passos | #2049 |

## Cada rotina, situação por situação

**ok** = já estava certo. **RM** = corrigido nesta caçada. **VR** = corrigido na caçada anterior (`cacada-virada-2.md`). "–" = não se aplica.

| Rotina (Brasília) | Caiu no meio e rodou de novo | Duas ao mesmo tempo | Um dia sem rodar | Empresa com erro | 200 empresas | Serviço fora do ar | Somente leitura ou inativa |
|---|---|---|---|---|---|---|---|
| Faturamento dos contratos (08:23) | ok, retoma da etapa em que parou | ok, uma fatura | ok, até 3 dias depois da virada do mês | RM-04 | RM-03 | ok, 3 tentativas e pendência | RM-01 |
| Contas a receber e a pagar recorrentes (com a de cima) | ok, uma por competência | ok | ok | RM-04 | RM-03 | – | RM-01 |
| Detalhes da cobrança por e-mail (com a de cima) | ok | ok | ok, até 3 dias de atraso | RM-04 | RM-03 | ok, sai no dia seguinte | RM-01 |
| Faturar o mês automático (com a de cima) | ok, retoma depois de 1 h | ok | ok, gera no primeiro dia em que rodar | ok | RM-03 | – | RM-01 |
| Régua de cobrança (09:31, segunda a sábado) | ok, o envio preso sai de novo | ok, uma mensagem | ok | ok | RM-03 | ok | RM-01 |
| Boletos sem resposta do banco (15 em 15 min) | ok, o pedido fica anotado | ok | ok | ok | ok, prazo próprio | ok | só confere o que já saiu |
| Conferência dos boletos (09:13) | ok, só lê o banco | RM-02 | ok | ok | RM-03, começa por outra empresa a cada dia | ok | segue nas ativas |
| Conferência das NFS-e (07:17) | ok | ok | ok | ok | 50 notas por rodada; o sino também consulta | VR-04 | segue nas ativas |
| Notas recebidas (07:07) | ok, a nota fica "A informar" | ok | ok, busca o período que faltou | ok | RM-03 | ok | segue nas ativas |
| Lembretes de orçamento (08:12, segunda a sábado) | ok | ok | ok | ok | RM-03 | ok, a reserva é devolvida | RM-01 |
| Lembretes do pedido do cliente (08:41, segunda a sábado) | ok | ok | ok | ok | RM-03 | ok | RM-01 |
| Avisos de orçamento a fazer (08:47) | ok | ok | ok | RM-04 | RM-03 | ok | segue nas ativas |
| Pendências técnicas (08:37) | RM-05 | ok | ok | ok | RM-03 | RM-05 | segue nas ativas |
| Renovação de ART (08:53) | ok | ok | ok, sai na etapa seguinte | ok | RM-03 | ok | segue nas ativas |
| Pedidos de compra recorrentes (06:17) | ok | ok | ok, um pedido só | RM-04 | RM-03 | – | RM-01 |
| Relatórios agendados (06:51) | VR-02 | ok | VR-02 | ok | ok, já rodava em partes | VR-02 | segue nas ativas |
| Relatórios de serviço em espera (08:05, segunda a sábado) | ok | ok | ok | ok | RM-03 | ok | segue nas ativas |
| Resumo financeiro (07:43) | ok, por pessoa | ok | o resumo do dia perdido não sai depois | RM-04 | RM-03 | ok | segue nas ativas |
| Resumo da manhã (05:02 às 09:02) | ok | ok | o resumo do dia perdido não sai depois | ok | RM-03 | VR-01 | segue nas ativas |
| Frivo IA no nível 3 (07:19) | ok | ok | ok | RM-04 | RM-03 | – | RM-01 |
| Assinatura do Frivo (07:43) | ok | ok | ok, o aviso sai no dia seguinte | RM-06 | sem partes (uma chamada por assinatura) | VR-01 e VR-04 | – |
| Contas em encerramento (08:59) | ok, só lista | ok | ok | ok | – | ok | – |
| Tabela de municípios (08:29) | ok | ok | ok | – | – | ok | – |
| Avisos no celular (agendador externo) | ok | ok | ok | ok | RM-03 | ok | segue nas ativas |

**Retornos e PMOC não têm rotina própria.** O retorno entra em Pendências pela data, na hora em que a tela abre. As visitas do PMOC nascem ao gerar a OS ou pela Frivo IA no nível 3, que está na tabela.

## Fim de semana, feriado, mês fechado e cadastro inativo

- **Domingo:** mensagem de cobrança e lembrete ao cliente não saem. A fatura fica pronta, e o e-mail sai na segunda.
- **Feriado:** as rotinas rodam normalmente. A mensagem ao cliente também sai no feriado (decisão existente: segunda a sábado, das 8h às 20h).
- **Mês fechado:**
  - A conta que nasceria num mês fechado não é criada. O faturamento deixa a pendência com o motivo, e a nota recebida fica "A informar".
  - A fatura de dezembro emitida com atraso em janeiro usa a previsão que já estava lá: o valor e a competência de dezembro não mudam.
- **Fornecedor inativo:** o pedido recorrente nasce sem fornecedor, para a pessoa escolher.
- **Quem ligou a rotina ficou inativo:** a rotina não gera e diz o motivo.
- **Responsável técnico inativo:** o e-mail da ART vai ao próximo responsável ativo.
- **Cliente inativo:** não recebe lembrete de orçamento. O contrato que continua ativo segue sendo faturado, e a dívida segue cobrada. É a regra de hoje e pede decisão (abaixo).

## Decisão pendente

- **Inativar cliente com contrato ativo:** hoje a cobrança continua, e nada avisa quem inativa. Sugestão: manter a cobrança e avisar na hora de inativar ("Há contrato ativo. A cobrança continua até o encerramento do contrato.").

## Limites que ficam

- **Faturamento parado por mais de 3 dias na virada do mês:** a competência anterior não é faturada sozinha. A parcela continua como prevista, e Faturar o mês gera.
- **Aviso de que não rodou:** quem confere é a rodada de outra rotina e o sino de quem usa o sistema. Com o agendador parado e ninguém no sistema, o aviso sai no primeiro acesso.
- **Avisos no celular:** o agendador fica fora do repositório. Sem horário cadastrado, a rotina não entra na conferência de "não rodou".

## Testes

- `rotinas-somente-leitura-pg`: duas empresas iguais, uma em somente leitura.
- `rotinas-vigia-pg`: não rodou, interrompida, falhou, aviso uma vez por dia.
- `rotinas-tempo-pg`: 200 empresas com relógio simulado, partes, fila justa, uma empresa com 200 parcelas.
- `rotinas-situacoes-pg`: mês fechado, cliente inativo, três semanas parada.
- `assinaturas-passos`: um passo com erro não segura os outros.
