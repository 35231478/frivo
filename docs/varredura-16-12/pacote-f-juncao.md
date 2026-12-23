# Pacote F: um dia de escritório na master (22/12)

Testado: `master` em `f45eb9406` (Pacote F e #1392), build de produção, banco local com o SQL do pacote.
Empresa nova (Climafrio), criada pelo dono do Frivo. Perfis: Ana (Administrador), Fábio (Financeiro), Tiago (Técnico)
e Carla (perfil novo "Conferência bancária": financeiro só visualizar, fluxo de caixa e conciliar).
Telas em 1440 e 390. Prints em `prints/pacote-f-*`.

## O dia, em ordem

| Passo | Quem | Resultado |
|---|---|---|
| Nova empresa, primeiro acesso, dados da empresa, usuários, link de acesso | Dono, Ana | ok (ver O1, O4) |
| Cliente pelo cadastro completo, sem nome fantasia | Ana | defeito F1 |
| Serviço com alíquota de ISS, dados fiscais, módulo de licitações | Ana | ok (ver O5, O6) |
| Licitação PE 45/2027: planilha, BDI 26,24%, piso, lances, "Abaixo do piso" | Ana | ok: conta refeita à mão |
| Encerrar como Ganha, aba Execução, repartir o valor final, vincular cliente | Ana | ok (ver O8, O11) |
| Gerar contrato pela licitação, Faturar o mês | Ana | ok (ver O9, O10) |
| NFS-e da fatura: pendências com link, salvar rascunho, reabrir, descartar | Ana, 1440 e 390 | ok (ver N1, N2) |
| DRE: grupo "Contratos públicos" com categoria, linhas da DRE ao lado | Ana | ok |
| Conta bancária, OFX, conciliar com busca, novo lançamento na conciliação | Ana, Fábio | ok |
| Conciliação com perfil sem Contas a receber | Carla | ok: a receita explica o que falta; a despesa concilia |
| Pacote do contador (exportação em segundo plano), dezembro | Fábio | ok: ZIP em 2,6 s, 9 arquivos e LEIA-ME |
| Produto com estoque, 2 entradas (10 × 500 e 5 × 560), custo médio, saída | Ana | ok: custo médio 520,00; ajuste para 530,00; 12 × 530 = 6.360,00 |
| Abas Disponível, Reservado, Esgotado, Todos | Ana | ok |
| Varredura de 171 rotas (status, erro, largura) | Ana 1440 e 390, Fábio 1440 | ok: só erros do ambiente (PlugNotas 503, mapa) |

Nenhum fluxo do Pacote F quebrou na junção: build, typecheck e as rotas passaram.
O defeito sério do dia (F1) é anterior ao pacote; vai corrigido aqui por aparecer em cinco telas do mesmo fluxo.

## Corrigidos neste PR

**F1. Cliente sem nome fantasia aparece sem nome.**
Passo: Clientes › Novo (cadastro completo), deixar Nome fantasia vazio, salvar. Abrir Nova OS, Faturas ou o pacote do contador.
O formulário manda `nomeFantasia: ""`, o servidor gravava `""` e o resto do sistema lê `nomeFantasia ?? nome`.
Resultado: opção em branco no seletor de cliente (Nova OS, contrato, orçamento, licitação › Execução), "?" na lista de Faturas,
bloco do cliente sem nome no documento da fatura e "(Sem nome)" na planilha de contas do pacote do contador.
O cadastro rápido já gravava nulo; só o cadastro completo gravava `""`.
- Gravação: `clienteSchema` passa a guardar nulo para nome fantasia em branco (criação e edição completa).
- Leitura: `nomeExibido` e a opção do seletor de cliente tratam `""` como sem fantasia. As telas do dia (lista de Faturas,
  documento da fatura, relação de contas do contador) passam a usar `nomeExibido`.
- Teste: `tests/unit/cliente-fantasia-vazia.test.ts`.
- Prints: `pacote-f-f1-os-{antes,depois}-{1440,390}.png`, `pacote-f-f1-faturas-{antes,depois}-{1440,390}.png`,
  `pacote-f-f1-documento-depois-{1440,390}.png` (bloco CLIENTE do documento da fatura).
- Conferido no build: cliente novo pelo cadastro completo grava nulo; o cliente antigo continua com `""` no banco
  e aparece com o nome no seletor, nas Faturas, no documento e na planilha do pacote do contador.

Clientes já gravados com `""` voltam a mostrar o nome nessas telas. Outras telas ainda leem `nomeFantasia ?? nome` direto
(139 lugares, vários com PR aberto de outra sessão). Para saber quantos clientes estão assim em produção, só leitura:

```sql
SELECT empresa_id, count(*) FROM clientes WHERE nome_fantasia = '' GROUP BY empresa_id;
```

Trocar esses `""` por nulo seria alteração de dado existente: fica para decisão do Edione, fora deste PR.

**O1. "Nasce com os 5 perfis de acesso" na Nova empresa; ela nasce com 6.**
A tela do dono passa a contar os perfis padrão (`perfisPadrao().length`). O comentário da rota também dizia 5.
Prints: `pacote-f-o1-{antes,depois}-{1440,390}.png`.

## Anotados, sem correção aqui

- **N1.** Hora do rascunho da NFS-e em UTC ("salvo às 23:10" às 20:10 de Brasília). O #1424, aberto, já corrige.
- **N2.** A NFS-e não usa o código IBGE gravado no cliente: busca de novo pelo CEP. Sem a busca, pede o código
  com o cliente já preenchido. Anterior ao pacote (#770).
- **O2.** `?secao=` inválida em Configurações mostra "Sem permissão" em vez de abrir a primeira seção.
- **O3.** Usuário com perfil Técnico, sem ficha de técnico, entra na Agenda do escritório e não no app.
- **O4.** Usuário criado sem envio de e-mail: a lista mostra "Enviado em" e "E-mail não enviado" juntos.
- **O5.** Dados fiscais não trazem o código IBGE da cidade já gravada no endereço da empresa.
- **O6.** Empresa nova vê "A empresa desligou este módulo" em módulos que nunca foram ligados.
- **O8.** Repartir o valor final da licitação: a sobra do arredondamento (R$ 4,80 no teste) não aparece.
- **O9.** Gerar contrato pela licitação abre o contrato só com o cliente: sem itens, vigência nem valor.
- **O10.** Fatura do contrato com vencimento 01/01/2027, no primeiro dia da competência, com a regra "30 dias após".
- **O11.** Encerrar como Ganha traz o valor da planilha (81.806,40), não o último lance (75.000,00).
- NFS-e: a descrição do item da LC 116 aparece duas vezes no editor.
- NFS-e: "Abrir Serviços" abre a lista, não o serviço com a pendência.
- Descartar rascunho da NFS-e não pede confirmação.

## Comparação

Financeiro, com o Conta Azul como referência (`docs/financeiro/auditoria-padrao-ca.md`):
conciliação com sugestão, busca e lançamento novo na própria linha, como lá; a janela padrão de ±3 dias é mais estreita.
DRE por grupos próprios e o pacote do contador num ZIP com LEIA-ME cobrem o que lá fica em relatórios separados.

Operacional, com o Field como referência (`docs/os-field/auditoria-padrao-field.md`):
o seletor de cliente da Nova OS é o mesmo padrão (nome e razão social embaixo); F1 deixava a opção vazia.
Licitações e custo médio não têm equivalente no Field.
