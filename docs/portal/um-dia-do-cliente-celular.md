# O cliente final, só pelo celular

Em 390 × 844 e 360 × 800, no dia 05/01/2027, por quem não conhece o sistema. Empresa de demonstração, dados fictícios.
E-mail, WhatsApp, boleto e nota simulados: nada foi enviado. O tempo é o do roteiro, com a pausa entre um toque e outro.

## Uma escola, um local

| Tarefa | Antes | Depois | O que atrapalhava |
|---|---|---|---|
| Receber o acesso e entrar | 8 toques, 30 letras, 21 s | 5 toques, 20 letras, 12 s | A senha recém-criada era pedida de novo |
| Abrir um chamado com foto | 10 toques, 19 letras, 19 s | igual | Nada |
| Acompanhar o técnico chegando | 1 toque | igual | Nada: o Início diz "Técnico a caminho" e "Técnico no local" |
| Aprovar e assinar o orçamento | 8 toques, 21 letras, 23 s | 6 toques, 11 letras, 21 s | O nome vinha vazio, e a página não voltava ao portal |
| Ler o relatório, avaliar e assinar | 4 toques, 15 s | igual | Nada |
| Ver o PMOC e os aparelhos | 4 toques, 13 s | igual | Nada |
| Pegar a segunda via do boleto | 1 toque, 6 s | igual | Em Faturas, os botões quebravam em duas linhas |
| Pegar a nota | 2 toques, 6 s | igual | Nada |
| Reclamar de um serviço feito | 9 toques, 4 telas, 26 s | 6 toques, 3 telas, 20 s | O chamado concluído não levava à reclamação, e ela não dizia de qual serviço |

Em 360, a entrada passou de 7 para 4 toques. As outras tarefas deram o mesmo número.

## A síndica, com três locais

| Tarefa | Antes | Depois | O que atrapalhava |
|---|---|---|---|
| Ver o dia dos três locais | 1 toque, para filtrar | igual | Nada |
| Abrir um chamado para um local | 8 toques, 2 rolagens | 7 toques, 1 rolagem | Três serviços a confirmar empurravam o formulário para fora da tela |
| Abrir o orçamento de um local | 1 toque | igual | Nada |
| Ver faturas e notas | 0 toque, 1 rolagem | igual | Os botões do boleto, como acima |

## O zelador, que só vê um local

Vê os chamados, aparelhos, documentos e visitas da Torre Jacarandá. Orçamentos e Faturas não aparecem no menu. Pelo
endereço, Faturas responde "Sem permissão para ver esta seção."

## Ninguém vê o que é dos outros

| Prova | Resultado |
|---|---|
| Sonda no sistema aberto: quatro pessoas (escola, síndica, zelador e sem acesso) pedem chamados, aparelhos, PMOC, laudos, boletos, notas, locais e pessoas dos outros, por endereço, filtro e API | 1.063 pedidos, nenhum dado de outro cliente nem de outro local, e o banco igual no fim |
| `portal-isolamento-total-pg`: toda rota e toda tela do portal, lidas do disco, com cinco pessoas em quatro lugares | 336 casos, todos passaram |

Os mesmos pedidos, com o que é da própria pessoa, abrem. Na demonstração, o PDF do boleto e o da nota respondem "fora do
ar": o emissor está desligado, e o pedido passa pela permissão antes disso.

| Correção | Onde |
|---|---|
| A senha criada já entra | `app/(portal)/portal/actions.ts`, `components/portal/portal-definir-senha-form.tsx` |
| Nome preenchido e volta ao portal no orçamento | `app/(publico)/orcamento/[token]/page.tsx`, em PR próprio |
| Registrar reclamação no chamado concluído | `lib/portal/reclamacao-server.ts`, em PR próprio |
| Botões do boleto na largura toda | `app/(portal)/portal/(protegido)/financeiro/page.tsx`, em PR próprio |
| Serviços a confirmar em uma linha no Abrir chamado | `components/portal/aceites-pendentes.tsx`, em PR próprio |
