# Caçada de defeitos: Pesquisa sem acento (27ª volta)

Quem digita "manutencao" ou "joao" não achava "Manutenção" nem "João" na maior parte das listas. Clientes, equipamentos,
colaboradores, veículos e os cadastros já achavam; contas, orçamentos, OS, compras, notas e estoque não.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| 1 | Contas a receber, Contas a pagar e Faturas não achavam sem o acento | Conta "Manutenção preventiva"; pesquisar "manutencao preventiva" | A lista, o Exportar, a Relação e a soma do filtro acham com ou sem acento, na descrição e no nome do cliente ou fornecedor |
| 2 | Orçamentos, contratos, OS, atividades, obras, PMOC e a seleção em massa também não | Cliente "Clínica São Judas"; pesquisar "clinica sao judas" em Orçamentos | A lista e a ação em massa acham os mesmos registros |
| 3 | Compras, notas de entrada, notas recebidas, NF-e, NFS-e, estoque, movimentações e inventário também não | Item "Tubulação de cobre" num pedido; pesquisar "tubulacao" em Compras | Acha pelo item, pelo produto, pelo cliente e pelo fornecedor |
| 4 | A pesquisa do topo e as sugestões também não | Pesquisar "manutencao" no topo | Mostra as contas, os fornecedores, os orçamentos, as OS e as obras |
| 5 | Seletores e telas que filtram a lista já carregada também não, e ofereciam criar de novo | Novo equipamento, Tipo: digitar "camara" | Mostra "Câmara Fria" e "Câmara Climatizada"; vale para categorias, contas, QR codes, formulários, modelos de checklist, equipes, ART, licitações e documentos |
| 6 | Conciliação: a categoria sugerida sumia quando a última linha com a mesma descrição era do outro lado | Conciliar "PIX" que sai em Combustível; depois um "PIX" que entra; abrir outro "PIX" que sai | Cada lado tem a sua última categoria: o que sai volta com Combustível |

A pesquisa pergunta ao banco como o texto está gravado naquela empresa ("manutenção") e soma essa forma ao filtro de
sempre. Sem texto na pesquisa, nenhuma consulta a mais. Uma trava nos testes acusa filtro de tela que volte a comparar
só em minúsculas.

## O que confere

- A pesquisa de uma empresa não traz registro de outra, nem quando o item não guarda a empresa (item de compra).
- "%" e "_" digitados continuam valendo como texto.
- O número, o CNPJ, a placa e o código seguem como antes.
- Os cards do período não mudam com a pesquisa, como já era; o "Total do filtro" no rodapé acompanha a lista.

## Registrado, sem mudança

- Quem já criou um cadastro repetido porque o seletor não achou o existente precisa inativar o repetido à mão.

## Lido, sem defeito

- Conciliação (arquivados, busca, desfazer, mês fechado), relatórios de compras, vendas e estoque, padrões da empresa.
