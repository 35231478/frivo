# Valores no PDF, na planilha e no e-mail, por perfil (24/12/2026)

Base local, empresas fictícias. Regra conferida: quem não vê o valor na tela não recebe o valor em arquivo nem em e-mail.

## O que foi medido

907 endereços de leitura abertos com nove logins. O robô procura no conteúdo (tela, PDF, planilha, CSV) os valores marcados do banco de teste.

| Perfil | Arquivos e impressões que abriu | Com valor ou custo | Com salário |
|---|---|---|---|
| Administrador | 213 | 85 | 4 |
| Financeiro | 171 | 72 | 4 |
| Contador | 111 | 42 | 0 |
| Atendente | 104 | 37 | 0 |
| Gestor | 49 | 15 | 0 |
| Vendedor (só os próprios) | 17 | 0 | 0 |
| Auxiliar | 13 | 1 | 0 |
| Técnico | 4 | 0 | 0 |
| Sem permissão | 4 | 0 | 0 |

## Por documento

| Documento | Quem abre | Como foi conferido |
|---|---|---|
| Orçamento (lista e situação) | quem vê Orçamentos; o Vendedor recebe só os próprios | medido |
| OS (relatório) | quem vê Ordens de serviço | medido |
| Relatórios do financeiro, do estoque e licitação | quem abre a tela do mesmo assunto | medido |
| Folha | Administrador e Financeiro | medido |
| Recibo | a mesma permissão da tela de Contas a receber ou de Contas a pagar | acesso medido; valor conferido pelo código |
| PMOC (documento e relatório mensal) | quem vê PMOC | acesso medido; o PDF não tem campo em dinheiro (código) |

## E-mails

- Resumo financeiro, nota rejeitada, orçamento a fazer e pendências: conferem a permissão ou não levam valor.
- Resposta do cliente ao orçamento: levava o cliente e o valor ao responsável mesmo sem acesso a Orçamentos. Corrigido, com teste.

## Para decidir

| Situação | Recomendação |
|---|---|
| O relatório agendado vai a todo e-mail da lista, também ao de um usuário sem acesso àquele relatório | avisar ao salvar, sem impedir |
| O Auxiliar vê o valor dos serviços na OS e no relatório da OS | tirar o valor do perfil padrão |
| No orçamento, a lista da Frivo IA mostra custo e margem a quem vê o Estoque, sem "Ver custo e margem" | exigir "Ver custo e margem", como no resto do orçamento |
