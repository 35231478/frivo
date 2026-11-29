# Varredura do chat de ponta a ponta (CHAT-1, 1.1, 1.2, 1.3, CHAT-2 A e B)

Percorri o chat inteiro como um cliente **novo**, de outra empresa, usando sozinho, sem tutorial: o escritório e o app do técnico, do primeiro acesso à transferência entre setores. Tudo com dados fictícios.

## Como foi feito

1. **Duas empresas fictícias do zero**, num banco local (nunca o de produção).
   - **Gelo Norte:**
     - a administradora Rita;
     - o encarregado Igor;
     - os técnicos Lia e Marcos;
     - a atendente Nina, do setor Financeiro;
     - o Otto, sem permissão de OS nem de Conversas.
   - **Polar Sul:** criada só para conferir o isolamento entre empresas.
2. **Navegação real (Playwright)** no escritório, em **1366×768 e 1200×800**, e no app do técnico, em **390×844**, emulando iPhone (Safari) e Android (Chrome). O percurso:
   - conversa por pessoa e por OS;
   - mensagem com e sem OS, responder e foto;
   - foto vinculada ao equipamento;
   - ✓✓, presença e situação;
   - nome e imagem da conversa;
   - Meu encarregado e setores;
   - transferência;
   - fila sem sinal e recusa com motivo;
   - sino;
   - rota direta sem permissão.
3. **Leitura do código por área:** servidor e permissões, telas do escritório e app do técnico. Em cada área procurei:
   - botão que não faz nada;
   - estado vazio e erro sem mensagem;
   - contagem errada e duplicidade;
   - texto inconsistente;
   - privacidade entre setores, líder e admin;
   - isolamento entre empresas;
   - lentidão.

**Resultado:**
- **Navegação:** a navegação ficou limpa: sem tela de erro, sem 5xx e sem estouro de largura em 1200 a 1366 px nem no celular.
- **Lógica:** as pontas soltas estavam **na lógica**: privacidade entre canais, ✓✓, fila do app e estados vazios. São **49 pontos**:
  - **27 corrigidos nesta leva**. Destes, 23 têm teste próprio, que fica vermelho quando a correção é desfeita (mutação). Os outros 4 são acabamento sem regra a testar: S12, A11, A12 e A15;
  - os demais são decisão de produto (lista no fim) ou ajuste de baixo impacto para uma próxima leva.
- **Banco:** nenhum SQL novo.
- **Regras mantidas:**
  - **Mensagem do chat nunca se edita nem se apaga.** Nenhuma rota faz isso; conferido nesta varredura.
  - Nada mudou em perfis nem em configuração.

## O que está certo (conferido, sem mudança)

| Ponto | Como conferi |
|---|---|
| Sem a permissão Conversas e sem OS, não vê nada | O Otto recebe 403 em todas as rotas de conversa. `/conversas` pela URL vai para sem-permissão. O ícone do topo e o sino não aparecem para ele. |
| Isolamento entre empresas | Toda consulta de conversa, setor, leitura e foto filtra por `empresaId`. Uma OS, pessoa, setor ou foto de outra empresa, pedida pela URL, dá 404. |
| Mensagem nunca se edita nem se apaga | Nenhuma rota `PATCH` ou `DELETE` de mensagem. O único `PATCH` é o do equipamento da foto. |
| Setor: quem não atende não vê | A conversa, o contador e a foto de um setor não chegam a quem não atende o setor; o admin vê todos os setores. |
| Líder e equipe | O encarregado vê só a própria equipe. O técnico de fora da equipe recebe a recusa "fora da equipe". |
| Tela em 1200 e 1366 px | A lista, a conversa, o modal de transferir e a configuração de setores aparecem sem corte e sem rolagem lateral. |
| App em 390 px (iPhone e Android) | A lista curta (Escritório, Meu encarregado, setores), a conversa, o teclado e o rodapé, como no HOTFIX iOS. |

## Tabela

Gravidade: **Alta** é vazamento de privacidade, perda de mensagem ou serviço travado. **Média** é número ou estado errado que confunde. **Baixa** é acabamento ou desempenho.

### Servidor e permissões

| # | Achado | Gravidade | Corrigido ou decisão |
|---|---|---|---|
| S1 | Na lista de OS do chat, **pesquisar apagava o "Ver só os próprios"**: as duas condições tinham `OR` e uma sobrescrevia a outra. Com a busca, a pessoa via OS dos outros. | Alta | **Corrigido.** As condições agora se somam (`AND`). Teste PG. |
| S2 | **✓✓ marcado pelo colega do mesmo lado.** Abrir a conversa no escritório marcava como lida a mensagem de outro colega do escritório, e o técnico aparecia como quem leu. No app, o técnico A marcava a mensagem "para o B". | Média | **Corrigido.** O ✓✓ só marca o que veio do outro lado: o escritório lê o que veio do app; o técnico lê o que veio para ele ou para todos. Vale na conversa por pessoa e na da OS. Teste PG e regra pura. |
| S3 | **A foto de um setor ou do encarregado podia ir para o relatório do cliente.** A rota de vincular a foto ao equipamento aceitava qualquer canal, e o relatório pegava a foto marcada "no relatório" de qualquer canal. | Alta | **Corrigido.** Nos dois lugares, só a foto da conversa principal. Teste PG: o `PATCH` dá 404 e o relatório sai sem a foto. |
| S4 | **Citação atravessando canais.** Responder na conversa principal podia citar uma mensagem de setor; e o trecho citado de uma mensagem de setor chegava a quem não atende o setor. | Média | **Corrigido.** Só se cita mensagem da principal, e a citação segue o que a pessoa pode ver. Teste PG. |
| S5 | **O técnico via, na tela da OS do app, a mensagem do escritório "para outro técnico"** da mesma OS. | Alta | **Corrigido.** Da principal, o técnico vê a mensagem para todos, a para ele e as dele. Vale na tela da OS e na conversa. Teste PG e regra pura. |
| S6 | **O push ignora a permissão Conversas e o escopo.** Na direção contrária, quem atende um setor mas não tem OS › Visualizar não recebe o push do setor. | Média | **Decisão D1.** |
| S7 | **O sino "Comentários de campo" contava OS fora do "Ver só os próprios"**: o aviso não apagava nunca, porque a pessoa não consegue abrir essas OS. | Média | **Corrigido.** O sino usa o mesmo escopo das OS. Teste PG. |
| S8 | Sem Conversas, mas com OS, a pessoa ainda vê e escreve no chat **dentro da OS** (decisão registrada em `chat-1.md`). O SUPER_ADMIN não vê os canais de setor. | — | **Decisão D2:** manter ou não. |
| S9 | O contador do topo faz uma consulta por conversa (N+1). Hoje é rápido com poucas conversas; cresce com a empresa. | Baixa | Próxima leva (desempenho, sem mudar a regra). |
| S10 | A primeira leitura de uma conversa longa não tem teto. | Baixa | Próxima leva (paginação já existe para trás; falta o teto da 1ª). |
| S11 | A transferência não é idempotente: um clique duplo grava dois avisos. | Baixa | Próxima leva. O botão já fica desabilitado durante o envio, então só acontece com a rede muito lenta. |
| S12 | O contador de não lidas de setor e encarregado tem um teto de 5.000 mensagens, sem ordem: o que ficava de fora era um recorte qualquer. | Baixa | **Corrigido.** O que fica de fora são as mais antigas. Sem teste próprio, porque exigiria 5.000 mensagens; a ordenação está no código. |
| S13 | **Avisos de transferência: só os 100 mais antigos.** A partir da 101ª transferência, as novas nunca apareciam. | Média | **Corrigido.** Aparecem os 100 mais novos, em ordem. Teste PG com 105 transferências. |
| S14 | O contador da visão "OS" e o da visão "Pessoas" contam coisas diferentes. Para o admin, o contador de setor soma todos os setores. | Média | **Decisão D5.** |
| S15 | A idempotência pelo `clientId` compara poucos campos. Na prática o `clientId` é único por aparelho. | Baixa | Próxima leva. |
| S16 | Responder uma mensagem marca como respondida a OS inteira, não só a conversa. | Baixa | Próxima leva. |
| V1 | **Setor com nome repetido.** Salvar duas vezes seguidas, ou duas pessoas ao mesmo tempo, criava dois setores "Financeiro". | Média | **Corrigido.** É recusado com a mensagem "Já existe um setor com este nome. Atualize a página e confira a lista." Teste PG. |

### Escritório

| # | Achado | Gravidade | Corrigido ou decisão |
|---|---|---|---|
| O1 | **O modal Transferir perdia o destino e o motivo** quando chegava uma novidade em tempo real, enquanto a pessoa ainda escrevia. | Média | **Corrigido.** O modal só se monta ao abrir. Teste de tela. |
| O2 | **A presença (ponto verde) e a situação "Em execução" do técnico não atualizavam sozinhas.** Só mudavam com uma mensagem nova. | Média | **Corrigido.** O tempo real avisa também quando muda a situação de um técnico. Regra pura. |
| O3 | O sino é recalculado em toda carga de conversa. | Baixa | Próxima leva (desempenho). |
| O4 | **Sem rede antes da primeira carga, a conversa aparecia vazia**, como se não houvesse mensagens. | Média | **Corrigido.** Aparece a mensagem "Sem conexão: a conversa não foi carregada. Tente de novo em instantes." Teste de tela. |
| O5 | **Erro na lista de conversas:** "Carregando…" para sempre e nenhum jeito de tentar de novo. | Média | **Corrigido.** A mensagem de erro vem com o botão "Tentar de novo". Teste de tela. |
| O6 | **O texto digitado durante o envio era apagado** quando a mensagem anterior terminava de subir. | Média | **Corrigido.** Só se limpa o campo se o texto continua o mesmo que foi enviado. Teste de tela. |
| O7 | **O link ou push com `?pessoa=` não trocava a conversa quando a tela de Conversas já estava aberta.** | Média | **Corrigido.** A tela segue a URL; sem pessoa na URL, a conversa fecha. Teste de tela. |
| O8 | O chip "Escritório" nunca mostra a contagem. | Baixa | Próxima leva. |
| O9 | O chip e o destino da transferência diziam "Escritório", e não o nome que a empresa deu à conversa (CHAT-1.3). | Baixa | **Corrigido.** Teste de tela com "Central Gelo". |
| O10 | A lista não protege contra uma resposta antiga que chega depois de uma nova. | Baixa | Próxima leva. |
| O11 | A conversa é carregada duas vezes ao abrir. | Baixa | Próxima leva (desempenho). |
| O12 | **Sem a permissão de OS, as abas Pessoas e OS apareciam**, e a aba OS dava 403. | Média | **Corrigido.** Sem OS, não aparecem as abas, a pesquisa de OS nem o link de OS pela URL. Teste de tela. |
| O13 | **"Outra OS" sem resultado ou com erro: nada aparecia.** | Baixa | **Corrigido.** Aparece "Nenhuma OS encontrada." ou "Não foi possível pesquisar. Tente de novo." Teste de tela. |
| O14 | No computador com tela de toque, o Enter quebra linha em vez de enviar. | Baixa | **Decisão D7.** |
| O15 | Algumas explicações estão no corpo da tela ou num `title`, em vez da Dica. | Baixa | Próxima leva (acabamento). |

### App do técnico

| # | Achado | Gravidade | Corrigido ou decisão |
|---|---|---|---|
| A1 | **A mensagem com OS ficava "Enviando…" para sempre** quando um passo do serviço da mesma atividade tinha sido recusado (por exemplo, concluir sem o resumo). A tela não dizia o motivo. | Alta | **Corrigido.** A mensagem do chat não espera o serviço travado, no aparelho e no servidor (mesma regra). Teste PG e teste do motor offline. |
| A2 | **A recusa de canal aparecia como recusa de OS.** "Sem encarregado" e "setor inativo" viravam "Esta OS não está atribuída…" ou "OS não encontrada", mesmo sem OS. | Média | **Corrigido.** A recusa da conversa mostra o motivo que o servidor deu. Regra pura. |
| A3 | Um erro do servidor ao abrir a conversa aparece como "Sem sinal". | Baixa | Próxima leva. |
| A4 | **A correção do equipamento da foto, quando recusada, travava o serviço** (checklist, fotos e concluir da mesma atividade). | Alta | **Corrigido.** Essa correção não trava mais o serviço. Regra pura. |
| A5 | **O técnico sem OS › Editar via o campo de escrever**, e a fila recusava a mensagem para sempre. | Média | **Corrigido.** O campo dá lugar ao aviso "Para escrever no chat é preciso a permissão OS › Editar." Teste de tela. |
| A6 | A mensagem recusada continua aparecendo "no aparelho" na tela da OS. No Chat, ela já tem as ações Reenviar e Descartar. | Baixa | Próxima leva. |
| A7 | Escrever numa OS agendada inicia a atividade. | — | **Decisão D3.** |
| A8 | **O push de mensagem do escritório abria a lista do Chat**, e não a conversa. "Abrir no Chat", na OS, também. | Baixa | **Corrigido.** O push abre a conversa com o escritório. Teste PG do push. |
| A9 | A conversa é recarregada inteira a cada novidade. | Baixa | Próxima leva (desempenho). |
| A10 | O título fica vazio até a conversa carregar. | Baixa | Próxima leva. |
| A11 | **Sem sinal e sem nada guardado:** o aviso de sem sinal aparecia junto de "Nenhuma mensagem ainda". | Baixa | **Corrigido.** Aparece só o aviso. |
| A12 | **Reenviar ou descartar uma mensagem recusada falhava calado** (por exemplo, com o aparelho sem espaço). | Baixa | **Corrigido.** Aparece um aviso dizendo o que fazer. |
| A13 | O item "Equipamento da foto" aparecia mesmo com a lista de equipamentos vazia. | Baixa | **Corrigido.** O item só aparece se houver equipamento para escolher. Teste de tela. |
| A14 | O "voltar" do aparelho volta para a conversa anterior, e não para a lista. | Baixa | **Decisão D8.** |
| A15 | A dica do aviso "Mensagem nova no chat", em Perfil › Avisos, usava "você". | Baixa | **Corrigido.** Os outros avisos de OS ("Nova OS para você") estão fora do chat e ficam para a leva do push. |

### Configuração de empresa nova

| # | Achado | Gravidade | Corrigido ou decisão |
|---|---|---|---|
| E1 | Numa empresa nova, só o perfil Administrador vem com a permissão Conversas. Gestor e Financeiro não, e quem atende o setor Financeiro não vê o setor até o admin dar a permissão. | — | **Decisão D4.** Só para empresas novas: nada de UPDATE em perfis existentes. |
| E2 | O motivo da transferência só aparece no escritório; o técnico vê "Transferida para o Financeiro". | — | Feito assim de propósito (`chat-2b.md`). Fica como está. |

## Decisões de produto

| # | Pergunta | Recomendação |
|---|---|---|
| **D1** | **O push do chat deve seguir a permissão Conversas e o "Ver só os próprios"?** Hoje o push segue a permissão de OS. Quem atende um setor sem OS › Visualizar não recebe o push do setor. | Sim: o push segue o mesmo critério da tela. Quem não vê a conversa não recebe o push, e quem atende o setor recebe, mesmo sem OS. |
| **D2** | **Sem Conversas, mas com OS: o chat dentro da OS continua visível e com campo de escrever?** E o SUPER_ADMIN deve ver os canais de setor? | Manter o chat da OS para quem tem OS (é o histórico da OS). O SUPER_ADMIN continua sem ver os setores (privacidade da empresa). |
| **D3** | **Escrever numa OS agendada deve iniciar a atividade?** Hoje inicia. | Não iniciar: a mensagem não é serviço. Hoje o horário de início fica errado quando o técnico avisa antes "chego às 14h". |
| **D4** | **Os perfis Gestor e Financeiro de empresas NOVAS devem vir com Conversas?** | Sim, Visualizar e Enviar. Só no modelo de empresa nova, sem mexer nas que existem. |
| **D5** | **O que o número de não lidas conta?** Na visão OS são mensagens; na visão Pessoas, conversas. No admin, o contador de setor soma todos os setores. | Um critério só, conversas com mensagem nova. No admin, contar só os setores que ele atende de fato. |
| **D6** | **Transferência com clique duplo e rede lenta:** gravar só uma? | Sim (S11). Não muda a regra; é só proteção. |
| **D7** | **Enter no computador com tela de toque:** envia ou quebra linha? | Enviar quando houver teclado físico; quebrar linha só no celular. |
| **D8** | **O "voltar" do aparelho, dentro de uma conversa, vai para a lista ou para a conversa anterior?** | Para a lista, como nos aplicativos de mensagem. |

### O que o Zé decidiu e o que foi feito (PR das decisões)

| # | Decisão | O que mudou |
|---|---|---|
| **D1** | Sim, nos dois casos. | **Escritório:** o push do chat vai só para quem vê a mensagem na tela.<br>• Com OS: OS › Visualizar e o "Ver só os próprios".<br>• Sem OS: Conversas.<br>• Setor: quem atende, com Conversas. Não precisa de OS › Visualizar.<br>• A transferência avisa quem atende o destino e tem Conversas.<br>• Quem está no modo técnico nunca recebe o aviso do escritório.<br>**Destino do toque:** sem Conversas, a mensagem do técnico com OS abre a conversa da OS, que é a que essa pessoa abre.<br>**Preferências:** em Perfil › Notificações, quem só tem Conversas passa a ver "Mensagem nova no chat". |
| **D2** | Manter os dois como estão. | Nada. |
| **D3** | Escrever numa OS agendada **não** inicia a atividade. | **Não iniciam a atividade:** a mensagem do chat e o equipamento da foto do chat, além do "A caminho"/"Cheguei", como antes. A regra fica num lugar só (`NAO_INICIAM`).<br>**Iniciam, como sempre:** o checklist, as fotos e o resto do serviço. |
| **D4** | Aprovada depois. Os perfis Gestor e Financeiro das empresas NOVAS nascem com Conversas (Visualizar e Enviar). | **Empresas novas:** o modelo de criação (`lib/empresa/padroes.ts`) dá Conversas ao Gestor e ao Financeiro.<br>**Fica igual:**<br>• os presets do código;<br>• os perfis das empresas que já existem (nenhum UPDATE e nenhum SQL);<br>• "Completar padrões" numa empresa antiga cria só o perfil que falta e não mexe no Gestor e no Financeiro que ela já tem. |
| **D5** | Contar conversas, com um critério só. No admin, só os setores que ele atende. | **Barra do Chat no app:** conta conversas por ler. Antes somava mensagens.<br>**Selo de cada conversa:** continua com o número de mensagens.<br>**Admin:** vê todos os setores, mas o selo de setor e o ícone do topo contam só os setores em que ele está na lista de atendentes. |
| **D6** | Sim, transferência idempotente. | **Repetida em até 60 segundos** (mesma origem, mesmo destino, mesma pessoa): devolve a transferência que já existe (200), sem gravar outra e sem outro push. Uma trava por conversa faz dois pedidos simultâneos esperarem um pelo outro.<br>**Depois de 60 segundos:** é outra transferência. |
| **D7** | Enter envia com teclado físico; Shift+Enter quebra a linha. | **Teclado físico** é o ponteiro fino (mouse ou trackpad): computador, inclusive com tela de toque. Lá, Enter envia e Shift+Enter quebra a linha.<br>**Sem teclado físico** (celular, tablet sem teclado): Enter quebra a linha e o botão envia.<br>**Composição de acentos (IME):** o Enter não envia no meio dela. |
| **D8** | O voltar dentro da conversa vai para a lista. | **Aberta pela lista:** como antes.<br>**Aberta pelo push ou por um link:** a lista entra no histórico atrás da conversa quando a pessoa tem lista.<br>**"Abrir" do aviso de transferência:** a conversa de destino toma o lugar da atual.<br>**Resultado:** o voltar do celular, dentro de uma conversa, sempre leva à lista. Não leva a outra conversa nem para fora do Chat. |

**Testes das decisões:**
- `chat-decisoes-pg.test.ts` (PostgreSQL real): D1, D5 e D6.
- `chat-decisoes.test.ts` (regras puras): D1, D3 e D7.
- D4:
  - `pronto-janeiro-2.test.ts` (regra pura) e `pronto-janeiro-2-pg.test.ts` (empresa nova criada pela rota) conferem que o Gestor e o Financeiro nascem com Conversas;
  - `pronto-janeiro-2-pg.test.ts` também confere que a empresa antiga não muda.
- Testes de tela:
  - `chat-1-app-ui`: D3;
  - `chat-1-ui`: D7, notebook com tela de toque e celular;
  - `chat-2a-app-ui`: D8.

**Mutação:** 26 mutantes, 26 mortos (24 de D1, D3 e D5 a D8; 2 de D4).
- Um sobreviveu na primeira rodada: a regra "modo técnico não recebe o aviso do escritório".
- Ganhou um caso: um técnico com perfil de atendimento, posto como quem atende o setor.

**Testes de antes:**
- Os de push (`chat-1-pg`, `chat-2b-pg`, `push-pg`, `hotfix-chat-2-pg`, `hotfix-push-e2e-pg`) passaram a criar a mensagem de verdade e a dar perfil às pessoas do escritório.
- O push agora confere o que cada pessoa vê, e um usuário sem perfil não vê nada.

## Testes desta leva

**Testes novos:**
- `tests/unit/chat-varredura-pg.test.ts` (PostgreSQL real, 8 testes):
  - S1, S2, S3, S4, S5, S7, S13 e V1;
  - A1 no servidor.
- `tests/unit/chat-varredura-ui.test.ts` (tela, 9 testes): O1, O4, O5, O6, O7, O9, O12, O13 e A13.
- `tests/unit/chat-varredura.test.ts` (regras puras, 5 testes):
  - A2, A4 e O2;
  - os filtros do ✓✓ e da principal.
- `tests/unit/app-tecnico-offline.test.ts`: novo caso A1 no motor offline do aparelho.
- `tests/unit/chat-1-app-ui.test.ts`: novo caso A5 (sem OS › Editar, sem o campo de escrever).

**Testes ajustados:**
- O endereço do push do escritório para o app agora é `/tecnico?ver=chat&c=principal` (A8): `chat-1-pg`, `push-pg` e `chat-1-app-ui`.
- `hotfix-chat-2`: a lista de operações que não travam inclui a do equipamento da foto (A4).

**Mutação:** desfiz cada correção, uma por vez: são 26 mutantes, e os 26 deixaram os testes vermelhos.
- Na primeira rodada, um sobreviveu: o filtro "para mim" na citação pelo app.
- Ganhou um teste: o técnico não cita a mensagem do escritório "para outro técnico".

## Prints

Em `docs/prints/chat-varredura/`, com dados fictícios (Gelo Norte):
- o escritório em 1366 e 1200 px;
- o modal de transferir;
- "Outra OS" sem resultado;
- o app em 390 px, no iPhone e no Android.
