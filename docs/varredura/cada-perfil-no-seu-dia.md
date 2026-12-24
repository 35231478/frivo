# Cada perfil no seu dia (24/12/2026)

Varredura na empresa de exemplo (Polar Climatização, base local) com um usuário de cada perfil padrão. Nada rodou no
banco de produção e nenhuma permissão mudou. Base: master 2780f518b.

## Como foi feita

- Cada menu, aba e atalho que o perfil vê, em 1440 e 390, seguindo os links de cada tela.
- Endereço digitado, botões clicados, Pesquisar, sino, Início, exportar, imprimir, PDF, histórico e Frivo IA.
- Pessoa que muda de perfil com a tela aberta e usuário inativado com a sessão aberta.

| Perfil | Telas em 1440 | Telas em 390 | Botões clicados | O que faltou |
|---|---|---|---|---|
| Administrador | 201 | 111 | 0 | 67 e 120 endereços não abertos; nenhum botão clicado pelo robô |
| Supervisor | 137 | 136 | 352 | - |
| Financeiro | 166 | 132 | 333 | 28 endereços em 390, todos vistos em 1440 |
| Administrativo (Atendente) | 85 | 86 | 544 | - |
| Vendas | 36 | 34 | 398 | - |
| Contador | 39 | 53 | 830 | 15 endereços em 1440, todos vistos em 390 |
| Técnico | app | app | 55 | - |
| Auxiliar | app | app | 69 | - |

Os botões foram clicados em parte das telas de cada perfil, não em todas. Nenhuma tela abriu vazia nem com erro do servidor.

## Corrigido

Um PR por assunto:

| Assunto | Quem via | O que mudou |
|---|---|---|
| Fornecedores ([#1889](https://github.com/35231478/frivo/pull/1889)) | Contador e perfil com Financeiro ou Compras, sem Clientes | O menu terminava em "Sem permissão" desde a tela única de 22/12. Volta a abrir, só com fornecedores e sem o mapa, que é de clientes |
| Links de outra área ([#1929](https://github.com/35231478/frivo/pull/1929)) | Contador e perfil montado sem a área do link | Quem não abre a tela vê o texto, sem link; o botão de ação some |
| Contatos do cliente ([#1888](https://github.com/35231478/frivo/pull/1888)) | Administrativo e Financeiro | O contato não abria para consulta. Agora abre, sem Novo contato, Editar e Inativar |
| App: só consulta OS ([#1930](https://github.com/35231478/frivo/pull/1930)) | Auxiliar | "Adicionar material" e "Corrigir" apareciam e o servidor recusava. Somem. A tela do equipamento em andamento deixa de dizer "Atividade concluída". As fotos do veículo pedidas ao Auxiliar responsável passam a subir |
| Frivo IA: somente leitura ([#1931](https://github.com/35231478/frivo/pull/1931)) | Contador | O campo de pergunta aparecia e o servidor recusava. Some; os Alertas e o relatório por escrito ficam |

## Confere, sem defeito

- Técnico e Auxiliar: o endereço do escritório volta ao app. Agenda, meu dia, OS e catálogo do aparelho vêm sem preço, custo nem margem.
- Supervisor, Vendas e Auxiliar não recebem valor do financeiro na tela, no Pesquisar, no sino, na exportação nem na Frivo IA.
- Mudança de perfil: vale no clique seguinte, sem sair e entrar.
- Usuário inativado: a tela aberta vai para "Sua sessão foi encerrada".
- App do colaborador com o usuário inativado: o aparelho segue com o que já tinha e, ao falar com o servidor, cai na mesma tela.
- Duas funções na mesma pessoa (escritório e campo): abre o escritório e o app, cada um com o que o perfil permite, nas duas larguras.
- Exportar e imprimir: orçamentos, contas a receber e a pagar, extrato, fluxo de caixa, competência, notas, clientes e fornecedores seguem a permissão da área nos oito perfis.
- Histórico do cliente e do equipamento, OS, orçamento e contrato pelo endereço: idem. Vendas não abre a OS de outro vendedor.

## Para o Edione decidir

Nada abaixo foi mudado. Os pontos 1 a 18 de `acesso-22-12.md` não se repetem aqui.

| Nº | Perfil | Hoje | Recomendação |
|---|---|---|---|
| 1 | Vendas | "Ver só os próprios" vale para OS e orçamentos. Em Contratos, o vendedor vê todos, com o total mensal e anual | Estender a regra a Contratos |
| 2 | Supervisor e Administrativo | Estoque › Visualizar mostra custo, markup e custo total. "Ver custo e margem" só existe em Orçamentos e Obras | Pedir "Ver custo e margem" também no Estoque |
| 3 | Administrativo | Financeiro › Visualizar, dado para faturar e receber, mostra contas a pagar e o saldo de todas as contas bancárias | Separar contas a pagar e saldos em permissão própria |
| 4 | Administrativo | Quem atende não cria OS, não cadastra cliente e não abre a Agenda | Criar um perfil Atendente com OS › Criar, Clientes › Criar e Agenda; manter o Administrativo para faturamento |
| 5 | Contador | Vê os Alertas da Frivo IA e pede relatório por escrito, mas não faz pergunta | Liberar a pergunta só com as consultas, sem as que preparam lançamento |
| 6 | Auxiliar | Só consulta a OS. Não lança material, foto nem mensagem no chat da OS | Manter; empresa em que o auxiliar executa usa o perfil Técnico |

## Anotado, sem efeito para a pessoa

- A ficha da OS de quem só visualiza pede agenda, equipes e veículos e recebe recusa. A tela não mostra nada disso.
