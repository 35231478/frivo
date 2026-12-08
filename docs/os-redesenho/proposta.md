# Tela da OS (escritório): proposta de redesenho

Fase 1: só proposta e rascunhos. Nenhum código de produto muda até o Edione escolher uma direção.

- Diagnóstico com o inventário completo da tela de hoje: `diagnostico.md`
- Rascunhos navegáveis: `rascunhos/index.html` (abra no navegador; a barra escura no topo troca de direção e de momento)
- Prints de cada rascunho: `prints/` (`-1366.png` é o que se vê sem rolar num notebook de 1366 × 768; `-1366-inteira.png` é a página toda; `-390.png` é o celular)

## 1. Em uma frase

Hoje a tela mostra **tudo ao mesmo tempo**. A proposta é mostrar **o que importa agora**: em que pé está a OS (uma frase), o que foi feito (o atendimento, com fotos e o relato do técnico, sem clique) e o que fazer agora (um botão). O resto continua lá, a um clique.

## 2. As três perguntas

Quem abre uma OS no escritório quer saber, em 3 segundos:

| Pergunta | Hoje | Na proposta |
|---|---|---|
| Em que pé está? | O status aparece até 8 vezes, em selos, trilha, cartões, faixas e no "O que falta" | Uma frase só, no topo: "Concluída em qua, 09/12 · cliente confirmou · falta faturar" |
| O que foi feito? | Escondido: abrir a atividade, ir para "Executar" (outra página), abrir o equipamento | Na frente: cada equipamento com o relato do técnico, o checklist, o material e as fotos |
| O que eu faço agora? | Até 4 botões no cabeçalho, mais 3 na faixa do aceite, mais a lista "O que falta" | Um botão em destaque ("Faturar R$ 1.180,00"); o resto no menu "Mais" e em "Também falta" |

## 3. Regras que valem para as três direções

As três direções abaixo são **formas diferentes de arrumar a tela**. As regras desta seção valem para qualquer uma delas.

### 3.1 A situação, dita uma vez

Uma frase no topo junta status, prazo, aceite e o que está acontecendo. Ao lado, uma trilha mínima de 5 traços (Aberta, Agendada, Em execução, Concluída, Faturada) sem texto repetido.

| Situação da OS | Frase |
|---|---|
| Aberta, sem visita | "Aberta há 2 h, sem visita marcada · prazo sex, 11/12" |
| Agendada | "Agendada para qua, 09/12 às 08:30 · Rafael Souza" |
| A caminho | "Rafael Souza a caminho · saiu às 08:05" |
| Em execução | "Em execução há 1h12 · Rafael Souza no Consultório 2" (o ponto pulsante de hoje continua) |
| Pausada | "Pausada há 40 min · aguardando peça" |
| Concluída | "Concluída em qua, 09/12 · aguardando o cliente confirmar" ou "· cliente confirmou · falta faturar" |
| Faturada | "Faturada em 10/12 · vence em 09/01" ou "· pago em 05/01" |
| Atrasada | a frase da situação e, no fim, "· atrasada 2 dias" em vermelho |
| Cancelada | "Cancelada em 10/12 por Juliana Rocha · cliente desistiu" |
| Ajustada à mão | a frase do status escolhido e "· ajustado à mão por Juliana" (o aviso de diferença aparece só quando os fatos discordam) |

A prioridade só aparece quando é Alta, Urgente ou Crítico. "Normal" não informa nada.

### 3.2 Uma próxima ação

Um botão só, à direita da frase. Ele vem da mesma lista que hoje alimenta o "O que falta" (`lib/os/central.ts`), na ordem de prioridade abaixo. As demais pendências ficam em "Também falta (n)", logo embaixo do botão.

| Quando | Botão |
|---|---|
| Sem visita, ou visita sem data | Agendar visita |
| Visita sem quem execute | Definir quem executa |
| Adicional pedido pelo técnico, a decidir | Decidir n adicionais |
| Material separado sem consumo, e a empresa trava a conclusão | Informar o consumo |
| Concluída, sem o cliente ter recebido o pedido de confirmação | Pedir a confirmação do cliente |
| Concluída, nada pendente, OS avulsa | Faturar R$ … (com à vista ou parcelado no próprio botão) |
| Concluída, nada pendente, OS de contrato | Gerar medição |
| Faturada, cobrança vencida | Cobrar o cliente |
| Cancelada | Reabrir |
| Nada para o escritório fazer (agendada, em execução sem pedido) | Nenhum botão em destaque. A frase diz o que está acontecendo |

Quem não tem a permissão de uma ação não vê aquele botão: a tela pula para a próxima ação que a pessoa pode fazer, ou não mostra nenhuma.

### 3.3 O atendimento na frente

Cada visita é um cartão com quem foi, quando chegou e saiu, e o veículo. Dentro, cada equipamento mostra:

- a sala e a linha curta do equipamento (o mesmo desenho do app do técnico, item 17: "Split hi-wall 12.000 BTU · Midea · QR-0231");
- o selo da situação (A fazer, Em andamento, Feito, Atenção, Parado), com as mesmas cores do app;
- **o relato do técnico, entre aspas, com o nome e a hora** (hoje o texto aparece sem dizer de quem é);
- o checklist resumido ("10 de 10", ou "1 em atenção: dreno obstruído"), que abre as respostas num clique;
- o material usado e o adicional pedido ali, com "Cobrar" e "Não cobrar" no próprio equipamento;
- as fotos em miniatura, com Antes e Depois; um clique amplia.

No rodapé da visita ficam a confirmação do cliente (nome, hora, assinatura, avaliação) e o relatório (enviado, aberto, "Ver relatório", "Reenviar", "Conferir e enviar").

### 3.4 Bloco vazio não aparece

"Nenhum orçamento vinculado", "Esta OS ainda não foi faturada", "Nenhuma etapa com prazo", "Nenhum pedido de compra" e os outros vazios somem. No lugar, quando faz sentido, fica uma ação discreta ("Adicionar item", "Vincular orçamento") ou a opção no menu "Mais".

### 3.5 Dinheiro num lugar só

Um cartão "Valores" (orçado, executado, faturado, recebido). É o único lugar com R$ fora da seção de cobrança e do botão de faturar. **Quem não tem a permissão de ver o financeiro não vê o cartão, nem o valor no botão, nem o valor do adicional** (rascunho `a-3-sem-financeiro.html`).

### 3.6 Conversa e histórico fora do caminho

Um botão no cabeçalho, "Conversa e histórico", com o número de mensagens não lidas. Abre uma gaveta à direita com três abas: com o técnico, entre as equipes e o histórico (o resumo e o registro completo de hoje). A tela continua visível atrás (rascunho `a-3-conversa.html`).

### 3.7 Caminho curto por padrão, o avançado no menu

O menu "Mais" junta o que é exceção ou pouco usado (rascunho `a-2-mais-acoes.html`): editar a OS, nova visita, adicionar item, vincular ou criar orçamento, solicitar compra, etapas com prazo, foto ou anexo, ver relatório, copiar o link do cliente, imprimir, ajustar o status à mão, justificar atraso, planejar visitas e cancelar a OS (em vermelho, por último). Nada sai do sistema: o `diagnostico.md` diz para onde vai cada botão de hoje.

### 3.8 No celular

A mesma ordem, numa coluna: a frase, o botão da próxima ação logo abaixo (largura toda), o atendimento, depois a ficha e os valores. A conversa vira um botão pequeno no topo.

## 4. As três direções

### Direção A: Ficha do atendimento (recomendada)

**A ideia:** a OS como uma ficha. À esquerda, grande, o atendimento (as visitas e os equipamentos). À direita, estreita e fixa, a ficha (local, contato, prazo, origem, contrato) e os valores. Embaixo, seções recolhidas para o que é de escritório: "Itens e valores", "Materiais e compras", "Cobrança", "Relatório, fotos e anexos". **Sem abas.**

| Momento | Rascunho | O que se vê sem rolar (1366 × 768) |
|---|---|---|
| Recém-aberta, sem agendar | `a-1.html` | O que foi pedido, o agendamento ali mesmo (dia, hora, quem executa, sugestões de quem já atendeu o cliente e de horário livre), os 2 equipamentos previstos |
| Em execução | `a-2.html` | A visita ao vivo, o equipamento em andamento com as fotos de antes, o checklist em 6 de 10 e o adicional pedido pelo técnico com "Cobrar R$ 180,00" |
| Concluída, falta faturar | `a-3.html` | Os 2 equipamentos com relato, checklist, material e fotos; a assinatura; "Faturar R$ 1.180,00" |
| OS grande de contrato (42 equipamentos, 3 visitas) | `a-4.html` | "Precisa de você": os 3 equipamentos com problema e os 2 adicionais; depois a régua das visitas e a lista por bloco com filtro |

Extras: `a-2-mais-acoes.html` (menu aberto), `a-3-conversa.html` (gaveta), `a-3-itens-abertos.html` (a seção de itens aberta), `a-3-sem-financeiro.html` (sem permissão de ver valores).

- **A favor:** cada coisa fica sempre no mesmo lugar, em qualquer situação da OS. Quem usa todo dia aprende uma vez. Funciona da OS de 1 equipamento à de 60. É a que mais reaproveita o que já existe (o cartão de equipamento do app, o selo ao vivo, os adicionais, as gavetas de hoje).
- **Contra:** a OS grande pede uma lista longa. Por isso ela abre com "Precisa de você" e um filtro, e os blocos já feitos vêm recolhidos.

### Direção B: Linha do tempo

**A ideia:** a OS como uma história, da mais nova para a mais antiga: pedido, agendamento, chegada do técnico, cada equipamento feito (com fotos), mensagens, adicional, confirmação do cliente, relatório aberto. No topo da linha, o "próximo passo". Conversa e histórico deixam de ser coisas separadas: entram na mesma linha, com filtros (Tudo, Atendimento, Conversa, Valores, Sistema). À direita, a mesma ficha e os mesmos valores.

Rascunhos: `b-1.html` a `b-4.html`.

- **A favor:** conta o que aconteceu, na ordem em que aconteceu. Responde bem a "por que essa OS atrasou?". Junta histórico e conversa, que hoje são três blocos.
- **Contra:** para achar "o equipamento da UTI 2" é preciso rolar ou filtrar. Na OS grande a linha fica longa (veja `b-4.html`). Mistura o que é importante com o que é registro do sistema. O escritório pensa por equipamento e por situação, não por hora.

### Direção C: Tela por momento

**A ideia:** a tela muda de forma conforme a fase. Um quadro grande no topo com os 5 passos (Aberta, Agendar, Executar, Conferir, Faturar) e, embaixo do passo atual, a mesa de trabalho daquele momento:

- **Agendar** (`c-1.html`): o formulário com a disponibilidade de cada técnico nos próximos dias.
- **Executar** (`c-2.html`): onde o técnico está, o que já fez hoje e a decisão pendente.
- **Conferir e faturar** (`c-3.html`): uma lista de conferência (equipamentos, relato, material, adicional, cliente, relatório), cada linha com um visto, e o botão de faturar no fim.
- **OS grande** (`c-4.html`): um quadro com uma coluna por visita.

O resto fica em abas embaixo (Atendimento, Itens e valores, Materiais, Documentos, Conversa e histórico).

- **A favor:** guia muito bem quem está começando. A conferência antes de faturar é clara e evita faturar errado.
- **Contra:** a tela muda de cara a cada fase. Quem abre 50 OS por dia procura as coisas em lugares diferentes. É a mais cara de construir (uma mesa para cada fase, mais a agenda dos técnicos dentro da OS) e volta a ter abas.

### Comparação

| | A · Ficha | B · Linha do tempo | C · Por momento |
|---|---|---|---|
| Responde às 3 perguntas sem rolar | Sim | Sim, menos o "o que foi feito" na OS grande | Sim |
| Mostra o atendimento sem clique | Sim | Sim, no meio dos eventos | Só no passo "Executar" e na aba Atendimento |
| OS grande de contrato | Boa (filtro e "Precisa de você") | Fraca (linha longa) | Boa (quadro por visita) |
| Fácil de aprender para quem usa todo dia | Muito (tudo no mesmo lugar) | Média | Média (a tela muda) |
| Fácil para quem está começando | Boa | Boa | Muito boa |
| Esforço para construir | Médio | Médio | Alto |
| Reaproveita o que já existe | Muito | Médio (a linha do tempo é nova) | Pouco |

## 5. Recomendação

**Direção A, a Ficha do atendimento**, com duas ideias das outras:

1. **Da direção C, a conferência antes de faturar.** Quando ainda falta algo para faturar (material a conferir, adicional sem decisão, cliente sem confirmar), o botão "Faturar" abre a lista de conferência de `c-3.html` em vez de faturar direto. Com tudo certo, fatura em um clique.
2. **Da direção B, os filtros no histórico.** A aba Histórico da gaveta ganha os filtros Atendimento, Valores e Sistema.

Por quê: a OS é aberta dezenas de vezes por dia pelas mesmas pessoas. O que mais ajuda quem repete uma tarefa é **cada coisa ficar sempre no mesmo lugar**. A direção A é a única em que a frase, o botão, o atendimento, a ficha e os valores não mudam de lugar em nenhum momento da OS. Também é a que mais reaproveita o que o Frivo já tem, então chega mais rápido e com menos risco.

### Antes e depois (mesma OS concluída, aguardando faturar, 1366 × 768)

Hoje (print de 1440 × 900 de `docs/prints/os-aceite-cliente`) e a direção A:

![Hoje](../prints/os-aceite-cliente/11-desktop-os-aguardando-confirmacao.png)

![Direção A](prints/a-3-1366.png)

| | Hoje | Direção A |
|---|---|---|
| Onde começa o primeiro conteúdo útil, medido do topo da tela | cerca de 520 px de 768 (cabeçalho, trilha, cartões, ajuste, faixa do aceite, abas) | cerca de 240 px (cabeçalho com a frase e o botão) |
| Vezes que o status aparece | 8 | 1 frase e a trilha mínima |
| Cliques para ver as fotos e o relato do técnico | 3 e uma troca de página | 0 |
| Botões de ação à vista | até 7 | 1 em destaque, mais "Conversa e histórico" e "Mais" |
| Abas | 5, mais a coluna de Atividades | nenhuma |
| Lugares com R$ | cerca de 10 | 1 cartão (mais a seção Cobrança, recolhida) |

## 6. Cada empresa do seu jeito

O Frivo atende empresas diferentes. O que varia fica em configuração, com um padrão de fábrica que serve para a maioria:

| O que | Padrão de fábrica | Quem muda | Onde |
|---|---|---|---|
| Seções que aparecem | Todas as que têm conteúdo | Automático pelos módulos (sem Estoque, "Materiais e compras" mostra só o usado em campo; sem Financeiro, somem "Valores" e "Cobrança") | Loja de módulos, como hoje |
| Passos da trilha | Aberta, Agendada, Em execução, Concluída, Faturada | Empresa que não fatura pelo Frivo esconde "Faturada" | Configurações › Ordens de serviço |
| Ordem da próxima ação | A da tabela 3.2 | Empresa que exige a confirmação do cliente antes de faturar põe o aceite antes do "Faturar" | Configurações › Ordens de serviço |
| Conferência antes de faturar | Ligada só quando falta algo | Empresa pode exigir sempre | Configurações › Ordens de serviço |
| Conversa entre as equipes | Ligada | Como hoje | Equipes › App do colaborador |

A permissão vale como hoje e o servidor continua recusando o que a pessoa não pode fazer:

- quem só visualiza a OS vê a tela sem o botão de ação e sem "Mais" (só "Ver relatório" e "Imprimir");
- quem não vê o financeiro não vê nenhum valor, em nenhum lugar da tela;
- quem não vê o custo de compra continua sem receber o custo dos materiais;
- quem não edita vê "Cobrar" e "Não cobrar" como o selo da decisão, sem botão.

## 7. O que se reaproveita

Nada de componente novo onde já existe um. Ficam como estão, só mudam de lugar: `StatusPill`, `Card`, `Button`, `Dica`, a gaveta (`Drawer`), `AndamentoAoVivo`, o cartão e o selo do equipamento do app (`components/tecnico/cartao-equipamento.tsx`, item 17), os adicionais (`OsAdicionais`), o aceite e a assinatura (`OsAceite`), `BotaoFaturar`, a conversa (`ConversaEscritorio`), o histórico (`HistoricoOs`), a gaveta "Editar a OS", o cancelar e reabrir (`OsInativarBotao`), a separação e o material de campo, o envio do relatório (`ConferirEnviarRelatorio`), as fotos e anexos e a lista de pendências (`lib/os/central.ts`).

O que é novo: a frase da situação e a escolha da próxima ação (regras puras, testáveis, a partir de `lib/os/central.ts` e `lib/os/status.ts`), o cartão da visita com os equipamentos abertos e a seção recolhida. Não muda nenhum dado e não há SQL.

## 8. Como construir, se a direção A for aprovada

Em partes pequenas, cada uma em produção sem quebrar a anterior:

1. **Cabeçalho novo**: a frase, a trilha mínima, o botão da próxima ação, "Também falta", "Conversa e histórico" e "Mais". Saem os 4 cartões, a linha de ajuste e as faixas que repetem o status.
2. **Atendimento na frente**: o cartão da visita com os equipamentos, relato, checklist, material, adicionais e fotos. Sai a coluna lateral de Atividades.
3. **Ficha, valores e seções recolhidas**: no lugar das 5 abas. Os links antigos (`?aba=financeiro`, `?aba=comercial`…) abrem a seção certa.
4. **Gaveta de conversa e histórico** e a conferência antes de faturar.
5. **Celular** e a OS grande (filtro, "Precisa de você", blocos recolhidos).

Os achados do diagnóstico (seção 5: "Gerar medição" em três lugares com regras diferentes, "Executar" sem conferir permissão, a assinatura no formulário) entram na parte 1 ou vão para a sessão que cuida da OS agora.

## 9. Para o Edione decidir

1. Qual direção: A (recomendada), B ou C.
2. Faturar sempre passa pela lista de conferência, ou só quando falta algo?
3. A confirmação do cliente vem antes de faturar (o padrão hoje é poder faturar sem ela)?
4. No celular do escritório, o atendimento vem antes da ficha (como nos rascunhos) ou a ficha primeiro?

## 10. O que vale aproveitar do Field Control

Com base no que o Field Control mostra no material público e em demonstrações do produto (sem acesso a uma conta deles):

1. **Chegada e saída com o local no mapa.** O escritório vê, na própria visita, que o técnico marcou a chegada a 30 m do endereço. O Frivo já guarda a chegada por GPS (`docs/prints/app-chegada-gps`); falta mostrar no cartão da visita: "chegou às 08:42, a 30 m do local".
2. **O questionário respondido legível como documento.** As respostas aparecem como pergunta e resposta, fáceis de ler e de mandar ao cliente. Na direção A, o "Checklist 10 de 10" abre assim.
3. **O relatório como entrega ao cliente.** O envio automático ao concluir, com a informação de que o cliente abriu. O Frivo já faz; a direção A traz isso para o rodapé da visita, à vista.
4. **A pesquisa de satisfação junto da confirmação.** O Frivo já tem a avaliação no aceite; a direção A mostra a nota junto da assinatura.

O que **não** vale copiar: a tela dividida em muitas abas e listas de campos, que é justamente o problema que esta proposta resolve.
