# Vocabulário do Frivo

Um nome para cada coisa, em todas as telas, no app do colaborador, no portal do cliente, nos PDFs e nas mensagens. Aprovado pelo Edione em 07/12/2026 (proposta 5.1 de `docs/varredura/operacional.md`).

Quem escreve texto de tela consulta esta lista antes. Termo novo entra aqui antes de entrar no código.

## Nomes

| Use | No lugar de | Observação |
|---|---|---|
| Local | Endereço, Unidade, Local de atendimento | O lugar do cliente onde o serviço acontece. "Endereço" continua só como o campo de rua dentro do Local. |
| Obra | Projeto | O trabalho com etapas, custo e entrega. |
| Agenda | Calendário | A tela das atividades por dia, semana e mês. |
| Painel | Dashboard | A tela inicial com os números. |
| Fluido refrigerante | Gás, Gás refrigerante | Em campo, lista, relatório, PDF e mensagem. |
| OS a conferir | Materiais a conferir | A fila das OS concluídas esperando a conferência do material e dos valores. |
| OS a faturar | Faturamento pendente, OS para faturar | A fila das OS concluídas com algo a cobrar, ainda sem fatura nem medição. Com a conferência ligada, entram depois de conferidas. |

## Ações

| Use | Quando | Não use para |
|---|---|---|
| Excluir | Apagar de vez | Tirar das listas, desvincular |
| Inativar | Tirar das listas e dos seletores, com o histórico guardado | Apagar, OS, orçamento |
| Remover | Desvincular uma coisa da outra (um equipamento da OS, um orçamento da OS, um colaborador da equipe) | Apagar o cadastro |
| Cancelar | OS e orçamento que não vão seguir | Cadastro |
| Conferir | Revisar o material e os valores da OS concluída antes de faturar (a etapa "A conferir"; a OS fica "Conferida") | A confirmação do cliente (aceite), a aprovação do orçamento, o relatório ao cliente ("Revisar e enviar") |
| Revisar e enviar | Ler o relatório da visita (e corrigir o texto do técnico) antes de mandar ao cliente | A conferência da OS para cobrar |

## O que não muda

- **Unidade de medida:** "Unidade do estoque", "Unidade tributável", "Unidade da capacidade", "un" nas quantidades.
- **Unidade externa e unidade interna:** as partes do equipamento (condensadora e evaporadora).
- **Endereço como campo:** rua, número, bairro, cidade e CEP de um Local, de um cliente ou da empresa; o endereço IP no aceite.
- **Nomes no banco e no código:** tabelas, colunas, rotas e endereços das páginas ficam como estão. A troca é só no texto que a pessoa lê. Nenhum dado muda.
- **Nome que a empresa deu:** um Local chamado "Unidade Sousas" continua com esse nome.

## Esperando decisão

- "App do colaborador", e "técnico" só como função.
- "Etiqueta" para o adesivo físico do QR.

## Onde a troca já foi feita

A troca entra junto com o PR de cada grupo de telas. Menu, layout e componentes comuns são da sessão Configurações e seguem como pedido.

| Grupo de telas | Situação |
|---|---|
| Ordens de serviço (lista, nova OS, detalhe, cadastro rápido de Local) | Feito |
| Clientes e Locais | No PR do grupo |
| Equipamentos | No PR do grupo |
| Contratos, PMOC e orçamentos | No PR do grupo |
| Painel e agenda | No PR do grupo |
| Obras (lista, detalhe, cadastro, entrega, situação, trilha e mensagens do servidor) | Feito (`tests/unit/vocabulario-obras.test.ts`) |
| Estoque, veículos e ocorrências | No PR do grupo |
| Colaboradores e equipes | No PR do grupo |
| Menu, navegação do celular, trilha, módulos, permissões, tela inicial e numeração | Feito pela sessão Configurações (`tests/unit/vocabulario-unico.test.ts`) |
| Componentes comuns (`components/ui`: texto padrão de inativar e do seletor com cadastro rápido) | Pedido à sessão Configurações |
| App do colaborador | Pedido à sessão do app |
