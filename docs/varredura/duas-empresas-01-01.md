# Duas empresas e cada perfil: o que entrou desde 30/12 (01/01/2027)

Master `58ef8dd4d5`, já com o pacote BM. Base local, PostgreSQL, duas empresas fictícias e um login por perfil. Nada em produção. É a volta seguinte à de 30/12 (`duas-empresas-30-12.md`).

## Separação entre empresas: nenhuma falha

| Parte | Tamanho | Achados |
|---|---|---|
| Leitura pelo endereço | 337 rotas | 0 |
| Listas | 302 rotas × 12 perfis | 0 |
| Telas | 264 | 0 |
| Portal | 16 rotas e 20 telas | 0 |
| Links públicos | 82 endereços, 10.626 trocas de foto, anexo ou item e 750 gravações | 0 |
| Gravação pelo endereço | 614 métodos | 0 |
| Gravação pelo corpo | 11.029 tentativas, 1.240 aceitas, nenhuma ligou dado à outra empresa | 0 |
| Pesquisa e filtros, com empresas gêmeas | 518 rotas e telas × 7 termos | 0 |
| Rotinas agendadas | 22 de 22 | 0 |
| Usuário inativo | 12 perfis | 0 |
| Frivo IA | 76 ferramentas do painel e 5 do app, 11.375 perguntas | 0 |

## O que entrou, item por item

Cada item foi chamado direto na rota, com o administrador da outra empresa, com cada perfil padrão e com o login do app.

| Item | Resultado |
|---|---|
| Comando e link do WhatsApp | o pedido é da pessoa, da empresa e do celular ligado; colega e outra empresa não abrem o link |
| Memória da empresa | só quem gerencia Configurações edita; cada empresa usa só a sua |
| Orçamento pela conversa | cliente e item só da própria empresa; a entrada segue o orçamento |
| Importação de outro sistema | nome, categoria e conta da outra empresa são tratados como desconhecidos; cada perfil só importa o que pode criar |
| Salvar no cadastro | só grava quem pode mudar o cadastro |
| Entrada do orçamento | segue a permissão do orçamento; na OS, só quem tem Medições |
| Conversão de unidade e fornecedor parecido | produto e fornecedor só da própria empresa |
| Sino: desconto a aprovar e chamado urgente | contam só a própria empresa, e só para quem aprova desconto ou vê a OS |
| Serviço já feito | fechado para quem não cria OS |

## Decisões aplicadas

| Ponto | Quem decidiu | Como ficou |
|---|---|---|
| Limite de desconto do perfil Vendas | Edione | 10% na empresa nova; nenhuma empresa existente muda |
| Pedido de compra ligado à OS, no Atendimento | coordenação | itens, situação e previsão, sem valores |
| Preço de venda no login do app | coordenação | fechado; o escritório segue igual |
| Relatório mensal nos documentos da fatura | coordenação | fica como está |
| Almoxarife e a conta de pagamento da compra | coordenação | fica como está |

## Para decidir

| Ponto | Hoje | Recomendação |
|---|---|---|
| Perfil pronto Vendas adicionado depois, em empresa que já existe | nasce sem limite de desconto | Manter: a decisão vale só para empresa nova. |
| Pedido de compra ligado ao orçamento, no perfil Vendas | vê os valores, porque edita o orçamento | Manter: o custo da peça entra no preço do orçamento. |

## Teste que fica

`varredura-01-01-pg.test.ts` repete a prova por rota: 43 chamadas novas ou mudadas, o sino, o Salvar no cadastro e a importação.
