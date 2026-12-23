# Caçada de defeitos: Assinatura do Frivo (23ª volta)

Base de QA (empresas fictícias, apagadas no fim) e um Asaas falso local: nada saiu para o Asaas de verdade. Varridos: Configurações › Plano e faturamento e Admin › Assinaturas (empresas, planos e cupons), com o teste grátis, a cobrança, os avisos do Asaas, as rotinas diárias, o reajuste, o cancelamento, a volta e os limites do plano, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| V1 | Tirar a isenção travava a empresa na hora quando o teste grátis dela tinha acabado durante a isenção, apesar de a tela dizer "Nada é cobrado antes de assinar" | Dar teste grátis › Isentar › deixar passar o fim do teste › Tirar isenção | A empresa segue em uso normal e escolhe o plano. Se o teste ainda corre, ele volta, com os avisos do fim e o Prorrogar teste |
| V2 | "Receita por mês" e "Assinantes" contavam quem não tem mais assinatura: a empresa que assinou, foi isentada e voltou sem assinar | Empresa que paga › Isentar › Tirar isenção › ver o resumo | Só conta quem tem assinatura ativa no Asaas |
| V3 | "Atrasados" contava a empresa cancelada, que não deve nada, para sempre | Cancelar uma assinatura › passar do "uso até" › ver o resumo | A cancelada fica fora de "Atrasados" e de "só leitura" |
| V4 | Em empresa cancelada, o menu oferecia Prorrogar teste, que sempre dava erro, e não oferecia Dar teste grátis, que o sistema aceita | Empresa cancelada e já somente leitura › Ações | Sai o Prorrogar teste e entra o Dar teste grátis |
| V5 | Cancelar assinatura, em empresa só com a cobrança ligada e sem assinar, deixava a empresa somente leitura na hora | Ligar cobrança › Cancelar assinatura | A ação fica desabilitada, com o motivo, e o servidor também recusa. Para usar sem cobrança, Isentar |
| V6 | A data do estorno mudava todo dia e o aviso de estorno nunca saía do painel: a conferência diária regravava a fatura sem ela ter mudado | Fatura estornada › rodar a rotina diária da assinatura | A fatura que não mudou não é regravada. A data fica a do estorno e o aviso sai em 90 dias |
| V7 | A cobrança negativada que o cliente pagou (recuperada no Asaas) continuava vencida, e a empresa, travada | Aviso do Asaas com a cobrança em "DUNNING_RECEIVED" | A fatura fica paga e o acesso volta |
| V8 | Cupom só de dias de teste, em empresa que já assinou, dizia "Cupom aplicado", não dava nada e gastava uma vaga e o único cupom da empresa | Cupom com dias e sem desconto › Aplicar cupom em empresa assinada | Recusado, com o motivo. Nada é gasto |
| V9 | Com cupom de desconto sem prazo, a faixa e a tela mostravam o reajuste pelo preço cheio, e o e-mail e a cobrança iam com o desconto | Cupom de 20% sem prazo › Reajustar preço para R$ 800,00 › abrir Plano e faturamento | Mostra R$ 640,00, o mesmo valor do e-mail e da cobrança |
| V10 | Reajustar preço abria com uma data que o servidor recusava, em empresa com desconto por alguns meses | Cupom de 20% por 6 meses › Reajustar preço | A janela já abre na primeira data que vale, depois do desconto |
| V11 | Um novo teste grátis começava com os pedidos à Frivo IA já gastos: contavam os pedidos feitos antes dele | Empresa com cobrança ligada que usa a IA › Dar teste grátis | Conta só o que a empresa pediu desde o primeiro dia deste teste |
| V12 | O aviso do fim dos pedidos à IA mandava para "Plano e assinatura", menu que não existe. Em "Quem usou" do cupom, o uso feito depois das 21h aparecia no dia seguinte | Gastar os pedidos do teste · usar um cupom às 22h | "Plano e faturamento", o nome do menu, e o dia de Brasília |

Testes: `tests/unit/assinatura-asaas-falso-pg.test.ts`, `tests/unit/assinatura-plano-pg.test.ts` (PostgreSQL real), `tests/unit/assinatura-regras.test.ts` e `tests/unit/assinatura-cupons-ui.test.ts`. Sem a correção, os testes novos falham.

## O que confere depois de publicar

- Só vale com a cobrança do Frivo ligada (a chave do Asaas na Vercel). Sem a chave, nada muda.
- "Receita por mês", "Assinantes" e "Atrasados" podem cair, porque deixam de contar quem não assina.
- Estorno antigo: a data mostrada fica a da última rotina antes desta correção.

## Registrado, sem mudar

- Fatura vencida e troca da forma de pagamento: pela documentação do Asaas, a troca vale para as cobranças pendentes. Conferir no ambiente de teste do Asaas se a vencida também muda.
- Assinatura que vence no dia 31: o período mostrado depois de fevereiro parte do dia 28. Conferir no ambiente de teste do Asaas em que dia sai a fatura de março.

## Lido e sem defeito

Trava contra dois cliques, assinatura e cliente em dobro no Asaas, aviso repetido, fora de ordem ou forjado, limite de usos do cupom, preço garantido, fim do desconto, aviso do fim do teste, cancelamento e volta pela empresa, dados de faturamento, notas das faturas, vagas de técnicos e usuários, só o administrador, isolamento entre empresas.
