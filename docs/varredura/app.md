# Varredura de profissionalização: app do técnico (07/12)

O objetivo é um app vendável, que um técnico de outra empresa usa sozinho, sem cara de IA. A varredura cobre o app
inteiro: `components/tecnico/*`, as rotas do app, o chat, o modo offline e o que o app gera para o cliente.

## Situação em 08/12

- **Corrigido:** todos os achados CORRIGE que cabiam no app, nos PRs da tabela "O que foi feito" no fim.
- **Espera o Edione:** as 25 propostas da seção "Propostas", em uma linha cada.
- **Espera outra sessão:** os pedidos da seção "Pedidos para as outras sessões" (telas e bibliotecas comuns ao
  escritório).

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

Medido em 08/12 na demo, com o mesmo cenário antes (master `f56161da`) e depois (PR de velocidade). O JS por tela é a
soma, em gzip, de todo arquivo de script que a tela baixa ao abrir direto pelo endereço, com o service worker desligado
na medição, para nada vir do cache.

| Medida | Antes | Depois |
|---|---|---|
| Rota `/tecnico` no build (próprio da página / primeira carga) | 184 kB / 521 kB | 99,9 kB / 343 kB |
| JS do Meu dia | 517 kB | 342 kB (-34%) |
| JS da OS e do equipamento | 517 kB | 484 kB (-6%) |
| JS do Chat | 517 kB | 418 kB (-19%) |
| JS das Despesas | 517 kB | 342 kB (-34%) |
| Pedidos ao abrir o Meu dia | `meu-dia` 2x | `meu-dia` 1x |
| Pedidos ao abrir as Despesas | `despesas` 2x | `despesas` 1x |
| Pedidos ao voltar ao app | 7: o dia, o catálogo, as 4 OS do dia e a chave de push | 2: o dia e a chave de push |
| Pedidos na volta ao app, contando a abertura | 21 | 15 |
| Miniaturas de foto | a foto inteira, sem `lazy` | a versão pequena (`?tam=mini`), com tamanho e `lazy` |

**O que mudou:**

- **Só ao abrir:** a OS, o Chat, o Perfil e o Desempenho (g1-09); dentro da OS, a câmera rápida, a conferência e o
  leitor de etiqueta; a câmera das fotos do veículo, o leitor de QR do Meu dia e o teste de câmera do primeiro acesso
  (g2-71).
- **Pedidos iguais em curso viram um só** (g1-06): o guia, o Meu dia e o porteiro pediam o dia ao mesmo tempo.
- **Volta ao app** (g1-07): a OS guardada há menos de 10 minutos não é baixada de novo (abrir a OS continua buscando a
  cópia nova), e o catálogo de materiais é baixado uma vez por dia (a tela de materiais busca o atual quando abre).
- **Servidor** (g1-08, g2-73): a página do app e o retrato da OS fazem as leituras independentes ao mesmo tempo.
- **Despesas** (g4-26): a lista é buscada ao abrir e de novo só quando uma despesa sobe, não a cada mudança da fila.
- **"Ler etiqueta" da condensadora** (g3-27): a foto só é lida, sem a redução e a marca d'água que eram jogadas fora.

**O que ainda pesa e depende de pedido:** a biblioteca de QR (jsQR, 127 kB sem gzip) ainda entra na OS e no Chat,
porque a câmera importa `lib/qr/leitor.ts`, que a traz no topo (R1). A chave de push sai 2 a 3 vezes por abertura (R2).

Carregar uma parte só quando ela abre não quebra o uso sem sinal: o app instalado guarda todos os arquivos do build (o
service worker pré-carrega os pedaços de `_next/static/chunks`), então uma tela aberta pela primeira vez sem sinal
também abre.

## Pedidos para as outras sessões

Os componentes compartilhados com o escritório (`components/ui`, `layout`, navegação e `lib` comum) só a sessão
Configurações+Velocidade altera.

Todos continuam abertos em 08/12 (conferido na master `f56161da`).

| # | Para | O quê | Achado |
|---|---|---|---|
| R1 | Configurações+Velocidade | `lib/qr/leitor.ts` importa o jsQR no topo, e isso põe cerca de 45 kB em toda tela que usa a câmera. Pedido: carregar o jsQR só na primeira leitura (`await import("jsqr")`) | g2-71, g3-46 |
| R2 | Configurações+Velocidade | `lib/push`: `chaveDoServidor()` guarda a chave na memória e junta pedidos iguais em curso. Hoje `/api/push/chave` sai 2 a 3 vezes por abertura | g1-05, g4-41 |
| R3 | Configurações+Velocidade | Login: "© {ano} Frivo" sem o "by Termofrio", só o logo e "Entrar", a legenda do "Manter conectado" e o aviso de outro aparelho em neutro. `/offline`: "Sem sinal", sem o parágrafo | g1-42 a 46 |
| R4 | Configurações+Velocidade | Porteiro do app: `ui/Button`, `ui/Textarea` e `ItensChecklist` fogem do desenho do app. Decidir se o app tem os seus ou se o `ui` ganha a variante do app | g1-41 |
| R5 | Configurações (tela do App do colaborador) | Juntar na tela as decisões das propostas P-01 a P-06, se aprovadas | P-01 a P-06 |
| R6 | Escritório (Tipos de OS) | A cor livre do tipo de OS deixa usar verde, vermelho e âmbar, que no app querem dizer Normal, Parado e Atenção | g1-16, g2-11 |
| R7 | Escritório e Relatórios | "Girar foto" no visualizador de fotos da OS e no relatório (P-12) | foto de lado |
| R8 | Relatórios/PDFs | O relatório PDF e o resumo pré-preenchido usam "Precisa:" onde o app diz "O que está acontecendo" (`lib/relatorio-os`) | g2-46 |
| R9 | Configurações+Velocidade | `components/ui`: (i) no título da folha (`modal`) e aviso com "Desfazer" (`avisos`) | g2-27, g2-64 |
| R10 | Configurações+Velocidade | "Em andamento" na mesma cor no ponto do topo e no chip da lista (`PontoEstado`, usado também no escritório e no portal) | g2-10 |
| R11 | Configurações+Velocidade | `components/os/scanner-qr.tsx` (comum ao escritório): textos e botões do leitor | g3-37, g3-38 |
| R12 | Escritório | `lib/tecnico/ficha-equipamento` (a Visão geral do escritório também usa): linhas da ficha; a ficha pelo QR igual à completa, em leitura | g3-23, g3-36 |
| R13 | Configurações+Velocidade | Sessão: recarregar a sessão ao voltar ao app (`SessionProvider`), para permissão nova valer sem sair e entrar; e os itens comuns do g4 | g4-01 (resto), g4-06, 11, 13, 39 a 43 |
| R14 | Configurações+Velocidade | Notificação no celular quando o escritório pede fotos do veículo (tipo novo em `lib/push`) | fotos do veículo |
| R15 | Escritório (sino de alertas) | Mostrar como pendência da OS o aviso ao cliente que não saiu, com o motivo | QA-07 |

## Propostas que esperam o Edione

Nenhuma tem código. Cada uma muda configuração ou o jeito de trabalhar, por isso espera a aprovação. As que mexem em
dado existente (P-14 e P-16) saem com SQL separado, para aprovar à parte.

**Configurações do app**

| # | O que muda | Achado |
|---|---|---|
| P-01 | Localização: uma escolha só (Não usar / Só na chegada / Acompanhar no mapa) no lugar de quatro chaves. O app só pede a localização quando ela é usada | g1-28, g1-29, g4-46 |
| P-02 | "Instalar" e "Notificações" só no primeiro acesso; sai o cartão Primeiros dias do Meu dia | g1-30 |
| P-03 | Tirar da tela as chaves que ninguém muda; marca d'água numa escolha só; decidir se "Conclusão obrigatória" sai ou vira "revisar o resumo" | g1-31, g2-74 a 76, g4-48 |
| P-04 | "A caminho" e "Cheguei" sem depender de "Mostrar contatos do cliente" | g4-47 |
| P-05 | Cadastrar e corrigir equipamento pelo app seguem a permissão do perfil. Antes, conferir se os perfis dos técnicos da Termofrio têm "criar" e "editar" equipamento | g4-03 a 05 |
| P-06 | "Foto somente pela câmera" vale para todas as fotos de serviço; galeria só no cupom e no chat | g3-44 |

**Jeito de trabalhar no app**

| # | O que muda | Achado |
|---|---|---|
| P-07 | Concluir com coisa faltando: uma folha só, "Antes de concluir", com a lista e o atalho para cada item | g2-37 |
| P-08 | Atendimento anterior procurado também em outras OS da mesma unidade, nos últimos 90 dias | g2-60 |
| P-09 | "Comentários" da OS abre o Chat da OS; sai a folha repetida | g4-15 |
| P-10 | Equipamento em Atenção ou Parado: uma caixa de texto só | g3-11 |
| P-11 | Colar etiqueta QR num equipamento já cadastrado, pela ficha | g3-35 |
| P-12 | "Girar foto" no visualizador do escritório e do app, para as fotos antigas de lado | foto de lado |
| P-13 | Agenda com os dias anteriores e "Ver mais 14 dias" | g1-15 |
| P-14 | Cor do tipo de OS sem verde, vermelho e âmbar. Muda tipos já cadastrados: SQL separado | g1-16, g2-11 |
| P-15 | "OK" do checklist: cinza escuro (só Atenção e Parado com cor) ou continuar verde | g3-08 |
| P-16 | Um tipo só, "Split Hi-Wall (parede)", no lugar de "Split" e "Split Hi-Wall". Move equipamentos: SQL separado | g3-05 |
| P-17 | Com uma OS em andamento, a seguinte deixa de aparecer como "próxima" (e perde o "Cheguei" enquanto isso) | g1-04 |
| P-18 | O contador "N de M" conta o equipamento atendido mesmo com foto faltando; a pendência aparece embaixo | g2-02 |
| P-19 | O botão "Rota" continua no topo depois de iniciar a OS | g2-08 |
| P-20 | Aba Fotos com "Tirar foto" ao lado de "Da galeria" (hoje a câmera fica só no ícone do topo) | g2-21 |
| P-21 | No Concluir, um botão que marca os que faltam como "não atendidos" e já grava a observação | g2-39 |
| P-22 | Checklist de fábrica para o tipo "Condensadora" (hoje ela abre sem checklist) | g3-06 |
| P-23 | Corrigir e reenviar pelo app a despesa recusada (hoje só "Falar com o escritório") | g4-23 |
| P-24 | Tirar do cartão do Perfil o estado da sincronização, que o ícone do topo já mostra | g4-28 |
| P-25 | Assinatura feita sem sinal fica guardada e sobe sozinha (hoje o app pede para tentar de novo com sinal) | g4-35 |

## Detalhe das propostas P-01 a P-16

Cada uma traz o que muda, o padrão de fábrica sugerido e como fica a Termofrio.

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
  - (a) "OK" em cinza escuro, e só Atenção e Parado com cor;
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

## O que foi feito

Um PR por grupo de telas, cada um com prints antes e depois, testes e a seção Multiempresa. Nenhum muda o jeito de
trabalhar. O que pede componente compartilhado virou pedido (R1 a R15); o que muda regra ou fluxo virou proposta.

| PR | O quê | Achados |
|---|---|---|
| 35231478/frivo#473 | Foto em pé: a câmera do app grava a foto na posição em que o celular estava | foto de lado |
| 35231478/frivo#475 | "Pedir fotos ao responsável" (fotos do veículo pelo app) | pedido de 07/12 |
| 35231478/frivo#483 | Entrada e dia | g1 (CORRIGE) |
| 35231478/frivo#484 | OS e Concluir | g2 (CORRIGE) |
| 35231478/frivo#477 | Equipamento | g3 (CORRIGE) |
| 35231478/frivo#476 | Chat, despesas, perfil e fila | g4 (CORRIGE) |
| 35231478/frivo#499, 35231478/frivo#501 | Defeitos da sessão QA para o app | QA-01, 02, 07, 14, 15, 16, 21, 22; g2-01, g2-02 |
| 35231478/frivo#507 | Vistas e câmeras carregadas só ao abrir, pedidos iguais juntados, volta ao app sem rebaixar tudo, consultas do servidor juntas, miniaturas | g1-06 a 09, g2-67, g2-71 a 73, g3-27, g3-45, g4-14, g4-26 |
| 35231478/frivo#509 | Faixa de andamento neutra na OS, Ditar como ícone, "Falar com quem atendeu" escondido quando foi o próprio técnico, obturador único | g1-02, g2-47, g2-59, g3-47 |

**Fora do app, como pedido:** g1-05 (R2) e g3-46 (R1).
**Já resolvido antes:** g1-23 (o ramo morto do indicador saiu no g4-34) e g2-72 (as escutas de novidades do chat
viraram um laço só no CHAT-1; o que sobra são as respostas do próprio laço, uma imediata e uma de espera).
