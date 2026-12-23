# Menu lateral de 16/12/2026

Aprovado pelo Edione em 16/12. Nenhuma tela foi apagada; só mudaram de lugar. Os links antigos continuam abrindo, porque nenhuma rota mudou, e a permissão de cada item é a mesma de antes.

## Operacional (PR 1)

| Grupo | Itens |
|---|---|
| Início | Painel, Pendências, Atendimento, Clientes |
| Operações | Ordens de serviço, Atividades, Agenda, Linha do tempo, Mapa, Obras |
| Equipamentos | Equipamentos, PMOC, ARTs, QR Codes |
| Estoque | Saldos e extrato, Notas de compra, Separar e devolver, Contagens, Pedidos de compra |
| Comercial | Orçamentos, Contratos, Reajustes, Leads do site, Licitações |
| Equipes | Colaboradores, Admissões, Documentação da equipe, Desempenho |
| Frota | Veículos |
| Relatórios | Cumprimento de prazos, Conferir materiais |

**Foram para Configurações**, como cartões:
- Documentos da empresa, no grupo Empresa.
- Conferir cadastro, em Operação › Catálogo.
- Checklists de veículo, em Operação › Ordens de serviço.
- Perfis de acesso já tinha cartão. A página inteira (/perfis-acesso) continua.

Esses cartões abrem a própria página, não a gaveta. Nessas telas, o item Configurações fica aceso no menu (`ROTAS_PAGINA_CONFIG` em lib/navegacao/configuracoes.ts).

**Ficam no menu até o PR de cada junção:**
- Pendências técnicas, ao lado de Pendências.
- Conversas, ao lado de Atendimento.
- A separar e A devolver, no Estoque.

## Financeiro (PR 2)

Na ordem do Conta Azul:
1. Painel
2. Contas a receber
3. Contas a pagar
4. Extrato de movimentações
5. Fluxo de caixa
6. Visão de competência
7. Contas financeiras
8. Notas fiscais
9. Relatórios
10. Histórico

Grupos:
- **Faturamento:** Faturamento de contratos e Medições.
- **Cadastros:** Categorias, Centros de custo, Fornecedores e Dados fiscais (NFS-e).

Outras mudanças:
- Custo de pessoal vai para Relatórios.
- Pedidos de compra fica só no Estoque.
- Despesas de campo vira aba ou filtro dentro de Contas a pagar, no PR da junção.

## Junções (um PR cada)

Antes de juntar, conferir se as telas são mesmo a mesma coisa:
- se forem diferentes, viram abas da mesma tela, sem perder nada;
- se não fizer sentido nem como aba, ficam separadas, com o porquê no PR.

As junções:
- Pendências com Pendências técnicas
- Atendimento com Conversas
- Separar e devolver
- Despesas de campo em Contas a pagar

## Teste

`tests/unit/menu-lateral-16-12.test.ts` confere:
- a estrutura aprovada;
- que cada item do menu abre uma página que existe;
- que nenhuma tela do menu de antes ficou sem caminho.

## 23/12: comparação com o Field

O menu continua o de 16/12. Mudou só o que a comparação pediu (linhas 1 a 5, 7 e 107):

| Grupo | O que mudou |
|---|---|
| Início | "Painel" virou "Início", o mesmo nome no menu, no título e na barra do celular |
| Clientes | Entrou Localizações: a lista de todos os locais |
| Operações | Entrou Atividades do dia |
| Equipes | Entrou Equipes, com a lista; montar continua na gaveta |
| Frota | Entrou Histórico de viagens |
| Relatórios | Página própria do operacional; Cumprimento de prazos fica dentro dela |

O campo Pesquisar abre com Ctrl + K.
