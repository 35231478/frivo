# Caçada de defeitos: Notas de compra e notas recebidas (15ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: a lista única de notas (NF-e e NFS-e), Importar XML, Gerar compra, Vincular e Desfazer, Lançar, a busca automática e o mês fechado à mão, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| N1 | A NF-e já vinculada a uma conta, importada pelo XML, aparecia duas vezes na lista e gerava outra conta a pagar ao lançar | NF-e recebida › Vincular à conta CP-1 › Importar XML da mesma nota › Lançar | Uma linha só. A compra nasce com Gerar financeiro desligado, e a página diz a qual conta a nota está ligada |
| N2 | NF-e cancelada pelo emitente depois de virar compra ainda podia ser lançada: entrava no estoque e gerava conta | Gerar compra › a busca traz o cancelamento › Lançar | A página avisa, Lançar fica desligado e o servidor recusa. Se já foi lançada, a página pede para conferir o estoque e as contas |
| N3 | Excluída a conta vinculada, a NF-e ficava presa: "já está ligada a uma conta a pagar", sem Gerar compra | Vincular › excluir a conta › Gerar compra | Volta a gerar a compra, e o XML importado liga sozinho |
| N4 | Duas notas podiam ficar ligadas à mesma conta | Duas pessoas vinculando ao mesmo tempo | Só a primeira liga |
| N5 | Vincular não mostrava a conta livre mais antiga de um fornecedor com mais de 40 contas já ligadas | Fornecedor mensal com 41 notas vinculadas › Vincular a nova | A conta livre aparece |
| N6 | Com 20 NF-e antigas cujo XML nunca chega, as novas ficavam em "XML completo a caminho" para sempre | 20 resumos antigos sem XML e uma nota nova | A fila anda 20 notas por dia |
| N7 | Os avisos da importação do XML não apareciam: duplicatas que não somam o total e XML sem autorização | Importar um XML com duplicatas de valor diferente | Aparecem ao importar |

Teste: `tests/unit/cacada-notas-compra-pg.test.ts` (PostgreSQL real).

## O que confere depois de publicar

- NF-e vinculada a uma conta e também importada pelo XML antes desta correção pode ter gerado conta repetida. Em Contas a pagar, conferir as "Compra NF" do mesmo fornecedor e valor.

## Lido e sem defeito

O mês fechado à mão (fechar, reabrir, conta que muda de mês e baixa em mês fechado), a paginação das duas partes da lista, a manifestação da NF-e, Gerar conta da NFS-e e a permissão de cada rota.
