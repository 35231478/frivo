# Caçada de defeitos: virada do ano, fim de mês, rotinas e serviços fora do ar (24/12/2026)

O alvo é o que entrou nos pacotes R a Z. Tudo rodou em base local, com dados fictícios. Nada foi emitido, enviado nem gravado
em produção. O que já estava corrigido (DT-01 a DT-13) está em `cacada-datas.md`.

## Corrigidos

### VR-01. E-mail com o provedor lento ou fora do ar (#2012)
- **O que acontecia:** a tela girava sem prazo, a mensagem de erro vinha em inglês, e a rotina marcava como avisado quem não recebeu nada (fim do teste, fim do desconto, reajuste e resumo da manhã).
- **Correção:** prazo de 12 s (30 s com anexo), uma nova tentativa com a mesma chave (o cliente nunca recebe duas vezes) e frase que diz o que fazer. O aviso que não saiu volta na rodada seguinte.
- **Testes:** `correio-lento.test.ts`, `resumo-manha-pg`, `assinatura-plano-pg`, `assinatura-cupons-pg`, `assinatura-reajuste-pg`.

### VR-02. Relatório agendado repetia ou se perdia (#2013)
- **Reproduzir:** a rotina cai depois de mandar para parte das pessoas; a retomada mandava de novo para todas. Com o correio fora do ar no dia do envio, aquele período não saía mais.
- **Correção:** a retomada segue só com quem falta. O correio fora do ar é tentado no dia seguinte, por até 3 dias, com o período original.
- **Testes:** `agendador-relatorios-pg.test.ts`.

### VR-03. Celular com o dia ou a hora errados (#2048)
- **Reproduzir:** celular um dia atrasado: a OS de hoje virava "Agendada para…" e perdia o Cheguei. Um dia adiantado: o servidor recusava o checklist do veículo e o app o descartava. Hora errada: a contagem de estoque gravava a hora do aparelho.
- **Correção:** a tela usa a hora acertada pelo servidor. A fila sem sinal continua guardando a hora do aparelho, e o acerto é feito no envio.
- **Limite:** se o relógio ficou errado e o app ainda não falou com o servidor desde então, a diferença não é conhecida.
- **Testes:** `app-relogio-errado-ui.test.ts`, `estoque-contagem.test.ts`.

### VR-04. PlugNotas ou Asaas fora do ar parava a rotina inteira (#2049)
- **O que acontecia:** a rotina esperava o prazo em cada nota ou assinatura, estourava o tempo dela e não chegava ao que vinha depois.
- **Correção:** para na terceira falta de resposta seguida e continua com o que não depende do serviço. O resto fica para a rodada seguinte.
- **Testes:** `fora-do-ar-na-rotina.test.ts`, `nfse-webhook-pg.test.ts`.

### VR-05. Feriado cadastrado pela empresa não aparecia na Agenda nem na Linha do tempo (#2014)
- **Reproduzir:** cadastrar o Carnaval em Configurações › Feriados e abrir a Agenda. O prazo de atendimento já respeitava a data, mas as duas telas só mostravam os feriados nacionais.
- **Testes:** `feriados-pg.test.ts`, que abre as duas telas.

### VR-06. Data no fuso do aparelho (#2015)
- **Onde:** histórico de reajustes de preço, histórico de envios da ART, histórico da assinatura e o "hoje" dos cupons e do reajuste das assinaturas.
- **Reproduzir:** em Manaus ou no Acre, um registro das 00h30 de 01/01 aparecia em 31/12.
- **Testes:** `data-sem-fuso.test.ts` reprova qualquer data formatada sem dizer o fuso.

### VR-07. Vigência no relatório Situação dos contratos (#2016)
- **Reproduzir:** contrato de 31/08/2026 a 27/02/2027 aparecia com 5 meses, e são 6. Só o texto estava errado.
- **Testes:** `vigencia-fim-de-mes.test.ts`.

### VR-08. Equipe hoje: "Em execução desde 08:00" numa visita de dias antes (#2106)
- **Reproduzir:** visita iniciada em 24/12 e ainda aberta em 01/01. O cartão do Início mostrava só a hora, como se fosse de hoje.
- **Correção:** a visita que começou em outro dia mostra o dia ("desde 24/12"), como a Operação do dia e a Agenda.
- **Testes:** `virada-visita-em-curso-pg.test.ts`.

### VR-09. Dois testes que falhariam na virada (#2062)
- **`vendas-relatorios-pg`:** falharia em qualquer PR a partir de 29/12/2026, porque uma conta fictícia vence em 28/12. O teste ficou parado em 21/12/2026.
- **`cacada-fluxos-pg` (FX-08):** falhava das 21h à meia-noite do último dia do mês, por usar o mês em horário universal.

### VR-10. Mais três testes que caíam das 21h à meia-noite
- **Reproduzir:** a suíte com o relógio em 31/12 às 21h05. O produto estava certo; os testes usavam o dia do horário universal.
- **`faixas-acompanham-pesquisa-pg`:** caía toda noite. **`app-ficha-equipamento-ui`:** só em 31/12. Os dois corrigidos no #2174. **`assinatura-cupons-ui`:** toda noite, a partir do #2015 (corrigido nele).

## Suíte de testes nos instantes da virada

PostgreSQL local, com o relógio do sistema e do banco no mesmo instante.

| Relógio | O que rodou | Resultado |
|---|---|---|
| 31/12/2026, a partir das 20h50 | 2.714 arquivos (29.262 testes) | Três arquivos caíram, só depois das 21h. Erro do teste, não do produto |
| 31/12/2026, 21h05 | 2.714 arquivos | Caíram o FX-08 (VR-09) e os três do VR-10, por erro do teste. Outros dez, atingidos pelo banco ainda subindo, passaram na repetição |
| 01/01/2027, 00h01 | 289 dos 1.154 arquivos que dependem de data | Nenhum defeito. Um teste pesado (5 mil receitas) estourou o prazo com a máquina cheia |
| 31/12/2026, 23h59 | 14 dos 1.154 | Nenhum defeito. `comissoes-pg` caiu porque o mês virou no meio dele; antes da meia-noite passa |
| 01/01/2027, 03h05 | Não rodou | Encerrado para poupar a máquina. Telas e rotinas foram conferidas nesse horário |

Os que caíram às 20h50: `app-ficha-equipamento-ui` (#2174) e `assinatura-cupons-ui` (#2015), já descritos no VR-10, e
`nfse-rascunho`, que usava o ano universal e já está corrigido no #1948.

## Conferido e certo

- **Telas nos cinco instantes:** as 213 telas do painel sem parâmetro e sete filtros de período (Este ano, Este mês, Esta semana, Hoje). Entre 20h50, 21h05 e 23h59 de 31/12 nenhuma muda de dia. Às 00h01 de 01/01, 69 passam para janeiro ou 2027, e às 03h05 nada mais muda. Faturar o mês continua em dezembro por causa do dia de corte.

- **Robô das rotinas (`tests/robo/rotinas.mjs`):** 1.620 verificações em 21 instantes, de 21/12/2026 a 29/02/2028, sem defeito.
- **Numeração:** a sequência é contínua, sem ano. Nada muda em 01/01.
- **Dias 28 a 31:** soma de meses (dez funções), competências do contrato, vencimento da folha, prévia de vencimentos, venda avulsa e período dos relatórios agendados, em 2027 e em 2028, com 29/02, Sexta-feira Santa e feriado no vencimento.
- **Férias:** são só a situação do colaborador, sem data de início nem de fim. Não há conta de data para errar, e ninguém volta das férias sozinho.
- **Rotinas:** todas foram lidas para o caso de rodar duas vezes, faltar um dia ou cair no meio. As que tinham defeito estão acima.

## O que a pessoa vê com o serviço fora do ar

| Serviço | Na tela | O que o sistema tenta de novo |
|---|---|---|
| E-mail (Resend) | "O serviço de e-mail está fora do ar ou lento. Tente de novo em alguns minutos." | Uma vez na hora, com a mesma chave; nas rotinas, na rodada seguinte |
| Nota (PlugNotas) | "O PlugNotas não respondeu a tempo. Tente de novo." | A nota fica em envio e é consultada todo dia; nunca é emitida de novo sem confirmação |
| Banco (Inter e Itaú) | "O banco não respondeu em N s." | A conferência diária só lê. O boleto do Inter não foi tocado |
| WhatsApp (Meta) | "Não foi possível falar com a Meta agora. Tente de novo em instantes." | A rotina não reenvia sozinha o que ficou sem resposta: a mensagem pode ter saído |

## Limites que ficam

- **Empresa em outro fuso (Manaus, Acre):** o sistema inteiro usa o dia de Brasília. Às 23h30 em Manaus já é o dia seguinte no Frivo. O fuso por empresa pede coluna nova e decisão do Edione.
- **Domingo:** a régua, os lembretes e os relatórios em espera não rodam no domingo. Na régua, o sábado já cobre a parcela que vence no domingo.
