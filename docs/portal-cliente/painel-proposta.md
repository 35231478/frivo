# Portal do cliente: painel inicial e acessos por local (proposta)

Proposta aprovada pelo Edione em 08/12/2026, com todas as decisões como recomendado (Parte 3). Cada parte vira um PR pequeno, um verde antes do próximo.

- Parte 1: o painel inicial (Início), com duas direções e rascunhos estáticos a 1366 e a 390.
- Parte 2: acessos por local. Mostra o que existe hoje e o desenho dos itens (a) a (j).
- Parte 3: decisões pedidas e a ordem dos PRs.

Os códigos PC-xx são do registro da varredura (`docs/varredura/portal-cliente.md`). Os nomes seguem `docs/vocabulario.md`: Local, Painel, Inativar.

---

## Parte 1. O painel inicial

### Quem entra e o que procura

| Quem | Locais | O que quer saber ao entrar |
|---|---|---|
| Gestor de facilities | Vários (rede, colégio, hospital) | Se tem algo para aprovar, em qual local o técnico está, se o PMOC está em dia para a fiscalização. |
| Síndico | Um, às vezes com blocos | Quando o técnico vem e o que foi feito na última visita. |
| Dono de loja | Um | Abrir um chamado rápido quando o ar para e saber quando o técnico vem. |

São sempre as mesmas quatro perguntas:
1. Tem algo para eu fazer?
2. Quando o técnico vem?
3. O que foi feito da última vez?
4. Estou em dia com o PMOC?

A ação principal é abrir um chamado.

### O que existe hoje

Print atual em `docs/varredura/prints/portal-cliente/` (Colégio, três locais). De cima para baixo:
1. Início, com o nome do cliente como subtítulo, e o botão Abrir chamado.
2. Aguardando você.
3. Equipamentos que pedem atenção.
4. Em andamento (chamados) e Próximas visitas (programadas), lado a lado.
5. Documentos e PMOC (planos e os três últimos relatórios).
6. Equipamentos (resumo do PMOC e os que pedem atenção).

O que atrapalha:
- **PC-18:** "Próximas visitas" é uma lista no Início e outra diferente na Agenda.
- **PC-25:** o subtítulo repete o nome do cliente, que já está no topo.
- **Divisão que o cliente não usa:** chamado e visita programada ficam em colunas separadas. Para quem entra, os dois respondem à mesma pergunta: quando o técnico vem.
- **PMOC em três lugares:** nos documentos (os planos), nos equipamentos (o resumo) e na Agenda.
- **Última visita escondida:** o último relatório aparece como "Relatório REL-906", sem dizer de qual serviço nem de qual local.

### Regras comuns às duas direções

1. **Abrir chamado** é o único botão cheio da tela. Fica no topo e, no celular, ocupa a largura toda.
2. **Precisa de você** (no lugar de "Aguardando você") tem uma linha por item e a ação na própria linha: Aprovar, Confirmar, Ver fatura. O que vence primeiro vem primeiro. Entra aqui o contrato que vence em 30 dias, só para quem aprova.
3. **Em andamento** junta numa lista só os chamados abertos e as visitas programadas dos próximos 7 dias. A lista é ordenada por quando o técnico vem. À direita, a resposta em palavras:
   - "Técnico no local desde 09:00";
   - "Técnico vem amanhã, 14:00";
   - "Aguardando agendamento".

   O equipamento parado (A34) entra aqui, com o que falta ("Aguardando peça"). O resto da programação fica na Agenda, o que resolve o PC-18: o Início mostra os próximos dias e a Agenda, tudo.
4. **Última visita** é a última OS concluída: serviço, local, dia, técnico e o link direto para o relatório.
5. **PMOC** é uma linha:
   - em dia: ponto verde, a validade do plano e a próxima preventiva;
   - atrasado: "2 equipamentos com a preventiva atrasada" e "Ver equipamentos";
   - sem PMOC: o bloco não aparece.
6. **Sem gráfico e sem número solto.** Cada número fica ao lado da ação que ele pede. O contador só aparece no título de uma lista.
7. **Bloco vazio não aparece.** Se tudo estiver vazio, aparece "Nenhuma pendência" e o botão Abrir chamado.
8. **Sem subtítulo com o nome do cliente** (PC-25). A frase de boas-vindas que a empresa escreveu (`boasVindas`) continua, se existir.
9. **O resto fica a um clique,** no menu (Chamados, Equipamentos, Agenda, Documentos, Faturas) e no link de cada bloco.
10. **Cada bloco respeita a permissão da pessoa** e, com a Parte 2, o local dela.

### Direção A: uma lista

Rascunho: `rascunhos/direcao-a.html`. Prints:
- `rascunhos/direcao-a-1366.jpg`
- `rascunhos/direcao-a-390.jpg`

Os blocos seguem nesta ordem:
1. Abrir chamado.
2. Precisa de você.
3. Em andamento.
4. Lado a lado: Última visita e PMOC.

O local aparece na linha de apoio de cada item. É a mesma tela para quem tem um local ou vinte.

![Direção A, 1366](rascunhos/direcao-a-1366.jpg)

### Direção B: por local

Rascunho: `rascunhos/direcao-b.html`. Prints:
- `rascunhos/direcao-b-1366.jpg`
- `rascunhos/direcao-b-390.jpg`

"Precisa de você" fica no topo, para o cliente todo. Abaixo vem um cartão por local, e cada cartão tem:
- o nome e um selo só quando algo pede a pessoa ("1 para confirmar", "Técnico no local");
- até duas linhas de estado (quando o técnico vem, PMOC);
- a última visita com o relatório;
- "Abrir chamado" já com o local preenchido.

Com um local só, a tela é a da direção A.

![Direção B, 1366](rascunhos/direcao-b-1366.jpg)

### Comparação

| | A: uma lista | B: por local |
|---|---|---|
| Cliente com um local | Igual nas duas | Igual nas duas |
| Gestor com 3 locais | Lê tudo em uma lista, e o local vem em cada linha | Vê de relance qual local tem algo |
| Rede com 20 lojas | A lista continua do mesmo tamanho (só o que está em andamento) | São 20 cartões, e a maioria diz "nada acontecendo". Precisa de corte e de "Ver todos os locais" |
| Usuário de local (Parte 2) | Vê a mesma tela, só com o local dele | Fica com um cartão só, o que é a direção A |
| Repetição | Nenhuma | O cartão repete o que "Precisa de você" e a Agenda já dizem |
| Custo | Reorganizar o que já existe e escrever a frase de "quando o técnico vem" | O mesmo, mais o resumo por local (uma consulta por bloco, agrupada) |

### Recomendação

**A direção A, com o filtro "Todos os locais" no topo para quem tem dois locais ou mais.** É o mesmo componente do #600, em Documentos e Agenda.

Por quê:
- Responde às quatro perguntas na mesma ordem, para os três perfis.
- Não cresce com o número de locais.
- É a tela que o Usuário de local da Parte 2 vê, sem um caso à parte.

O que vem de bom da B, e fica:
- o local na linha de cada item;
- "Abrir chamado" já com o local, quando o filtro está ligado.

### Como entraria (depois da aprovação)

1. **PR 1:**
   - "Precisa de você";
   - "Em andamento", juntando chamados e visitas dos próximos 7 dias, com a frase de quando o técnico vem;
   - o fim do subtítulo (PC-25) e da segunda lista de visitas (PC-18).
2. **PR 2:**
   - Última visita e PMOC numa linha;
   - fim do bloco "Documentos e PMOC" e do resumo duplicado em Equipamentos;
   - o filtro de local no Início.

Não precisa de SQL: os dados já existem (OS, atividades com dia e hora, relatórios, planos do PMOC).

---
## Parte 2. Acessos por local

### O que existe hoje

| Assunto | Hoje | Onde |
|---|---|---|
| Quem é a pessoa | `ContatoCliente`, com senha, `permissoes` (JSON), `ultimoAcesso` e `trocarSenha`. Não há ligação com o Local. | `prisma/schema.prisma` (model ContatoCliente) |
| Permissões | Nove chaves por pessoa: ver OS, abrir chamados, documentos, equipamentos, financeiro, boletos, aprovar medições, ver valores, pedido de compra. A empresa marca na ficha. | `lib/utils.ts` (PERMISSOES_PORTAL) |
| O que a pessoa vê | Tudo filtra por cliente. Quem só abre chamados vê só os chamados que abriu (#581). Nenhuma consulta filtra pelos locais da pessoa. | `lib/portal-server.ts` (escopoDasOs) |
| Filtro de local | Chamados (#581), Equipamentos (#583), Documentos e Agenda (#600). É um filtro de tela e não restringe o que a pessoa pode ver. | |
| Limite de acessos | Não existe. Por cliente só existe "Portal ativo", e a chave sai da tela com o #579 (o portal liga ao liberar o primeiro acesso). | `Cliente.portalAtivo` |
| Liberar o acesso | O escritório gera uma senha provisória, que aparece uma vez para repassar. No 1º acesso, a pessoa troca a senha. Com o #579, liberar também manda por e-mail o convite com o link para criar a senha (vale 72 horas). | `acesso-portal/route.ts`, `lib/portal/senha-provisoria.ts`, #579 |
| Tirar o acesso | O escritório revoga: senha apagada e permissões guardadas. A sessão cai na hora, porque é conferida a cada leitura. | `acesso-portal/route.ts` (DELETE), `lib/sessao-portal.ts` |
| Histórico do acesso | Não há registro de quem liberou, revogou ou mudou permissões. | |
| Autogestão | Não existe. No portal, a pessoa só muda a própria senha. | |
| Avisos | Não há tela de avisos no portal. E-mail e WhatsApp saem pela preferência de cada contato por assunto (Ordens, Orçamentos, Financeiro), não pelo local. "A caminho" e "Cheguei" vão para quem abriu o chamado e para o contato de Ordens. | `lib/email.ts`, `lib/execucao/aviso-cliente.ts` |
| Quem abriu o chamado | `OrdemServico.contatoOrigemId`, preenchido pelo portal, pelo QR com a pessoa logada ou com e-mail conhecido, e pelo WhatsApp. Com o QA-24 e o QA-31 (já na master), a OS também guarda o canal (`canalAbertura`) e o nome de quem pediu (`solicitanteNome`), e a central da OS mostra "Aberta por Ana (QR Code)". O telefone do QR sem login continua só no texto da descrição. | `lib/os/quem-abriu.ts`, `app/api/qr/[token]/chamado/route.ts` |
| Aprovar orçamento | Não tem permissão própria. Quem vê valores vê todos os orçamentos enviados; os outros, só os endereçados a eles. A aprovação é pela página pública do orçamento (link com token), com nome e CPF digitados, e não guarda qual contato aprovou. | `dashboard/page.tsx`, `api/publico/orcamentos/[token]/aprovar` |
| Aprovar fatura | `aprovarMedicoes` decide se o botão aparece. A aprovação é pela página pública (link com token). | `financeiro/page.tsx`, `api/publico/medicoes/[token]/aprovar` |
| O que tem local no banco | OS, orçamento, equipamento, PMOC, laudo e obra têm `unidadeId`. O relatório tem local pela OS. A fatura (medição) e a conta a receber são do cliente ou do contrato, sem local. | |

### (a) Os papéis

Dois papéis. Cada papel é um conjunto de permissões que a empresa já conhece, e não uma terceira lista de chaves.

| | Administrador | Usuário de local |
|---|---|---|
| Locais | Todos do cliente | Os que a empresa ou o Administrador escolheu (normalmente um) |
| Permissões | As que a empresa marcar, como hoje | As que a empresa marcar para os usuários de local daquele cliente. Padrão: abrir chamados, ver chamados e OS, equipamentos e documentos, tudo do local |
| Convida pessoas | Sim, se a autogestão estiver ligada | Não |

Quem já tem acesso hoje fica sem papel gravado. O sistema trata essa pessoa como Administrador, com as permissões que já tem. Nada muda para os clientes atuais até a empresa escolher locais para alguém. Por isso não precisa de UPDATE.

### (b) O limite por cliente

- **Padrão:** um acesso por Local ativo, mais um Administrador. O Colégio, com três locais, teria até quatro acessos.
- **Por cliente:** a empresa pode trocar o número na ficha. Vazio volta ao padrão.
- **Quem conta:** só acessos ativos, ou seja, pessoa ativa, com senha ou convite dentro da validade, e não bloqueada. Inativado e convite vencido não contam.
- **Limite atingido:** o botão "Convidar" fica desligado, com a frase "Limite de 4 acessos atingido. Inative um acesso ou peça à empresa para aumentar." Para o escritório, a frase é "Aumente o limite na ficha".

### (c) O convite

- **Quem convida:** o escritório (já existe no #579, por e-mail), ou o Administrador com a autogestão ligada.
- **O que se informa:** nome, e-mail ou WhatsApp e o local.
- **O link:** é o convite do #579, assinado, de uso único, com validade de 72 horas (a mesma do convite de usuário interno). Usa o mecanismo do "Esqueci minha senha" (`lib/portal/recuperacao.ts`), com a marca de convite.
  - Leva à tela de nova senha, onde a pessoa cria a própria senha. Com o #605, o link vencido avisa ao abrir.
  - O que falta é o convite sem senha provisória: hoje o link vale para quem já tem uma senha gravada (a provisória). Para o convite feito pelo Administrador, o acesso nasce só com o convite, e a senha é criada pelo link.
  - Link vencido ou usado: a tela avisa ao abrir e oferece "Pedir novo convite", que avisa quem convidou.
- **Por e-mail:** sai pelo sistema.
- **Por WhatsApp:** como nos outros avisos, abre o WhatsApp de quem convida com a mensagem pronta. Ela começa pela saudação padrão ("Olá, Rui."). O sistema não envia WhatsApp sozinho.
- **Na lista:** o convite pendente aparece como "Convite enviado em 08/12" e reserva a vaga até vencer.
- **Senha provisória:** fica só para o escritório, como plano B (por exemplo, quando a pessoa está ao telefone). O convite passa a ser o padrão.

### (d) Inativar

- "Inativar acesso" apaga a senha e o convite pendente, e a sessão cai na hora (já é assim).
- A vaga volta para o limite.
- Os chamados abertos por ela, as aprovações e os relatórios recebidos continuam com o nome dela.
- Cada ação fica no histórico do acesso: liberou, convidou, aceitou, inativou, reativou, bloqueou, trocou o local, trocou o papel ou o limite. Guarda quem fez e quando.
- Reativar manda um convite novo.

### (e) O que a empresa pode fazer (ficha do cliente, aba Portal)

- **Ver a lista de acessos.** Cada linha tem nome, papel, locais, situação ("Ativo", "Convite enviado", "Inativo", "Bloqueado"), último acesso e quem convidou.
- **Bloquear e desbloquear** uma pessoa. O Administrador do cliente não desbloqueia, e o bloqueio não devolve a vaga.
- **Trocar o limite.**
- **Trocar o Administrador.** É um por cliente. O anterior vira Usuário de local, ou é inativado, à escolha de quem troca.
- **Ligar e desligar a autogestão.** Desligada, o Administrador deixa de ver "Pessoas" no portal, e só a empresa convida e inativa. O padrão é desligada.
- **Escolher as permissões do Usuário de local** daquele cliente.
- **Ver o histórico do acesso.**

No portal, com a autogestão ligada, o Administrador ganha "Pessoas" no menu:
- a lista dos usuários de local;
- Convidar;
- Reenviar convite;
- Inativar;
- Trocar o local.

O Administrador não muda as permissões. Elas são as que a empresa definiu.

### (f) Financeiro e aprovação de orçamento

- **Faturas, boletos e aprovação de fatura:** só o Administrador, com as permissões de hoje. A fatura e a conta a receber são do cliente ou do contrato, não do local, e mostrar a fatura inteira a quem cuida de um local abriria o valor dos outros.
- **Orçamento:** o orçamento tem local.
  - O Usuário de local vê os orçamentos do local dele, sem valores, a não ser que a empresa ligue "ver valores" para os usuários de local.
  - Aprova só se a empresa ligar "Aprovar orçamento do local". O padrão é desligado.
  - O Administrador aprova todos, como hoje.
- **Quem aprovou:** a aprovação pelo portal guarda qual contato aprovou, além do nome e do CPF digitados. Hoje não guarda.
- **Link público:** a página pública do orçamento e da fatura continua valendo pelo link (é o que vai por e-mail). O portal só deixa de mostrar o link a quem não pode aprovar.

### (g) Avisos só do local da pessoa

- **Aviso de algo com local** (OS, "A caminho", "Cheguei", relatório, orçamento, PMOC, confirmação do serviço): vai para quem abriu o chamado e para os contatos daquele assunto que têm o local.
  - O Usuário de local de outro local não recebe.
  - O Administrador recebe se tiver marcado o assunto, como hoje.
- **Aviso financeiro:** nunca vai para Usuário de local.
- **A regra num lugar só:** um filtro por local depois da escolha por assunto, nos destinatários de hoje (`destinatariosDaOs`, `destinatariosDoRelatorio`, orçamento e PMOC). Contato sem papel continua recebendo como hoje.
- **Confirmações pendentes (observação O3):** o Usuário de local só vê as do local dele. A trava "confirmar antes de abrir outro chamado" vale por local para ele.

### (h) Cada chamado guarda quem abriu

- **Já guarda:**
  - qual contato abriu, no portal, no QR com a pessoa conhecida e no WhatsApp (`contatoOrigemId`);
  - o canal e o nome de quem pediu (`canalAbertura`, `solicitanteNome`), com o QA-24 e o QA-31. A central da OS mostra "Aberta por Ana (QR Code)".
- **Falta só o telefone do QR sem login** num campo próprio (`solicitanteContato`), para o escritório retornar sem abrir a descrição. O registro antigo continua como está, sem UPDATE.

### (i) O filtro de local em todas as rotas e PDFs

- **Uma função só:** `escopoDoContato(user)` devolve o filtro dos locais da pessoa. Para o Administrador e para quem não tem papel, devolve nada.
- **Telas e consultas que passam a usá-la:**
  - chamados (lista e detalhe);
  - Início;
  - equipamentos (lista, detalhe e foto);
  - Agenda;
  - Documentos: relatórios pela OS, PMOC, laudos, ART e documento do PMOC;
  - obras;
  - ocorrências;
  - novo chamado (o seletor de local mostra só os locais da pessoa).
- **Relatório mensal do contrato:** o contrato cobre vários locais, então o Usuário de local não vê esse relatório, a não ser que o contrato seja só do local dele.
- **Links públicos** (relatório, orçamento, fatura):
  - continuam valendo pelo token, porque é assim que vão por e-mail;
  - o portal só lista os do local da pessoa.
- **Teste de cerca:** um teste percorre todas as rotas do portal e falha se alguma consulta não passar por `escopoDoContato`. Funciona como o ratchet de textos. Outro teste troca ids na URL com um Usuário de local, nos moldes do teste de isolamento que a varredura já fez.

### (j) O chamado pelo QR sem login

- O QR é do equipamento, então o local já é conhecido.
- **Qualquer pessoa** (um professor, um lojista) abre o chamado sem login, como hoje. O chamado entra naquele local com o nome e o telefone digitados.
- **No portal,** o Usuário de local daquele local vê o chamado, mesmo sem ter sido ele quem abriu, porque o filtro é pelo local. Recebe também os avisos do chamado.
- **Pessoa logada lendo o QR de um local que não é dela:** o chamado entra como sem login, com o nome digitado, e ela não o acompanha pelo portal. O histórico do equipamento na página do QR, para quem está logado, segue a mesma regra.

### O que muda no banco (só aditivo, para quando for aprovado)

| SQL (em `prisma/sql/`) | Para quê |
|---|---|
| `contatos_cliente`: `papel_portal` (texto, nulo = como hoje), `acesso_bloqueado_em`, `convite_enviado_em`, `convidado_por_contato_id` | Papel, bloqueio, convite |
| Nova `contato_cliente_locais` (`empresa_id`, `contato_id`, `unidade_id`) | Os locais de cada Usuário de local |
| `clientes`: `portal_limite_acessos` (nulo = padrão), `portal_autogestao` (padrão falso), `portal_permissoes_local` (JSON) | Limite, autogestão, permissões do Usuário de local |
| Nova `acessos_portal_eventos` (`empresa_id`, `cliente_id`, `contato_id`, ação, quem fez, quando) | Histórico do acesso |
| `ordens_servico`: `solicitante_contato` (o `solicitante_nome` já veio com o QA-24) | Chamado pelo QR sem login |
| `orcamentos`: `aprovado_por_contato_id` | Quem aprovou pelo portal |

- Tudo com `empresa_id` e consultado com `empresaId` e `clienteId` da sessão.
- Nenhum UPDATE: a pessoa sem papel continua como hoje.

---

## Parte 3. Decisões e ordem dos PRs

### Decisões (Edione, 08/12/2026)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Painel | Direção A (uma lista), com o filtro "Todos os locais" para quem tem dois locais ou mais. |
| 2 | Usuário de local com mais de um local | Pode, com um local como padrão. |
| 3 | Convite pendente reserva a vaga | Sim, pelas 72 horas do convite (#579). |
| 4 | Administrador | Um por cliente. A troca é feita pela empresa. |
| 5 | Usuário de local aprova orçamento do local | Não, por padrão. A empresa liga por cliente. |
| 6 | Senha provisória | O convite é o padrão. A senha provisória fica só como plano B do escritório. |
| 7 | Relatório mensal do contrato | Fica fora para o Usuário de local quando o contrato cobre outros locais. |
| | Limite padrão | Um acesso por local mais o Administrador, ajustável por cliente. |

Regras da construção:
- PRs pequenos, um verde antes do próximo.
- SQL só aditivo.
- Nada muda para os clientes atuais até alguém receber um papel.

### Ordem dos PRs

1. **Painel inicial, PR 1 e PR 2** (Parte 1). Não depende do resto.
2. **Escopo por local:** SQL aditivo, `escopoDoContato` em todas as rotas e PDFs, e o teste de cerca. Para os clientes atuais nada muda, porque ninguém tem papel.
3. **Escritório:** a aba Portal com papel, locais, limite, bloqueio, Administrador, autogestão e histórico.
4. **Convite** do Administrador, por e-mail e WhatsApp, sobre o convite do #579, sem senha provisória.
5. **Pessoas no portal,** para o Administrador com autogestão.
6. **Avisos por local,** o telefone do QR sem login e "quem aprovou" no orçamento.
