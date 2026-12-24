# Garantia em OS de orçamento aprovado: D-35

Aprovada pelo Edione em 23/12. Não precisa de SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
| --- | --- | --- | --- |
| D-35 | A OS virava garantia, sem cobrança, e o orçamento aprovado dela ficava em "A faturar" sem ninguém saber | Orçamento aprovado com OS e sem fatura, num local com serviço ainda em garantia › abrir a OS › Marcar como garantia | O Frivo avisa que há orçamento aprovado e pergunta: cobrar o orçamento ou cancelar o orçamento. Sem escolher, nada muda |
| G1 | Não dava para cancelar o orçamento de uma OS de garantia | Marcar a OS como garantia › Cancelar o orçamento: "Desvincule o orçamento na aba Orçamentos da OS" | A OS de garantia não segura mais o orçamento, porque não cobra por ele. Outra OS normal em andamento continua segurando |

## Como funciona

- **Cobrar:** o orçamento continua em "A faturar" e pode ser faturado. O topo da OS de garantia lembra isso, com o link e o valor, até a fatura sair. As OS que já estavam em garantia também passam a mostrar o aviso.
- **Cancelar:** usa a mesma regra e a mesma permissão do Cancelar orçamento. A linha do tempo do orçamento diz qual OS virou garantia. Se o cancelamento for recusado, a OS também não é marcada.
- **Garantia por cortesia:** faz a mesma pergunta, depois do motivo.
- **Permissão:** quem não cancela orçamentos só pode cobrar. Quem não vê o orçamento não recebe o valor.
- **Histórico da OS:** guarda a escolha.

## Registrado, sem mudança

- "Cobrar normalmente", depois de cancelar o orçamento, não reabre o orçamento. A OS volta a ser cobrada pelos itens dela.
- A Nova OS aberta já como garantia não pergunta, porque nasce sem orçamento.
