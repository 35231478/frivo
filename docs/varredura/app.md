# Varredura de profissionalização: app do técnico (07/12)

O objetivo é um app vendável, que um técnico de outra empresa usa sozinho, sem cara de IA. A varredura cobre o app
inteiro: `components/tecnico/*`, as rotas do app, o chat, o modo offline e o que o app gera para o cliente.

## Como foi feito

- **Código:** a master `213f472`, num build de produção (`next build` + `next start`). A velocidade foi medida no
  build de produção, não no modo de desenvolvimento.
- **Demo:** banco descartável, só com dados fictícios. O cenário tem um dia do técnico com:
  - uma OS em andamento, com equipamento feito, em Atenção e por fazer;
  - uma OS agendada;
  - um atendimento anterior;
  - mensagens no chat.
- **Prints:** iPhone de 390x844 com a área segura do iOS simulada (47 em cima, 34 embaixo). O navegador é o Chromium
  com a identificação do Safari do iPhone, porque o WebKit do Playwright não está instalado neste ambiente.
- **Estados sem print:** os que só aparecem depois de gravar foram montados em cenários próprios e apagados no fim. Os
  que nem assim foram possíveis ficaram marcados como "só no código".
- **Os 10 critérios:**
  1. configuração que ninguém muda ou duplicada;
  2. linguagem;
  3. texto explicativo no meio da tela;
  4. tela poluída;
  5. rótulo ou aviso prolixo;
  6. velocidade;
  7. toque que o app poderia fazer sozinho;
  8. ponta solta;
  9. regra ou texto de uma empresa só;
  10. consistência visual.
- **Gravidade:**
  - ALTA: confunde, bloqueia, erro sem saída, regra de uma empresa no código ou perda de dado;
  - MÉDIA: atrapalha ou polui;
  - BAIXA: acabamento.
- **Classe:**
  - CORRIGE: corrige sem mudar o jeito de trabalhar, nos PRs da varredura;
  - PROPOSTA: muda configuração ou fluxo e espera a aprovação do Edione (seção "Propostas", sem código).

## Onde está cada coisa

Cada arquivo traz o inventário de todas as telas e estados do grupo e os achados, com o texto atual e o novo, o
arquivo e a linha.

| Grupo | Telas | Arquivo | Prints |
|---|---|---|---|
| g1 | Entrada, casca e o dia: primeiro acesso, porteiro, localização, topo e barra, Meu dia, Agenda, O que levar, próxima parada, chegada, saiu do dia, comissões, desempenho | [app-g1.md](app-g1.md) | `docs/prints/varredura-app/g1/` |
| g2 | A tela da OS e o Concluir: topo, abas, lista, andamento, pausa, aviso ao cliente, continuidade, fotos da OS, comentários, faltam, fotos mínimas, materiais, acompanhante, orçamento, aceite, relatório ao cliente | [app-g2.md](app-g2.md) | `docs/prints/varredura-app/g2/` |
| g3 | O equipamento: execução, checklist, situação, fotos e câmeras, ficha, Corrigir, unidade externa, cadastro em campo, etiqueta, QR, desvincular, garantia | [app-g3.md](app-g3.md) | `docs/prints/varredura-app/g3/` |
| g4 | Chat, despesas, perfil, fila e sincronização, configurações do app, relatório ao cliente (lado do app) | [app-g4.md](app-g4.md) | `docs/prints/varredura-app/g4/` |

## Números

| Grupo | CORRIGE ALTA | CORRIGE MÉDIA | CORRIGE BAIXA | PROPOSTA | Total |
|---|---|---|---|---|---|
| g1 | 3 | 18 | 31 | 6 | 58 |
| g2 | 3 | 34 | 33 | 7 | 77 |
| g3 | 3 | 19 | 28 | 5 | 55 |
| g4 | 6 | 21 | 14 | 7 | 48 |
| **Total** | **15** | **92** | **106** | **25** | **238** |

**Reclassificados:** g4-03 e g4-04 saíram de CORRIGE e foram para PROPOSTA (P-05). Eles mudam quem pode cadastrar e
corrigir equipamento em campo hoje. O arquivo do g4 ainda os mostra como CORRIGE; vale esta tabela.

## O mais grave (CORRIGE, ALTA)

**Perda de dado e ação sem volta**

- **g3-01:** a seta voltar do Novo equipamento sai sem perguntar e perde o que foi digitado e as fotos.
- **g3-02:** o X do "Corrigir o cadastro" fecha sem perguntar e a edição some.
- **g3-03:** o "Outro dado: escrever ao escritório" troca a folha pela conversa e descarta o que foi editado.
- **g4-09:** "Descartar" apaga, sem confirmar, uma mensagem do chat que nunca chegou ao servidor.
- **g4-35:** "Minha assinatura" diz que sem sinal "fica para quando o sinal voltar", mas nada vai para a fila e o
  desenho se perde.

**Erro sem saída**

- **g1-25:** depois de negar a localização, "Permitir localização" não faz nada e o texto não diz como liberar.
- **g4-16:** com "exige OS" ligado, "Lançar despesa" abre uma folha que só tem "Entendi".
- **g4-01:** permissão nova só vale depois de sair e entrar. A permissão fica no cookie do login, nas propriedades da
  página e no retrato do aparelho. A correção é renovar a sessão e a página na sincronização.

**O técnico não entende o estado**

- **g2-01, g2-02 e g2-03:** a Sala feita e marcada Normal, mas sem a foto mínima:
  - aparece "Em andamento";
  - o contador diz "0 de 5";
  - o "Próximo equipamento" aponta para ela.

  O que falta já é calculado e não aparece.
- **g1-01:** um cartão âmbar por OS "Começou em outro dia e continua em andamento", que repete o grupo "Começadas
  antes".

**Vocabulário e empresa no código**

- **g4-30:** a fila mostra o nome técnico cru de três gravações e usa "Serviço", "Visita" e "Equipamento atendido" fora
  do vocabulário.
- **g4-44:** a mensagem do WhatsApp do relatório supõe "da <empresa>" e "visita técnica".
- **g1-42:** "© Frivo · by Termofrio" fixo no login de todas as empresas. Fica como pedido, porque o login é comum ao
  escritório.

## Velocidade (medida no build de produção)

| Medida | Hoje |
|---|---|
| Primeira carga de JS da rota `/tecnico` | 514 kB (gzip), dos quais 169 kB são do próprio app num pedaço só (606 kB sem gzip) |
| O que entra sempre, mesmo sem usar | todas as vistas (Chat, Despesas, Perfil, Desempenho, O que levar, ficha), câmera rápida, conferência, leitor de etiqueta, cadastro em campo, primeiro acesso e o leitor de QR (jsQR, cerca de 45 kB) |
| JS baixado por tela (medido na demo) | Meu dia de 620 a 660 kB; OS de 607 a 782 kB; equipamento de 610 a 800 kB |
| Pedidos repetidos na abertura | `/api/push/chave` 2x (5x em Avisos); `/api/tecnico/meu-dia` 2x (3x com o porteiro); `/api/tecnico/conversas/novidades` de 2 a 4x por tela (três escutas separadas); `/api/tecnico/despesas` 2x |
| Volta ao app | baixa de novo o retrato de todas as OS e o catálogo, sem olhar se o aparelho já tem o recente |
| Imagens | miniaturas de 80 px baixam a foto inteira (a rota já tem a versão mini); `<img>` sem `loading="lazy"` |

Carregar uma vista só quando ela abre não quebra o uso sem sinal. O app instalado já guarda todos os pedaços do build
(o service worker pré-carrega 139 dos 150 arquivos de `_next/static/chunks`), então uma vista aberta pela primeira vez
sem sinal também abre.

## Pedidos para as outras sessões

Os componentes compartilhados com o escritório (`components/ui`, `layout`, navegação e `lib` comum) só a sessão
Configurações+Velocidade altera.

| # | Para | O quê | Achado |
|---|---|---|---|
| R1 | Configurações+Velocidade | `lib/qr/leitor.ts` importa o jsQR no topo, e isso põe cerca de 45 kB em toda tela que usa a câmera. Pedido: carregar o jsQR só na primeira leitura (`await import("jsqr")`) | g2-71, g3-46 |
| R2 | Configurações+Velocidade | `lib/push`: `chaveDoServidor()` guarda a chave na memória e junta pedidos iguais em curso | g1-05, g4-41 |
| R3 | Configurações+Velocidade | Login (`/login`): tirar o "by Termofrio" fixo e usar o nome da empresa ou só "Frivo" | g1-42 |
| R4 | Configurações+Velocidade | `components/ui/button` usado no porteiro do app foge do botão do app. Pedido: confirmar se o app deve ter o seu ou se o `ui` ganha a variante do app | g1-41 |
| R5 | Configurações (tela do App do colaborador) | Juntar na tela as decisões das propostas P-01 a P-06, se aprovadas | P-01 a P-06 |
| R6 | Escritório (Tipos de OS) | A cor livre do tipo de OS deixa usar verde, vermelho e âmbar, que no app querem dizer Normal, Parado e Atenção | g1-16, g2-11 |
| R7 | Escritório e Relatórios | "Girar foto" no visualizador de fotos da OS e no relatório (P-12) | foto de lado |
| R8 | Relatórios/PDFs | O relatório PDF usa "Precisa:" onde o app diz "O que está acontecendo" | g2-46 |

## Propostas (mudam configuração ou fluxo: só com a aprovação do Edione)

Cada proposta traz o que muda, o padrão de fábrica sugerido e como fica a Termofrio. Nenhuma tem código.

### Configurações do app

**P-01. Localização: quatro chaves para uma decisão** (g1-28, g1-29, g4-46)

- **Hoje:**
  - há quatro chaves: `exigirLocalizacao`, `rastrearLocalizacao`, `raioChegadaM` (0 = desligado) e o módulo Mapa;
  - o primeiro acesso pede a localização como OBRIGATÓRIA mesmo com tudo desligado e prende quem negou;
  - sem o módulo Mapa, o rastreamento desliga e o "exigir" continua: o técnico fica travado por uma localização que
    ninguém usa.
- **Proposta:** uma escolha só, "Localização do técnico": Não usar / Só na chegada (pergunta "Chegou?") / Acompanhar
  no mapa. O primeiro acesso só pede a localização quando ela é usada. "Exigir" deixa de existir sozinho: vale quando a
  escolha é "Acompanhar".
- **Padrão de fábrica:** "Só na chegada". O raio continua configurável, 150 m.
- **Termofrio:** a escolha é montada pelo que está ligado hoje, sem mudar o comportamento.

**P-02. Instalar e notificações em dois lugares** (g1-30)

- **Hoje:** os passos aparecem no primeiro acesso e no cartão Primeiros dias do Meu dia.
- **Proposta:** ficam só no primeiro acesso; o cartão some.
- **Padrão de fábrica:** igual ao de hoje no primeiro acesso.

**P-03. Chaves que ninguém muda**

- **Hoje:**
  - `alertaAndamentoHoras`, com duas fontes de limite: g1-31 e g2-75;
  - `fotosGeraisLimite`: g2-76;
  - `conclusaoObrigatoria`: o resumo já vem preenchido pelo app, então a chave quase não muda nada (g2-74);
  - as três subchaves da marca d'água: OS, endereço e coordenadas (g4-48);
  - `esconderValores`, que só esconde preço de peça na ficha (g4-48);
  - `medirUso`, uma métrica interna (g4-48).
- **Proposta:**
  - tirar da tela do App do colaborador e deixar fixas com o padrão de fábrica: `alertaAndamentoHoras` em 12 h,
    `fotosGeraisLimite` no padrão e `medirUso` ligado;
  - juntar a marca d'água numa escolha: Sem marca / Data e OS / Data, OS e local;
  - a decisão de `conclusaoObrigatoria` fica com o Edione: tirar, ou mudar para "exigir que o técnico revise o resumo".
- **Termofrio:** mantém os valores de hoje. O SQL de preenchimento, se houver, só em linhas vazias e num arquivo
  separado.

**P-04. Aviso ao cliente escondido atrás de outra chave** (g4-47)

- **Hoje:** "A caminho" e "Cheguei" só aparecem se "Mostrar contatos do cliente" também estiver ligado.
- **Proposta:** as duas chaves passam a ser independentes. Com os contatos escondidos, o aviso vai pelo Frivo sem
  mostrar o número ao técnico.
- **Termofrio:** sem mudança se as duas estiverem ligadas.

**P-05. Configuração por cima da permissão** (g4-03, g4-04, g4-05)

- **Hoje:**
  - `cadastrarEquipamento` libera o cadastro em campo sem checar `equipamentos.criar`;
  - `corrigirEquipamento` grava sem checar `equipamentos.editar`;
  - ligar e fotografar a unidade externa exigem as duas coisas;
  - são duas regras para a mesma decisão, e um perfil sem "criar equipamento" cadastra pelo app.
- **Proposta:** a permissão do perfil decide QUEM pode. A configuração da empresa decide SE o app oferece e, na
  correção, o modo (com conferência ou só sugere). Sem a permissão, o cadastro em campo some, e a correção vira "só
  sugere".
- **Termofrio:** é preciso conferir antes se os perfis dos técnicos têm "criar" e "editar" equipamento. Se não tiverem,
  ligar nos perfis antes de publicar, senão eles perdem o cadastro em campo.

**P-06. "Foto somente pela câmera" vale pela metade** (g3-44)

- **Hoje:** as fotos do equipamento e da ficha já forçam a câmera sempre. Só o Novo equipamento e a etiqueta da
  condensadora obedecem à chave.
- **Proposta:** a chave vale para todas as fotos que provam serviço (equipamento, ficha e etiqueta). A galeria fica só
  onde a foto é documento: cupom de despesa e anexo do chat.
- **Padrão de fábrica:** desligado. Com ela desligada, a galeria fica liberada também nas fotos do equipamento.

### Fluxo do técnico

**P-07. Concluir com fotos faltando** (g2-37)

- **Hoje:** três folhas em sequência ("Falta 1", "Seguir para concluir", "Faltam fotos") e o bloqueio só aparece no
  fim, em "Sem permissão para concluir sem as fotos".
- **Proposta:**
  - uma folha só, "Antes de concluir", que lista o que falta (equipamentos, fotos e materiais), com atalho para cada um;
  - "Concluir mesmo assim" aparece só para quem tem a permissão;
  - a lista da OS mostra o que falta em cada equipamento (CORRIGE em g2-01).

**P-08. Atendimento anterior de outra OS** (g2-60)

- **Hoje:** o bloco só procura na mesma OS.
- **Proposta:** procurar o último atendimento concluído na mesma unidade com algum dos mesmos equipamentos, em qualquer
  OS dos últimos 90 dias. O recado para a próxima equipe vale da mesma forma.
- **Padrão de fábrica:** ligado.

**P-09. Duas telas para as mesmas mensagens** (g4-15)

- **Hoje:** a folha "Comentários" da OS e o Chat da OS mostram as mesmas mensagens com balões, ícones e datas
  diferentes.
- **Proposta:** a folha some, e o "Comentários" da OS abre o Chat já na conversa da OS.

**P-10. Duas caixas de texto no equipamento em Atenção** (g3-11)

- **Hoje:** "Observação do equipamento" e "O que está acontecendo" aparecem lado a lado, e o técnico escreve o mesmo
  duas vezes.
- **Proposta:** em Atenção ou Parado fica só "O que está acontecendo". Em Normal fica só a observação.
- **Nada se perde:** quem já escreveu nas duas vê as duas, até a próxima visita.

**P-11. Pôr QR num equipamento já cadastrado** (g3-35)

- **Hoje:** o QR só entra no Novo equipamento, e nada diz que o equipamento não tem QR.
- **Proposta:** a ficha mostra "Sem QR" e "Colar etiqueta QR", que lê a etiqueta e liga o QR ao equipamento.
- **Permissão:** a mesma de vincular QR no escritório.

**P-12. Fotos que já foram de lado: "Girar foto"**

- **Hoje:** as fotos da câmera do app tiradas com o celular deitado foram gravadas de lado, sem a marca de orientação.
  Não dá para descobrir sozinho como o celular estava. A causa foi corrigida na origem no PR da foto em pé.
- **Proposta:**
  - **onde:** "Girar" (90° por toque) no visualizador de fotos da OS no escritório e no do app;
  - **o que grava:** a imagem já girada, com o histórico de quem girou e quando, e o relatório usa a foto girada;
  - **quem pode:** quem pode editar a OS;
  - **alcance:** altera só a foto em que a pessoa tocou, nunca em lote.
- **Áreas:** pede a sessão Escritório e a de Relatórios (R7).

**P-13. Agenda só para a frente, 14 dias** (g1-15)

- **Proposta:** "Dias anteriores" no fim da lista (os 7 dias de antes) e "Ver mais 14 dias".

**P-14. Cor do tipo de OS** (g1-16, g2-11)

- **Hoje:** a barra do tipo usa a cor livre do cadastro. Na demo, Preventiva sai verde, a cor de Em andamento, e
  Corretiva sai vermelha, a cor de Parado e erro.
- **Proposta:** a paleta do tipo de OS fica sem verde, vermelho e âmbar. Os tipos que já usam essas cores mudam para a
  cor neutra mais próxima.
- **Dado existente:** mudar a cor de tipos já cadastrados é UPDATE e pede aprovação: só com R6 e num SQL separado.

**P-15. "OK" verde chapado no checklist** (g3-08)

- **Hoje:** o padrão visual de 05/12 diz "sem o verde chapado", e o hotfix de 06/12 voltou com a cor sólida. O
  documento e o código se contradizem.
- **Decisão do Edione:**
  - (a) escolhido em cinza escuro e só Atenção e Parado com cor;
  - (b) manter o verde e corrigir o documento.

### Tipos de equipamento de fábrica: "Split" e "Split Hi-Wall (parede)" juntos (g3-05, seção 2.1 do app-g3)

- **De onde vem cada um:** "Split" vem da semente (`prisma/seed.ts`). "Split Hi-Wall (parede)" vem da migração dos
  tipos de fábrica, que só junta os nomes "Split Hi-Wall (parede)" e "Ar-cond. Split".
- **Na demo:** "Split" tem 14 equipamentos e checklist de 4 itens; o Hi-Wall tem 0 equipamentos e 17 itens.
- **Efeito no app:**
  - os dois aparecem no seletor;
  - nas listas, os dois viram "Split";
  - a leitura de etiqueta e a importação ("split") mandam o novo para o Hi-Wall, com outro checklist.
- **Proposta (P-16):**
  - **o que fica:** um tipo só, "Split Hi-Wall (parede)", o de fábrica.
  - **na empresa que já tem "Split" com equipamentos:** um SQL SEPARADO, com UPDATE para aprovar e por empresa, move os
    equipamentos e junta os checklists. O "Split" fica inativo, e os itens do checklist de quem já usava ficam como
    "da empresa" no Hi-Wall.
  - **empresa nova:** a semente para de criar "Split".
- **Antes do SQL:** conferir na produção da Termofrio quantos equipamentos e checklists estão em cada um. O SQL sai
  num PR próprio.

## Plano dos PRs de correção (CORRIGE)

Um PR por grupo de telas, cada um com prints antes e depois, testes e a seção Multiempresa. Nenhum muda o jeito de
trabalhar. O que pede componente compartilhado vira pedido (R1 a R4).

| PR | O quê | Achados |
|---|---|---|
| Foto em pé | A câmera do app grava a foto na posição em que o celular estava (prioridade alta do Edione) | foto de lado |
| Fotos do veículo | "Pedir fotos ao responsável", pedido do Edione de 07/12 | |
| Entrada e dia | Linguagem, poluição e pontas soltas do g1 | g1 (CORRIGE) |
| OS e Concluir | O estado do equipamento à vista, contadores, textos, folhas | g2 (CORRIGE) |
| Equipamento | Folhas que perdem o digitado, textos, consistência | g3 (CORRIGE) |
| Chat, despesas, perfil e fila | Permissão sem sair e entrar, assinatura sem sinal, fila com nomes certos, despesa sem saída | g4 (CORRIGE) |
| Velocidade | Vistas carregadas só ao abrir, pedidos repetidos, miniaturas e lazy | g1-05 a g1-09, g2-67, g2-71 a g2-73, g3-27, g3-45, g3-46, g4-14, g4-26 |
