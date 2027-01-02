# Duas empresas e cada perfil no seu dia (30/12/2026)

Master `89f5273221`, base local, duas empresas fictícias e um login por perfil. Nada em produção. É a volta seguinte à de 24/12 (`duas-empresas-24-12.md`), com o que entrou depois.

## Separação entre empresas: nenhuma falha

| Parte | Tamanho | Achados |
|---|---|---|
| Leitura, listas, telas, portal, links públicos e usuário inativo | todas as rotas e telas | 0 |
| Gravação pelo endereço | 597 métodos | 0 |
| Gravação pelo corpo | 10.628 tentativas, 1.245 aceitas, nenhuma ligou dado à outra empresa | 0 |
| Pesquisa e filtros, com empresas gêmeas | 502 rotas e telas × 7 termos | 0 |
| Rotinas agendadas | 22 de 22 | 0 |
| Frivo IA | 75 ferramentas do painel e 5 do app, 10.769 perguntas | 0 |

As 21 rotas que entraram depois de 24/12 (Folha do mês, exclusão do parcelado, troca do e-mail de login, vincular etiqueta QR, ART múltipla, assinatura no formulário, veículo da equipe e centro de custo padrão) foram chamadas à parte com 12 perfis, com o administrador da outra empresa e sem login. Nenhuma entregou nem alterou dado da outra empresa.

Durante a volta entraram os pacotes BC e BD (master `d7e5dfff7d`). As rotas novas deles (contracheque do contador, excluir a compra pela nota e mover o contrato entre ARTs) foram conferidas pelo código e pelos testes de banco com duas empresas. O PDF do contracheque só aparece para quem tem Custo de pessoal, também na ficha do colaborador, e não entra no pacote de documentos do cliente. O robô ainda não percorreu essas rotas.

## Permissão: corrigido

| Onde | Situação |
|---|---|
| Parcelado com custo de pessoal: excluir, clonar, detalhe e "a pagar" da ficha | passam a conferir Custo de pessoal em todas as parcelas |
| Importação de fotos e de etiquetas QR | passa a ser só do painel, como as outras importações |
| Estoque › produto: Histórico de preço e Salvar preço | seguem a permissão da ficha do produto; o Almoxarife via erro |
| Nova compra › Conta de pagamento | some para quem não vê contas financeiras |
| Lista vazia › "Novo …" | some para o Contador, que só consulta |
| Número da OS na lista de clientes e na ficha do equipamento | texto sem link para quem não abre OS |
| Checklist de veículo, sem permissão | a tela de recusa ficava recarregando sem parar; agora para na recusa |

## Cada perfil no seu dia

Gestor, Financeiro, Atendente, Vendas, Atendimento, Almoxarife, Contador e Vendedor abriram as telas do menu e os links visíveis, em 1440 e em 390, e tiveram os botões clicados em 1440. Técnico e Auxiliar foram conferidos no app, em 390. As gravações pedidas pelos botões foram repetidas no servidor com o login de cada perfil, para achar botão recusado.

- Folha e salário: só Administrador e Financeiro.
- Na ficha da OS, três consultas de apoio (agenda, equipes e veículos) respondem "sem permissão" para parte dos perfis. A tela não mostra erro e nada falta para a pessoa.

## Decisões para a virada

Em 31/12 o Edione decidiu: os quatro pontos ficam como estão por enquanto. Nada mudou no sistema. Em 01/01 os dois primeiros mudaram: ver `duas-empresas-01-01.md`.

| Ponto | Hoje | Recomendação |
|---|---|---|
| Atendimento e os valores do pedido de compra ligado à OS | vê, porque pode editar a OS | Esconder os valores e manter itens, situação e previsão de entrega. |
| Preço de venda de produto e serviço | qualquer login da empresa lê | Manter no escritório e fechar no login do app, onde a tela não usar o preço. |
| Relatório mensal nos documentos da fatura | sai para quem tem Medições, mesmo sem ver Contratos | Manter: é documento da própria fatura. |
| Almoxarife e a conta de pagamento da compra | não escolhe; vale a conta padrão | Manter: a conta é escolha do Financeiro. |

## O robô

- O catálogo ganhou os perfis Vendas, Atendimento e Almoxarife e os endereços novos.
- A parte da Frivo IA passou a conferir também as ferramentas do app.
