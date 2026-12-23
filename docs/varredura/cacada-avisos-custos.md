# Caçada de defeitos: Avisos, relatórios do operacional e custos (21ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: despesas duplicadas, receitas sem NFS-e, movimentações por dia, posição de contas, impostos por nota, compras recorrentes, resumo financeiro (e-mail e aviso no celular), Resumo da manhã, alertas da Frivo IA, importações de documentos, todos os relatórios do operacional e Admin › Assinaturas › Custos, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| T1 | O sino e Pendências avisavam "1 possível duplicada" quando a dupla era de folha, para quem não tem a permissão Folha. A tela abria vazia, e a pessoa ficava sabendo que havia salário em dobro | Dois salários iguais no mesmo dia para o mesmo colaborador › entrar com um perfil que vê o Financeiro e não vê a Folha › Pendências | O aviso conta o mesmo que a tela mostra àquela pessoa |
| T2 | Custos por empresa não contava a NF-e de produto (que também sai pelo PlugNotas do Frivo) nem os arquivos de telas mais novas: unidade, foto do produto, transferência, pedido de compra, manuais, Importações, exportações e anexos excluídos | Admin › Assinaturas › Custos › empresa com NF-e de produto emitida em produção no mês | As duas notas contam. O armazenamento soma tudo, e o mesmo arquivo em duas telas conta uma vez |
| T3 | Orçamentos aprovados (relatório) punha a venda direta no dia em que foi digitada, e não na data da venda, que é a da lista de vendas e das contas a receber | Registrar em dezembro uma venda com data de novembro › Relatórios › Orçamentos › novembro | A venda aparece no mês dela |
| T4 | O Resumo da manhã chamava de "técnico livre" quem vai à visita como ajudante, quem é do escritório, quem está de férias ou afastado e quem não trabalha no dia. A pergunta "quem está livre?" da Frivo IA respondia outro número | Visita hoje com dois técnicos › Meu perfil › Resumo da manhã | A mesma conta nos dois lugares |

Testes: `tests/unit/despesas-duplicadas-defeitos-pg.test.ts`, `tests/unit/custos-pg.test.ts`, `tests/unit/relatorios-os-orcamentos-prazos-pg.test.ts` e `tests/unit/resumo-manha-pg.test.ts` (PostgreSQL real).

## O que confere depois de publicar

- O valor de Custos por empresa pode subir, também nos meses passados: é o que antes ficava de fora.
- Em Relatórios › Orçamentos, meses com venda lançada depois mudam de valor.

## Lido e sem defeito

Receitas sem NFS-e, movimentações por dia, posição de contas, impostos por nota, situação dos contratos e dos orçamentos, compras recorrentes, garantia, alertas da Frivo IA, permissão de folha em Importações, e os relatórios de climatização, despesas, veículos, prazos, ordens de serviço, atividades, avaliações e colaboradores.
