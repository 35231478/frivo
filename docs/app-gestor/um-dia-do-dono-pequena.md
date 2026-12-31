# Um dia do dono da empresa pequena, só pelo celular

Onze tarefas de quem passa o dia na rua, em 390 × 844 e 360 × 800, em 30/12. Empresa de demonstração, dados fictícios. O
teclado do aparelho foi simulado: cobre a parte de baixo da tela, como no iPhone e no Android. WhatsApp simulado, nada enviado.

| Tarefa | Toques antes | Toques depois | O que atrapalhava |
|---|---|---|---|
| Ver o que venceu hoje | 5 | 5 | Nada |
| Aprovar uma despesa | 5 + 1 rolagem | não medido de novo: a tela não mudou | Nada |
| Responder um cliente | 7 (360: 6) | 6 | Campo da resposta e Enviar atrás do teclado |
| Abrir uma OS urgente | 11 (360: 10) | 10 | Lista de escolha cortada pelo teclado |
| Trocar o técnico | 6 | 5 | Salvar e a lista de nomes atrás do teclado |
| Orçamento com pavimento e Medir ambiente, até copiar o link | 20 + 1 rolagem | 17 + 1 rolagem | Adicionar e Salvar atrás do teclado; a medida não dizia o pavimento |
| Ver a equipe no mapa | 5 | 5 | O primeiro toque no pino se perdia, e o cartão saía do mapa |
| Dar baixa num recebimento | 8 + 1 rolagem (360: 2), e não gravava | 7 (360: + 1 rolagem) | Campos duas telas abaixo, conta vazia e Confirmar atrás do teclado |
| Conferir a Folha do mês e mudar um valor ¹ | 3 | 3 | Rodapé quebrado e caixa de marcar de 17 px |
| Lançar um adiantamento ¹ | 5 + 1 rolagem | 4 + 1 rolagem | Lançar adiantamento atrás do teclado |
| Ver o resultado, no Painel e na DRE ¹ | 0 | não medido de novo: a tela não mudou | Nada: a tabela cabe |

"Antes" conta o toque a mais para fechar o teclado.

¹ Tela aberta pelo endereço: os toques do menu não entram.

| Problema | Correção | Componente |
|---|---|---|
| Salvar, Confirmar e o campo da conversa atrás do teclado | Janelas e telas ocupam só o espaço acima do teclado | `components/ui/altura-do-teclado.ts`, `app/globals.css` (`data-teclado`) |
| Lista de nomes escondida na pesquisa | A pesquisa com a lista aberta sobe para o topo | `components/ui/campo-a-vista.ts` |
| Toque perdido no pino e cartão cortado | O mapa recebe o foco sem rolar a página, e o cartão usa a largura do mapa | `components/mapa/foco-sem-rolar.tsx`, em PR próprio |
| Medida sem pavimento | A janela mostra o pavimento e cria o ambiente nele | `components/orcamento/medir-ambiente.tsx`, em PR próprio |
| Dinheiro no fim da tela na baixa | No celular, os campos do recebimento vêm primeiro. Com uma conta só, ela já vem escolhida | `components/financeiro/detalhe/painel-informar.tsx`, em PR próprio |
| Folha: caixa pequena e rodapé quebrado | 44 px no toque; total em cima e botões embaixo | `components/folha/previa-folha.tsx`, em PR próprio |

**Conta Azul e Field:** no dinheiro, a ordem do computador é a do Conta Azul e não mudou. Não há print do
aplicativo do Field no celular para comparar toque a toque.
