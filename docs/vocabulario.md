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
| App do colaborador | App do técnico, App de campo | O app de quem trabalha em campo. "Técnico" fica só como função da pessoa. No código: `lib/colaborador/app.ts`. Aprovado em 09/12/2026. |
| Etiqueta | QR Code (quando é o adesivo) | O adesivo físico com o QR, colado no equipamento. "QR Code" continua como o código. Aprovado em 09/12/2026. |
| Atendente | Dono (da conversa) | Quem está com a conversa do WhatsApp no Atendimento: "Sem atendente", "em atendimento por". Varredura 16/12/2026. |

## Ações

| Use | Quando | Não use para |
|---|---|---|
| Excluir | Apagar de vez | Tirar das listas, desvincular |
| Inativar | Tirar das listas e dos seletores, com o histórico guardado | Apagar, OS, orçamento |
| Remover | Desvincular uma coisa da outra (um equipamento da OS, um orçamento da OS, um colaborador da equipe) | Apagar o cadastro |
| Cancelar | OS e orçamento que não vão seguir | Cadastro |
| Conferir | Revisar o material e os valores da OS concluída antes de faturar (a etapa "A conferir"; a OS fica "Conferida") | A confirmação do cliente (aceite), a aprovação do orçamento, o relatório ao cliente ("Revisar e enviar") |
| Revisar e enviar | Ler o relatório da visita (e corrigir o texto do técnico) antes de mandar ao cliente | A conferência da OS para cobrar |
| Desativar o link | Tirar do ar um link enviado (admissão, documentação da equipe, modo TV); o selo fica "Link desativado". Varredura 16/12/2026 | Inativar um cadastro |

## O que não muda

- **Unidade de medida:** "Unidade do estoque", "Unidade tributável", "Unidade da capacidade", "un" nas quantidades.
- **Unidade externa e unidade interna:** as partes do equipamento (condensadora e evaporadora).
- **Endereço como campo:** rua, número, bairro, cidade e CEP de um Local, de um cliente ou da empresa; o endereço IP no aceite.
- **Nomes no banco e no código:** tabelas, colunas, rotas e endereços das páginas ficam como estão. A troca é só no texto que a pessoa lê. Nenhum dado muda.
- **Nome que a empresa deu:** um Local chamado "Unidade Sousas" continua com esse nome.
- **Histórico já gravado:** os registros da OS de antes de 09/12/2026 continuam dizendo "(app do técnico)". O resumo do histórico lê os dois.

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
| App do colaborador e Etiqueta no escritório (foto da OS, função do colaborador, admissão, tipos de OS e de equipamento, QR) e no histórico da OS | Feito (`tests/unit/vocabulario-app-etiqueta.test.ts`) |
| App do colaborador e Etiqueta nas telas do próprio app (`app/tecnico`, `components/tecnico`, `lib/tecnico`, tela sem sinal) | Pedido à sessão do app |
| App do colaborador em Configurações, login, perfis padrão e site (`components/config`, `lib/navegacao/configuracoes.ts`, `lib/inicio/tela-inicial.ts`, `lib/empresa/padroes.ts`, `components/auth`, `components/marketing`) | Pedido à sessão Configurações+Velocidade |
