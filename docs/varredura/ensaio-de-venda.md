# Ensaio de venda: 14 meses de 12 empresas fictícias

24/12/2026. Asaas simulado (sem chave), banco local, 440 dias com a data avançando dia a dia e a rotina diária rodando.
Nada real: nem cobrança, nem e-mail, nem nota. O sistema foi o de verdade (build de produção), por HTTP e pelo navegador
em 1440 e 390.

## Quem viveu o quê

| Empresa | Percurso |
| --- | --- |
| Brisa Pix | teste de 30 dias, assina, Pix todo mês em dia |
| Retorno Tardio | teste acaba sem assinar, volta 7 semanas depois com boleto |
| Fundador Um | FUNDADOR: 60 dias, preço garantido 12 meses, reajuste depois da garantia |
| Verão Vinte | cupom de 20% por 3 meses e a volta ao preço cheio |
| Menos Cem | cupom de R$ 100 por mês, isenta no meio, volta a assinar |
| Casa Isenta | isenta do começo ao fim |
| Cartão Teimoso | cartão recusado: uma vez passa em 5 dias, outra em 12 (bloqueia e volta) |
| Boleto Atrasado | boleto pago com 2 a 35 dias de atraso |
| Sobe e Desce | troca de plano no meio do mês, para cima e para baixo |
| Reajuste Anual | um reajuste marcado e cancelado, outro aplicado |
| Vai e Volta | cancela, usa até o fim do mês pago, bloqueia, volta, cancela de novo |
| Estorno e Disputa | estorno, contestação ganha, contestação perdida |

## O que foi conferido e está certo

- **Dinheiro:** 145 faturas pagas. O "Recebido por mês" do painel bateu no centavo em todos os meses, inclusive com
  estorno, contestação e contestação ganha.
- **Acesso:** a fase de cada empresa bateu todos os dias com uma conta feita à parte. Bloqueada, todo o resto recusa
  gravação e nada some. Pagou, voltou na hora.
- **Dados:** nenhum dado perdido em nenhuma fase. A exportação saiu completa com o teste acabado, com a assinatura
  cancelada e na saída.
- **Nota da mensalidade:** toda fatura paga teve a sua. As duas estornadas aparecem no painel com o motivo.
- **E-mails:** 17, um por assunto, no dia certo. Quem já assinou não recebe "assine".

## O que estava errado

| # | Defeito | Situação |
| --- | --- | --- |
| 1 | Técnico preso no meio da OS quando a assinatura passa da carência: perdia os botões e a fila do aparelho era recusada | Corrigido |
| 2 | Fatura gerada até 40 dias antes do fim do desconto ou do reajuste saía com o preço antigo até 7 dias antes; o boleto pago cedo entrava errado | Corrigido |
| 3 | Um dia sem a rotina diária fazia sumir o e-mail de 7, 3 ou 1 dia do fim do teste | Corrigido |
| 4 | No painel, o teste que acabou sem assinar contava como atrasado ("31 dias de atraso"), sem fatura nenhuma | Corrigido |
| 5 | Depois de trocar de plano, o "Valor original" era o do plano anterior; com o mês contestado, a tela mostrava o mês passado como atual | Corrigido |

Cada assunto tem o seu PR: 1, 2, 3, e 4 e 5 juntos.

A receita por mês do painel muda 7 dias antes do fim do desconto ou do reajuste, junto com o valor no Asaas. É o valor da
próxima fatura, não um erro.

## Preço, prazo e regra: para o Edione decidir

Nada abaixo foi mudado.

| Hoje | Recomendação |
| --- | --- |
| Trocar de plano no meio do mês não cobra nem devolve diferença. Quem desce perde a IA e as licitações na hora, com o mês já pago | Subir: na hora, como está. Descer: valer só na próxima fatura |
| Trocar de plano muda também a fatura já vencida para o preço novo | Fatura vencida fica no preço de quando venceu |
| Cancelar zera a fatura vencida, e assinar de novo dá mais 7 dias de uso sem pagar. Dá para repetir | Para quem saiu devendo, liberar só depois de pagar a primeira fatura |
| Tirar a isenção deixa a empresa usando sem prazo até ela escolher um plano | Dar um prazo na hora de tirar, por exemplo 7 dias |
| Quem vence no dia 31 e cancela depois de pagar fevereiro usa até 27/03, e não até 30/03 | Contar até a véspera da fatura seguinte |
| O Frivo não manda e-mail de cartão recusado, fatura vencida, data do bloqueio, teste acabado nem cancelamento confirmado. O Asaas avisa só sobre a fatura | Dois e-mails novos: "somente leitura a partir de tal dia" e "assinatura cancelada, uso até tal dia" |
| Bloqueada, as rotinas automáticas da empresa (lembretes, contratos) continuam rodando | Manter nos primeiros 30 dias e depois pausar |
| Estorno não cancela a nota sozinho: o painel avisa e o cancelamento é no Asaas | Manter manual enquanto forem poucos |
| Conta em encerramento também bloqueia o técnico em campo | Usar a mesma regra do atraso: terminar a OS começada |

## Limite do ensaio

Sem a chave, o Asaas é simulado. Ficam para o ambiente de teste do Asaas: a fatura que muda de valor depois de o boleto
ter sido registrado, as novas tentativas do cartão e a emissão da nota pela prefeitura.
