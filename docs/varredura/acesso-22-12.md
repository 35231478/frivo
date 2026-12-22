# Varredura de acesso, 22/12: permissões e separação entre empresas

Base: a master de 22/12/2026 (047a4972). Só o banco e o servidor locais, com duas empresas fictícias. Nada foi testado contra a produção.
O repositório é público: cada falha está descrita em uma linha, sem o modo de repetir. O teste de cada uma está citado.

## 1. Como foi feita

- Leitura das rotas de API, das telas, do sino, do push e da Frivo IA.
- `tests/robo/isolamento.mjs`: uma linha em cada tabela nas duas empresas e um login por perfil. Pede as rotas e telas de uma empresa com os ids da outra, confere listas e exportações, o portal do cliente, o usuário inativo e a gravação (por endereço e pelo corpo).
- `tests/unit/seg-varredura2-operacional-pg.test.ts` e `tests/unit/seg-varredura2-cadastros-pg.test.ts`: as rotas reais num PostgreSQL descartável. Falham na base e passam com a correção.

O que não existe no código: perfil ou portal de parceiro. Gestor é o perfil pronto Supervisor; atendente, o Administrativo.

## 2. Separação entre empresas

| Área | Achado | Situação |
|---|---|---|
| Contas a pagar | Tornar recorrente aceitava cadastro (categoria, centro, fornecedor, colaborador) de outra empresa | Corrigido |
| OS | O estado do link de compartilhar respondia como se a OS de outra empresa existisse, sem dado dela | Corrigido |

Nenhuma leitura, lista, tela ou exportação conferida entregou dado de uma empresa à outra. Resultado do robô no código corrigido, 0 achados:

- 241 rotas com id (181 com controle aberto) e 213 rotas de lista nos 8 perfis.
- 197 telas do painel e do app; 31 rotas e telas do portal.
- 482 métodos de gravação pelo endereço e 7.111 tentativas pelo corpo (1.178 aceitas pela rota).
- Usuário inativo: os 8 perfis e o contato do portal perdem o acesso com a sessão aberta.

O que o robô não provou: 79 rotas em que o registro fictício não abriu nem para a própria empresa (arquivos, a maioria). Nelas a conferência foi só pela leitura do código. O mesmo vale para os links públicos.

## 3. Permissões

| Área | Achado | Situação |
|---|---|---|
| Contas a pagar | Dados de pagamento do favorecido iam para quem só consulta | Corrigido |
| Financeiro | O relatório Relação de contas seguia com o módulo desligado | Corrigido |
| Pedidos de compra | Origem fora do escopo de quem vê só os próprios; rota do escritório aberta ao app | Corrigido |
| OS e solicitações | Valores, orçamentos vinculados, fotos, áudios e contadores sem o escopo ou sem a permissão da área | Corrigido |
| Orçamentos | Ligar a uma OS fora do escopo de quem vê só os próprios | Corrigido |
| PMOC | Ocorrências sem o escopo de quem vê só os próprios | Corrigido |
| Ficha do cliente e WhatsApp | Situação financeira e OS mostradas sem a permissão | Corrigido |
| Contratos | Próximo vencimento e relatório sem Contas a receber | Corrigido |
| Obras | OS da obra sem o escopo de quem vê só as próprias | Corrigido |
| Colaboradores | Documento disciplinar sem a permissão própria | Corrigido |
| Meu perfil | Trocar o e-mail para o da ficha de um colaborador | Corrigido |
| Configurações e empresa | Dados internos e bancários para quem não gerencia | Corrigido |
| Importação, unidades e prazos | Rotas do escritório abertas ao app | Corrigido |
| Sino, push e pendências | Avisos de área ou registro que a pessoa não abre | Corrigido |
| Frivo IA | Respondia sobre módulo desligado e sem o escopo dos próprios | Corrigido |
| Portal do cliente | Contratos no Início sem Documentos | Corrigido |
| Atividades | O botão Editar aparecia para quem só visualiza; agora é Abrir | Corrigido |
| OS | Moldura vazia no lugar do botão de editar o cliente e o local, para quem não edita o cadastro | Corrigido |

Achados também aqui e corrigidos em outros PRs, por isso fora deste:

- #1334: situação da conta a receber pela edição, exportar contas a receber e valores no status financeiro do cliente. Nessa última rota falta ainda ocultar o valor das perdas de 12 meses.
- #1337: exportar contas a pagar com o módulo desligado.

## 4. Para o Edione decidir (nada foi mudado)

Permissões dos perfis prontos:

1. Supervisor com Equipes › gerenciar abre CPF, RG e documentos do colaborador.
2. Supervisor com Ordens › excluir e Relatórios › exportar.
3. Financeiro com Contratos › excluir.
4. Administrativo não tem Concluir, mas conclui a atividade pela edição.
5. Técnico com Ordens › criar e editar.

O que uma permissão alcança hoje:

6. Ordens › editar muda a situação de OS concluída, sem pedir Reabrir.
7. Quem só cria OS recebe nome e CPF/CNPJ na busca de clientes; quem só vê OS recebe a lista de equipamentos.
8. Medições registra pagamento sem Contas a receber.
9. Financeiro › visualizar mostra salários lançados em contas a pagar, no extrato e na Frivo IA, sem Folha; e a lista de pedidos de compra inteira.
10. Financeiro › visualizar atualiza notas recebidas e gera cobrança em lote.
11. Calendário › visualizar mostra as OS sem Ordens › visualizar.
12. PMOC › editar oferece as OS do cliente na ocorrência, sem Ordens › visualizar.
13. O selo Inadimplente aparece sem Financeiro.
14. Projetos › visualizar mostra medido, faturado e recebido; Contratos › visualizar mostra os valores.
15. Vincular OS à obra e as sugestões de orçamento não seguem Ver só os próprios.
16. Equipes › editar troca o e-mail da ficha para o de um login do painel.
17. Equipes › gerenciar bloqueia e reativa o acesso ao app de qualquer login, mesmo com mais permissão (hoje é regra, com teste).
18. O aviso do certificado do banco vai a quem emite boleto, mas a tela dele pede Configurações.

O código de emissão de boleto não foi tocado.

Prints: `docs/varredura/prints/acesso-22-12`.
