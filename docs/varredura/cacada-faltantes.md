# Caçada de defeitos: Compra dos faltantes, material de campo e garantia (25ª volta)

Base de QA, com cliente, orçamento, OS e contrato fictícios apagados no fim. Varridos: compra dos faltantes do orçamento aprovado, material usado em campo na OS de contrato (faturar, medir, desmarcar, estornar), OS de garantia, Cobrança da OS, Margem por OS, painel Pedido de compra da nota e perfil do Contador, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| M1 | "Gerar medição" da OS cobrava de novo o material de campo que o contrato cobra por fora (à parte ou na fatura do mês) | OS de contrato com cobrança à parte › Produtos › Faturar materiais › Cobrança › Gerar medição: saem duas faturas do mesmo material | A medição da OS leva só os serviços. O material sai uma vez, pelo caminho do contrato |
| M2 | "Gerar medição" cobrava material de campo que ninguém tinha conferido | Contrato sem a opção, empresa que cobra à parte › concluir com material a conferir › Gerar medição | Pede a conferência antes, como o Faturar e o A faturar |
| M3 | A OS com o material já faturado ficava para sempre em "OS a faturar" e continuava pedindo "Gerar a medição" | O caminho do M1, sem gerar a medição › Pendências | Sai da fila. Com material à parte ainda não faturado, o que falta é "Faturar os materiais de campo" |
| M4 | O material conferido antes de o contrato escolher a opção não entrava em fatura nenhuma nos contratos com adicionais na fatura do mês | Conferir o material › mudar o contrato para "Junto na fatura do mês" › gerar o mês | Entra como antes, junto com os serviços da OS |
| M5 | A Cobrança da OS não mostrava a conta a receber da fatura só dos materiais | O caminho do M1 › Cobrança | Mostra a conta, com número, valor e situação |
| M6 | A Margem por OS mostrava o custo do material de campo e não a receita dele | Faturar materiais › Relatórios › Margem por OS, obra e contrato | A receita entra na OS e no contrato |
| M7 | Material já faturado podia ser desmarcado, excluído, corrigido ou estornado, e a OS podia ser inativada ou virar garantia | Faturar materiais › Produtos › Desmarcar | Recusado: "Este material já está na fatura N". Cancelada a fatura, volta a poder |
| G1 | A OS de garantia oferecia "Faturar materiais" e gerava a cobrança | OS de garantia de contrato com cobrança à parte › Produtos | Sem o botão. O servidor também recusa |
| F1 | "Solicitar compra dos faltantes" pedia de novo o que a OS do orçamento já tinha separado ou usado | Orçamento com 4 compressores › separar os 4 na OS › voltar ao orçamento | Só aparece o que falta de verdade |
| F2 | Pedido recebido em parte descontava a quantidade inteira, e não só a que ainda vai chegar | Pedido de 10, receber 4 e usar › ver os faltantes | Desconta só o que ainda não chegou |
| P1 | "Recebido X de Y" no painel Pedido de compra da nota ignorava o que chegou sem nota | Pedido de 10 › receber 3 sem nota e 4 com nota › abrir a nota | Mostra 7 de 10 |
| C1 | Reativar ou reenviar o convite do Contador não conferia o perfil do próprio login | Contador revogado cujo perfil dá mais acesso que o de quem convida › Convidar de novo | Recusado, como no primeiro convite |
| C2 | A planilha "Pagas e recebidas" do pacote do Contador saía com datas e valores sem formato | Contador › baixar o pacote do mês › abrir a planilha | Datas e valores no formato da planilha |
| X1 | Cinco rotas respondiam erro 500 a um pedido mal formado (QR code, veículos, orçamento e item da OS) | Enviar um corpo que não é JSON | Respondem 400 com a mensagem |

## O que confere

- O serviço da OS continua saindo pela medição da OS ou pela consolidação do contrato, uma vez só.
- Contrato sem a opção de material: a consolidação leva o item como sempre levou.
- Fatura cancelada devolve o material: ele volta a poder ser cobrado, desmarcado e estornado.
- Outra empresa não enxerga a conta nem fatura o material.

## Registrado, sem mudança

- A prévia da régua de cobrança não mostra o lembrete programado na renegociação.
- O aviso da IA "notas sem despesa" não conta a nota cancelada. O filtro "A informar" conta.

## Lido, sem defeito

Cancelamento de NFS-e, rotina diária de contratos, extrato em lote, competência, recebimento e cotação de compras, lançamento a partir da nota recebida, medição de obra, devolução e eventos de NF-e, importação de lançamentos, exportação em segundo plano, reajuste de contrato, tabela de preço por contrato e por cliente, contagem de estoque e servidores do portal do cliente.
