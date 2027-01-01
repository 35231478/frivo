# App do técnico (/tecnico) — mapa da varredura

Varredura como técnico de verdade, na base local de QA (empresa Polar, seed de demonstração + `npm run robo:seed`),
com o servidor do robô (`next start`, rede de fora bloqueada). Nunca produção, nunca dado real.

- **Aparelhos:** Playwright WebKit (iPhone 390×844, área segura simulada) e Chromium (Android 360×800, câmera e
  microfone simulados).
- **Perfis do seed** (`tests/robo/seed-tecnico.ts`):
  - Carla: todas as permissões do app, na Equipe Robô com Paulo. Tem veículo RBO1A23 com estoque carregado,
    checklist diário, comissão, documentos, conversas e despesas.
  - Marcos: só OS › Visualizar.
- **OS de teste:** OS-1285 a OS-1298. São PMOC, preventiva, higienização, corretiva, instalação, vistoria e cadastro
  de equipamentos.
  - Quantidade de equipamentos: nenhum, 1, 20 ou 45.
  - Estados: agendada, atrasada, em andamento, pausada e concluída.
- **Dia inteiro (segunda rodada):** `ROBO_CENARIO=dia` no mesmo seed troca as OS de hoje da Carla por 6 OS ainda por
  começar, das 7h às 17h: higienização de 45 (com o Paulo), corretiva urgente, preventiva de 20 e instalação com
  material previsto (o "O que levar"), PMOC de 20 e o cadastro do bloco novo.

Resultado: **ok** = funcionou e gravou certo; **corrigido** = defeito achado e corrigido nesta varredura (com teste
que falha antes e passa depois); **pendente** = anotado, não corrigido; **decisão** = depende de regra de produto;
**fora** = fora deste trabalho (outra sessão).

## Telas e botões

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Entrada | e-mail, senha, Entrar (os dois aparelhos) | ok | |
| Entrada | sessão encerrada por outro aparelho | ok | "Sua sessão foi encerrada porque esta conta entrou em outro aparelho." |
| Checklist do veículo | OK/NOK, Enviar checklist | ok | gravou o checklist do dia |
| Checklist do veículo | Enviar com item obrigatório vazio | corrigido | o aviso ficava no topo; agora fica junto do botão |
| Checklist do veículo | fim da página no iPhone | corrigido | ficava embaixo da barra de gestos |
| Meu dia | direção A, OS do momento em destaque | ok | |
| Meu dia | Continuar, Retomar, Como chegar | ok | |
| Meu dia | "Próximo" do cartão × "Próximo equipamento" da OS | pendente | o cartão diz Sala A01 (começada, falta 3); a OS diz Sala A05 (a primeira a fazer) |
| Meu dia | OS do último dia de trabalho que ninguém iniciou | corrigido | volta ao Hoje em uma linha discreta no fim ("4 OS não iniciadas ontem"); um toque abre. As mais antigas seguem em "Dias anteriores" |
| Agenda | semana, próximos 14 dias, Dias anteriores, Começadas antes | ok | |
| Meu dia | OS reagendada pelo escritório: faixa "OS-1288 reagendada para 23/12 · Entendi" | corrigido | a OS sumia sem aviso: o pedido da lista do dia saía sem dizer o que o celular tinha (o Meu dia pegava carona no pedido do porteiro) |
| Meu dia | OS já começada e reagendada pelo escritório | ok | continua no dia, em "Parado" ("Em andamento desde 10:28 · Abrir") |
| Meu dia | Serviço já feito registrado sem poder concluir | ok | seção "Falta completar"; não pede para pausar, não tira o "Cheguei" da próxima e não conta tempo (01/01/2027) |
| Primeiro acesso | guia no Perfil (técnico só de consulta, empresa com o guia ligado): Meus dados, LGPD, assinatura | corrigido | "Está tudo certo" mostrava "Conferido", mas o servidor recusava o envio inteiro (403): a ciência da LGPD e a assinatura nunca chegavam ao escritório. Agora o que é da própria pessoa grava; gravação em OS continua recusada, item a item |
| Primeiro acesso | o guia não abre sozinho com OS em andamento | ok | de propósito: não interrompe o serviço; fica no Perfil ("Faltam 4") |
| Primeiro acesso | botão "?" de ajuda (desenho de 18 px) | ok | a área de toque já é de 44 px (borda invisível em volta) |
| Perfil (só consulta) | linha Despesas para quem só consulta OS | corrigido | decisão do Edione (22/12): o que o servidor recusa não aparece. A linha some; a lista, se aberta por outro caminho, fica só para leitura (sem Corrigir, Excluir nem Reenviar). Com o lançamento desligado pela empresa, a linha fica (N2) |
| Meu dia | nome do "+" para o leitor de tela | corrigido | dizia "lançar despesa" também para quem não tem o lançamento; agora diz só o que a gaveta oferece |
| Chat | ler, enviar texto longo | ok | chegou em os_comentarios |
| OS | A caminho (toque duplo) | ok | um registro só |
| OS | Cheguei, longe do endereço (11,9 km) | ok | pergunta e grava no histórico |
| OS | botões da pergunta "Longe do endereço" | corrigido | 42 px → 44 px |
| OS | Cheguei com 1 equipamento abre o equipamento | ok | |
| OS | pergunta "Chegou em…?" do GPS com outra OS em andamento | corrigido | cobria a OS e o chat enquanto o técnico trabalhava |
| OS | Mais ações › Pausar (motivo, observação) | ok | atividade_pausas com motivo e observação |
| OS | Mais ações › Pausar › Retirado para a oficina | corrigido | motivo pronto na empresa nova; na que já tem a lista, sugestão de um toque em Configurações › Motivos de pausa; o cartão diz "Pausada: retirado para a oficina" |
| OS | Retomar | ok | a pausa anterior ganhou fim |
| OS | voltar do Android com folha aberta | ok | fecha a folha e fica na OS |
| Equipamento | câmera do app, várias fotos, Pronto (N) | ok | |
| Equipamento | câmera sem sinal (sem o modo offline guardado) | corrigido | "Fotografar" não fazia nada; a foto se perdia |
| Equipamento | "Usar câmera do celular", foto de 12 MP | ok | reduzida para cerca de 240 KB |
| Equipamento | marca d'água da foto | corrigido | não saía desde a CSP de 18/12; depois saía "OS OS-1285" |
| Equipamento | Iniciar limpeza / atendimento | corrigido | dizia "limpeza" também na corretiva e na instalação |
| Equipamento | linha do equipamento | corrigido | "Split Sala B01 · Split 12.000" repetia a sala e o tipo |
| Equipamento | checklist: Atenção (foto e texto), Tudo normal, fotos pedidas | ok | |
| Equipamento | medições com vírgula (118,5) | ok | |
| Equipamento | medição abaixo de zero (câmara a -18 °C) | corrigido | o teclado de números do iPhone não tem o sinal de menos; o botão "−" fica ao lado do campo |
| Equipamento | fechar o app no meio da observação ou da medição | corrigido | o texto digitado se perdia |
| Equipamento | voltar do Android com a câmera aberta | ok | fecha a câmera e fica no equipamento |
| Equipamento | rodapé "Voltar para a atividade" (sem Concluir dentro) | ok | |
| Configurações: Tipos de equipamento | Aplicar listas prontas | corrigido | todos os tipos de uma vez, com prévia; o que a empresa já montou não muda |
| Dois técnicos no mesmo equipamento | Carla marca Atenção; Paulo, com a tela mostrando o OK antigo, toca no OK | corrigido | o toque desmarcava e apagava a Atenção da Carla (o item ficava sem resposta); agora o desmarcar só vale se a resposta ainda for a que a tela mostrava |
| Dois técnicos no mesmo equipamento | aviso "Carla também mexeu neste equipamento" | ok | |
| Equipamento | "Tudo normal: marca OK os 1 itens…" (nome para leitor de tela) | corrigido | "marca OK o item ainda sem resposta" |
| Extras | Adicionar serviço extra (texto de 224 caracteres, equipamento, foto) | ok | servicos_adicionais com o texto inteiro e o equipamento |
| Materiais | Adicionar material (busca no catálogo, 1,5 cil, equipamento) | ok | atividade_materiais 1,5 e SAIDA de -1,5 no veículo |
| Materiais | Pedir material (na OS e no equipamento) | ok | atalho da pausa: abre "Pausar atividade" com "Falta de peça/material" marcado; o mesmo registro e o mesmo aviso ao escritório |
| Concluir | materiais, acompanhante, Precisa de orçamento, resumo | ok | |
| Concluir | resumo ao cliente com texto longo | corrigido | cortava no meio da palavra ("próxim…") |
| Concluir | "Concluir com menos equipamentos? 44 sem registro" numa corretiva de 1 equipamento | decisão | ver abaixo |
| Concluir | "Não usei material" ao lado de "Lançar material (1)" | ok | regra: o previsto pode não ter sido usado |
| Assinatura | traçar, 5 estrelas, aceite | ok | |
| Relatório do cliente | resumo, equipamentos, Atenção, fotos antes/depois, aceite | ok | |
| Relatório do cliente | prévia do link (WhatsApp) | ok | título e site com o nome da empresa, sem a marca Frivo |
| Escritório: OS | aparelho desinstalado ainda ativo | corrigido | aviso na OS com "Inativar" em um toque e "Desfazer"; sai do ativo e do PMOC. Nunca sai sozinho |
| Concluída | "Concluída às 09:10", Reabrir, Próxima parada | ok | |
| Sem sinal | Cheguei e fotos ficam no aparelho; o sinal volta e sobe | ok | "Sem sinal (1)" → "Sincronizado" |
| Sessão vencida | gravação no aparelho, entrar de novo | ok | "Entre de novo. Sessão expirada. Nada foi perdido."; a foto subiu depois de entrar |
| Acesso só de consulta (Marcos) | abrir a OS | corrigido | ficava "Não enviado (1)" para sempre; oferecia Cheguei e execução |
| Acesso só de consulta (Marcos) | rodapé da OS | corrigido | diz "Somente consulta…" e a permissão que falta |
| Acesso só de consulta (Marcos) | Mais ações › Pausar; Retomar e Encerrar sem concluir na OS pausada por outro | corrigido | o servidor recusava (403) e ficava "1 Recusado" para sempre |
| Acesso só de consulta (Marcos) | botão "+" | corrigido | o nome para leitor de tela dizia "Escanear etiqueta ou lançar despesa", mas a folha não tem despesa; agora diz só o que a folha oferece |
| OS de cadastro (0 equipamentos) | Adicionar equipamento › Escanear, Escolher do local (45), Cadastrar novo | ok | |
| Cadastrar equipamento | tipo, marca, capacidade, sala (sugestões), setor, foto | ok | gravou em equipamentos com a foto e já vinculado à OS |
| Cadastrar equipamento | Unidade externa (marca, série, local Telhado) | ok | externa_marca, externa_numero_serie e externa_local gravados |
| Câmara fria | temperatura interna fora da faixa do cadastro | corrigido | aviso ao medir e em Concluir, sem impedir; a faixa fica no cadastro do equipamento |
| Cadastrar equipamento | depois de cadastrar: Abrir o equipamento, Cadastrar outro igual | ok | |
| Perfil | Comissões, Despesas, Dados de pagamento, Meus dados, Assinatura, Avisos, App de rota, Localização, Sincronização | ok | |
| Perfil | Contagem de estoque | fora | abre a tela do escritório (/estoque/contagens), fora do app, com o "Voltar" de 20 px de altura |
| Despesas | Lançar (Pedágio, meu dinheiro, foto do cupom pela câmera) | ok | despesas_campo PENDENTE com posição |
| Desempenho | escore, faixas, bônus | ok | |
| Escanear etiqueta | "Tirar foto do QR" (QR de um equipamento da OS) | ok | abriu direto a Sala A06 da OS em andamento |
| Escanear etiqueta | código digitado inexistente (QR-9999) | pendente (fluxo) | a tela "QR Code não reconhecido." só tem "← Meu dia"; falta "Ler de novo" |
| Escanear etiqueta | código digitado em minúsculas (qr-2153) | pendente | não reconhece; o campo já pede maiúsculas no teclado do celular |
| Tela pequena (320×568) | Meu dia, OS, sem rolagem para o lado | ok | nada passa da largura |
| Meu dia | botão "+" sobre os botões da lista | corrigido | flutuava no canto de baixo e cobria "Como chegar", "Continuar" ou "Retomar"; agora fica no alto, na linha do "Hoje" |
| Concluir | botão no fim da folha | ok (decisão) | uma sombra na base avisa que ainda há conteúdo para baixo |
| Despesas | "Lançar" em Lançar despesa | corrigido | nascia 135 px abaixo da tela em 390×844; agora fica preso na base da folha |
| Tela pequena (320×568) | título da barra da OS | ok (2ª rodada) | o tipo é cortado e o número da OS fica à vista: "Cad… · OS-1290" |
| Celular no tema escuro | Meu dia, OS, campos | ok | o app não tem tema escuro e continua claro e legível (campos brancos com texto escuro); conferido de novo a 320 px na 2ª rodada |

## Dia inteiro simulado (2ª rodada, 22/12)

Um dia de trabalho das 7h às 18h na base local, com `ROBO_CENARIO=dia`, em dois celulares ao mesmo tempo:

- **Carla:** iPhone 390×844 (WebKit), responsável pela Equipe Robô.
- **Paulo:** Android 360×800 (Chromium), da mesma equipe, com o relógio do aparelho adiantado 3h17.

As 6 OS do dia e, depois das correções, a OS-1294 e a OS-1297 (trazidas para hoje para conferir no aparelho):

| OS | Serviço | Quem | O que aconteceu no meio |
| --- | --- | --- | --- |
| OS-1285 | Higienização de 45 equipamentos | Carla (1 a 34) e Paulo (35 a 45) | sinal caindo e voltando (Carla com 83 gravações no aparelho); bateria do Paulo acabou no meio do envio; app fechado pelo celular no meio da observação; foto de 11,8 MB; Carla saiu no equipamento A20 para a OS urgente e voltou |
| OS-1286 | Corretiva urgente, 1 equipamento | Carla | troca de OS no meio da 1285; material lançado; cliente assinou no celular (5 estrelas) |
| OS-1287 | Preventiva de 20 | Paulo (para a frente) e Carla (de trás para a frente) | os dois no mesmo local; Paulo concluiu com capacitor e gás |
| OS-1288 | PMOC de 20 | Paulo e Carla | Paulo sem sinal (39 gravações no aparelho) e bateria acabando de novo, com a fila cheia |
| OS-1289 | Instalação, com material previsto (R-32 e R-410A) | Carla | o material do "O que levar" na conclusão |
| OS-1290 | Cadastro do bloco novo (0 equipamentos) | Carla | servidor fora do ar no começo; 2 equipamentos cadastrados, um deles sem sinal, com unidade externa |
| OS-1294 | Instalação | Carla, com o relógio adiantado | conferência da correção do relógio |
| OS-1297 | Preventiva, com o material da instalação | Carla, com o relógio adiantado | conferência do nome do material na conclusão |

### Resultado: nada faltou nem duplicou no escritório

Conferido no banco ao fim do dia, OS por OS:

- **Fotos:** 359 fotos nas 8 OS, 359 códigos de envio diferentes. Nas higienizações, preventivas,
  PMOC e corretiva, cada equipamento tem 1 foto de antes, 1 de depois e as 2 pedidas pelo checklist; no cadastro, a de
  depois. Nenhuma repetida, nenhuma faltando, mesmo com a bateria acabando no meio do envio.
- **Checklist:** 17 respostas por equipamento (preventivas e higienização), nenhuma repetida.
- **Avisos:** um "Cheguei" por OS e um "A caminho" onde foi tocado (OS-1285).
- **Material:** cada linha de material com exatamente uma baixa no estoque do veículo: R-410A 1 cil (1286),
  capacitor 4 un e R-22 2 cil (1287), R-32 2 cil e R-410A 1 cil (1289 e 1297).
- **Relatório:** um por OS. Histórico sem evento repetido.
- **Horas:** início e fim gravados com a hora do servidor, também os do celular com o relógio errado; nenhuma no futuro.

### O que foi testado e o resultado

| Situação | Resultado | Nota |
| --- | --- | --- |
| Primeiro acesso nos dois celulares (dados, LGPD, Pix, assinatura) | ok | Carla em 7 passos e Paulo em 6, no Android; as horas gravadas são as do servidor |
| Celular novo (320 px) da mesma técnica | ok | o guia pede só "Instale o app" (o resto já foi feito no outro celular) |
| O que levar hoje | ok | "4 materiais · 3 OS"; o R-410A de duas OS somado (1 + 1 = 2); linhas de 64 px; a OS concluída sai da conta |
| Material previsto da OS na conclusão | corrigido | o passo Materiais vinha "Opcional" e vazio: o técnico concluía sem lançar o gás que levou. Agora o material da OS já vem na lista, com "Confirmar o previsto (2)"; o que o material padrão do tipo já prevê não repete; OS dividida em visitas fica de fora |
| Nome do material na conclusão (390 px) | corrigido | "Gás refrigerante R-32…" e "Gás refrigerante R-410A…" viravam os dois "Gás refrigerant…"; o nome agora fica inteiro numa linha própria |
| Relógio do aparelho errado (+3h17) | corrigido | o servidor gravava certo, mas a foto saía carimbada "17:03" (era 13:46) e o Concluir mostrava "13:38–17:04 · 3h26" num serviço de 9 minutos. Agora o app acerta o relógio pela hora do servidor (vale sem sinal e depois de fechar o app): foto "14:19" e "14:17–14:18 · 1 min" com o aparelho marcando 17:36 |
| Pergunta "Chegou em Principal?" do GPS com a tela de uma OS aberta | corrigido | cobria o "Cheguei" da própria OS e, com várias OS no mesmo local, podia registrar a chegada em outra. Na tela da OS vale o "Cheguei" dela; no Meu dia a pergunta continua |
| 45 equipamentos, dois técnicos | ok | 180 fotos, todas no escritório |
| "Próximo" no fim do bloco do Paulo | pendente (proposta) | voltou ao B05, onde a Carla estava; o aviso "Carla também mexeu neste equipamento" apareceu e nada duplicou. Proposta: o "Próximo" pular o equipamento que um colega mexeu nos últimos minutos |
| Sinal caindo e voltando (iPhone) | ok | "Sem sinal (83)"; com o sinal de volta, tudo subiu em 29 s |
| Sem sinal no Android, com fotos | ok | "Sem sinal (39)"; as fotos ficam no aparelho |
| Bateria acabando durante o envio | ok | Paulo desligado em "Enviando 1 gravação": a foto que estava subindo chegou uma vez só; nada se perdeu |
| Bateria acabando sem sinal, com 39 gravações | ok | ao religar com sinal, "Sincronizado" em menos de 1 min; os 20 equipamentos completos no banco |
| App fechado pelo celular (segundo plano e fim do processo) | ok | a observação digitada ("Dreno com lodo, limpo e testado") voltou; a fila continuou |
| Foto grande (11,8 MB) | ok | reduzida no aparelho |
| Troca de OS no meio (1285 → 1286 urgente) | ok | entrar na 1286 não pede para pausar a 1285, que o Paulo seguia fazendo |
| Servidor fora do ar | ok | "Sem internet. Lista guardada às 13:59."; a OS abre e o "Cheguei" fica no aparelho |
| Cadastro de equipamento sem sinal | ok | "No aparelho, sem envio"; subiu com o sinal, com sala, setor e série |
| "Cadastrar outro igual" | ok | repete tipo, marca, modelo, capacidade e setor; série, sala e unidade externa ficam em branco |
| OS de cadastro ao concluir | ok | sem a pergunta "equipamentos do local sem registro" |
| Contato do cliente no app | ok | só o nome; "Enviar link ao cliente" sem WhatsApp nem e-mail diz "Cliente sem WhatsApp ou e-mail. Fica pendente no portal." |
| Assinatura do cliente | ok | "Confirmado por Teresa Almeida em 22/12/2026 às 13:33", 5 estrelas, no app e no escritório |
| Saiu do dia | ok | OS reagendada pelo escritório: "OS-1294 reagendada para 24/12 · Entendi"; depois do Entendi não volta |
| Reabrir OS com comissão liberada | ok | não reabre e diz por quê ("Fale com quem faz o fechamento") |
| Parceiro (Paulo) na OS concluída | ok | não vê "Reabrir" |
| "Próxima parada" depois de concluir | corrigido (31/12) | sugeria a OS-1292 (pausada desde 20/12); agora é a mesma que o Meu dia põe em destaque |
| Corretiva: checklist antes de "Iniciar atendimento" | pendente | o checklist já pode ser respondido antes de iniciar |
| Contar o que foi feito e Serviço já feito: medição dita na fala | ok | só entra com a grandeza ou a unidade dita junto; hora, data, quantidade, sala, telefone e dinheiro não viram medição; na dúvida, em branco (01/01/2027) |
| Equipamento "Feito" com o botão "Continuar: checklist" | pendente (visual) | o botão continua no equipamento já feito |
| OS de cadastro sem foto de antes | ok | o equipamento fica "Feito" com o aviso "Sem foto de antes" (o tipo não pede) |
| Botões "Fechar" de 28 px | ok | a área de toque é de 44 px (borda invisível) |
| Serviço já feito: fotos com um só equipamento | ok | duas fotos ou mais: sugestão de Antes e Depois, que só vale com o Confirmar; troca livre (01/01/2027) |
| Serviço já feito: checklist no cartão | ok | "Faltam N itens" antes de registrar; a conferência reabre com as respostas dadas (01/01/2027) |

### Limites do simulador (não são defeitos do app)

- No WebKit do Playwright, o modo "offline" do navegador impede ler a foto ("Não foi possível ler a foto"). No iPhone
  de verdade isso não acontece. Para "sem sinal" no iPhone, o teste corta só as chamadas ao servidor.
- O resumo automático por IA responde 503 no servidor local (sem chave); o texto do resumo é preenchido mesmo assim.
- `arquivo_pendente` em todas as fotos: o servidor local não tem armazenamento de arquivos; a foto fica no banco.
- No iPhone simulado a câmera do app fica bloqueada e o teste usa uma foto antiga da pasta. O app trata como foto da
  galeria e carimba a data original dela, como deve. A correção do relógio foi conferida na câmera do app, no Android.

## Um dia inteiro da equipe (23/12)

5 equipes, 9 técnicos e 30 OS, das 7h às 18h, com os imprevistos. Números, tabela por OS e decisões:
`docs/app-tecnico/um-dia-inteiro.md`. Prints: `docs/varredura/prints/app-tecnico/um-dia-inteiro/`.

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Meu dia | abrir com o servidor lento | corrigido | mostrava só o esqueleto; agora a lista guardada aparece em 1 segundo |
| Meu dia | cartão parado | corrigido | sem o número da OS e com "Pausada por outro" |
| OS | abrir quando a baixa falhou, com sinal | corrigido | "OS fora do celular" sem saída; agora "OS não baixada" com "Tentar de novo" |
| OS | dois técnicos na mesma OS | corrigido | o que o colega fez aparece ao concluir, ao voltar à lista e ao voltar ao app |
| OS | técnico trocado enquanto estava sem internet | corrigido | fotos, respostas e medições entram por até 3 dias; material, serviço extra e conclusão não |
| Concluir | gravação anterior que falhou | corrigido | o "Concluir" espera; antes passava na frente e a outra era recusada |
| Concluir | "Concluir mesmo assim" | corrigido | ficava fora da tela |
| Concluir | "Concluir com menos equipamentos?" | corrigido | não aparece quando a quantidade prevista foi atendida |
| Confirmação do cliente | "Cliente não assinou", com motivo | corrigido | não havia onde registrar |
| Equipamento | aviso de erro da foto no rodapé | corrigido | espremia os botões |
| Servidor | muitas OS abertas ao mesmo tempo | corrigido | a conta da comissão segurava a empresa inteira por 10 segundos |
| Acesso encerrado | cópias das OS na memória do app | corrigido | ficavam até fechar o app |
| Escritório | emergência concluída sem serviço na OS | fora | não é cobrada nem gera comissão, sem aviso |
| Equipamento | nova OS urgente com o técnico dentro do equipamento | decisão | depende só da notificação do celular |

## Primeira vez no app (23/12)

O dia inteiro de quem nunca viu o app, com e sem sinal; dois técnicos na mesma OS; preventiva de 45 equipamentos.
Passo a passo, defeitos graves e decisões: `docs/app-tecnico/primeira-vez.md`. Prints:
`docs/varredura/prints/app-tecnico/equipe-e-retorno/` e `docs/varredura/prints/app-tecnico/primeira-vez/`.

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Retorno | abrir a OS reagendada | corrigido | já abria "No local" e deixava concluir sem fazer nada |
| OS | "Encerrar visita" depois que o colega retomou | corrigido | travava as gravações seguintes da OS |
| OS | dois técnicos: "Próximo equipamento" | corrigido | mandava os dois para a mesma sala; agora mostra "Com Bruno" |
| Primeiro acesso | sinal cai antes de baixar o app | corrigido | prendia o técnico |
| OS | "Cheguei" sem sinal | corrigido | o menu Mais ficava sem "Pausar atividade" |
| Concluir | confirmar com a lista grande | corrigido | a assinatura do cliente ficava fora da tela |
| OS | passada para outro técnico com ela aberta | corrigido | os botões seguiam valendo; agora "OS com outro técnico" |
| Meu dia | visita encerrada sem sinal | corrigido | voltava como "Próxima" e o app perguntava "Chegou em…?" de novo |
| Pausar | folha "Pausar atividade" | corrigido | diz o nº da OS, que vale para o colega, e o que é o sino |
| Entrar | aviso de quem nunca entrou | corrigido | dizia "Sua sessão expirou" |
| Entrar | senha recebida | corrigido | sem o olho para conferir |
| Checklist do veículo | "Enviar checklist" com item em branco | corrigido | o item não era marcado; a tela agora vai até ele |
| Primeiro acesso | "Instale o app" e foto de perfil | corrigido | sem o caminho escrito; foto acima de 2 MB era recusada |
| QR | digitar "2277" ou "qr 2277" | corrigido | só aceitava "QR-2277"; a tela de erro não escaneava de novo |
| QR | etiqueta de outro sistema já colada no aparelho (link que termina num UUID) | corrigido | o link inteiro virava o código e nada abria; o UUID do fim passa a valer, também sem sinal |
| Ficha do equipamento | "Colar etiqueta QR" com uma etiqueta que não foi gerada no Frivo | corrigido | recusava ("QR Code não reconhecido."); agora pergunta "Vincular esta etiqueta ao equipamento?" e cria a etiqueta com o valor lido |
| Ficha do equipamento | "Colar etiqueta QR" sem sinal | corrigido | o botão só avisava "Sem sinal"; agora pergunta, guarda no celular ("Etiqueta QR a enviar") e sobe com o sinal |
| Ficha do equipamento | etiqueta já em outro equipamento, cancelada ou curta demais | ok | recusa com o motivo; o aviso, que ficava atrás do rodapé, agora rola para o meio da tela |
| Cadastrar equipamento | "Ler QR" com etiqueta que não foi gerada no Frivo | corrigido | só descobria a recusa depois de salvar; agora pergunta na hora e o cadastro leva a etiqueta |
| Equipamento | foto já enviada, sem sinal | corrigido | parecia quebrada; agora diz "Enviada" |
| Concluir | botão apagado | corrigido | diz o que falta ("Falta: materiais") e leva ao campo |
| Concluir | conserto | corrigido | falava de "equipamentos do local sem registro" |
| Material | OS com um equipamento | corrigido | caía em "Geral da OS" |
| Chegada, chat, próxima parada, conflito de OS | nome do local | corrigido | "Principal" não dizia onde; agora o cliente |
| Voltar do celular | depois de despesa ou pausa | corrigido | repetia a mesma tela |
| Chat | texto e foto, com e sem sinal; resposta do escritório | ok | a resposta chegou em 3 segundos |
| Preventiva de 45 em dupla | gravar sem sinal, subir, concluir e assinar | ok | 91 gravações subiram; nada faltou |
| Fim do dia | "Nada mais agendado hoje" | ok | |
| OS | "Tirar as fotos" | corrigido (24/12) | abre a câmera direto, no lado que falta (antes ou depois) |
| Dupla | sem sinal nos dois | decisão | os dois começam pela mesma sala |

## Defeitos do teste de campo de 19/12, conferidos na master

| Defeito | Resultado |
| --- | --- |
| Concluir dentro do equipamento | ok: dentro do equipamento o rodapé é "Próximo" ou "Voltar para a atividade" |
| WhatsApp | ok: o link sai sem telefone (wa.me/?text=…) |
| Câmera de uma foto só | ok: a câmera do app junta várias fotos (Pronto (N)) |
| Resumo técnico demais | ok: texto ao cliente, sem tipo, BTU nem marca |
| Prévia do link com a marca Frivo | ok: título e site com o nome da empresa, sem ícone da Frivo |
| Horário repetido | ok: "Concluída às 09:10" uma vez |
| Cadastrar equipamento escondido | ok: "Adicionar equipamento" na OS sem equipamento e na lista, com "Cadastrar equipamento novo" |
| Sugestões de sala por cima do botão | ok: as sugestões ficam embaixo do campo, como botões, sem cobrir o "Cadastrar e vincular" |
| Barra inferior cortada | ok no iPhone 390×844: a barra fica acima da barra de gestos; o fim da tela sem a barra foi corrigido (checklist do veículo) |
| Resumo do relatório desatualizado | a conferir (reabrir e concluir de novo) |
| Lista cortada depois de concluir | a conferir |

## Uma semana de rua (24/12)

Cinco serviços diferentes, de segunda à madrugada de sábado, e as condições ruins do celular. Tabelas e o que não mudou:
`docs/app-tecnico/uma-semana.md`. Prints: `docs/varredura/prints/app-tecnico/uma-semana/`. Teste no aparelho de verdade:
`docs/app-tecnico/roteiro-de-teste.md`.

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Dupla | trabalho do colega sem sinal, com a OS já concluída | corrigido | 10 das 16 respostas voltavam recusadas; agora entram, com linha no histórico |
| Formulários | app fechado pelo sistema no meio | corrigido | serviço extra, pausa, nova OS, despesa, equipamento e materiais voltam preenchidos |
| Meu dia, OS | celular com a data errada | corrigido | "Cheguei" sumia; o dia segue o relógio do escritório |
| OS | versão nova publicada, celular cheio | corrigido | dizia "ainda não está no celular" com sinal; agora abre de novo sozinho |
| Meu dia | app aberto de manhã sem sinal | corrigido | mostrava o serviço de ontem |
| Meu dia | serviço que vira a noite | corrigido | concluído à 1h41, sumia do "Hoje" |
| Retorno | "Cheguei" | corrigido | abria outro equipamento, não o que ficou pela metade |
| Concluir | resumo com dois equipamentos no mesmo local | corrigido | "não atendido: Central de água gelada" não dizia qual |
| Sincronização | sinal que cai no envio, 195 fotos, dois celulares, bateria, memória cheia | ok | nada faltou nem entrou em dobro |

## Conferência no escritório (OS-1285, como administradora)

| O que o técnico gravou | Onde aparece | Resultado |
| --- | --- | --- |
| Material 1,5 cil de R-32 do veículo | Movimentações: "Usado na OS · RBO1A23 · Carla · −1,5 cil" | ok |
| Serviço extra com foto | "Decidir 1 adicional" no alto da OS e na atividade (Sala A03) | ok |
| Andamento | "Em execução há 3h37 · Carla", "0 de 45 feitos" | ok |
| Material na aba Produtos | "Nenhum produto adicionado. As peças e os produtos usados nesta OS aparecem aqui." | fora (tela do escritório): o texto promete o material usado, que fica em Movimentações |
| Dia inteiro: as 6 OS | "1 de 1 concluída"; 45 de 45, 20 de 20, 20 de 20, 1 de 1 e 2 de 2 feitos | ok |
| Dia inteiro: fotos da OS-1285 (180) | aba Anexos "99+"; a lista tem as 180 | ok; fora (tela do escritório): o título diz "Lista de anexos (180/20)" e "Até 20 anexos por OS" |
| Dia inteiro: confirmação do cliente na OS-1286 | "Confirmado por Teresa Almeida em 22/12/2026 às 13:33 · 5 de 5 estrelas" | ok |
| Dia inteiro: aviso de chegada ao cliente | "Cliente não avisado da chegada do técnico" (o e-mail da empresa não está configurado na base local) | ok |

## Cada tipo de serviço (24/12)

Onze serviços de ponta a ponta, do "Cheguei" ao relatório. Toques, medições, faixas e perguntas:
`docs/app-tecnico/cada-tipo-de-servico.md`. Prints: `docs/varredura/prints/app-tecnico/cada-tipo-de-servico/`.

| Tela | Botão / ação | Resultado | Nota |
| --- | --- | --- | --- |
| Equipamento | checklist de instalação, corretiva, desinstalação | corrigido | abria o da preventiva; agora há listas prontas por serviço |
| Equipamento | VRF: itens da condensadora na evaporadora | corrigido | uma medição que não era dela travava a conclusão |
| Equipamento | OS de um equipamento | corrigido | o problema relatado não aparecia |
| Equipamento | Situação, na desinstalação | corrigido | não pergunta mais do aparelho que foi embora |
| Câmera | foto em OS sem equipamento | corrigido | pedia para escolher o equipamento; vai direto para a OS |
| Concluir | resumo de defeito consertado, serviço sem equipamento e desinstalação | corrigido | o cliente lia recomendação, "Serviço sem equipamento" e "Funcionando normalmente" |
| Meu dia | cartão "Parado" com o motivo "Outro" | corrigido | mostra o que foi escrito |
| Meu dia | aviso "reagendada" | corrigido | aparecia na virada do dia, em OS de ontem que ninguém mudou |
| Meu dia | "Equipamentos N de M" em dupla | corrigido | ficava parado no que o colega tinha feito antes |
| Vistoria | Medir ambiente | ok | chega ao escritório |
| Materiais | peça fora do veículo | ok | lançada pelo nome |
| OS | retomar em outro dia | ok | volta com tudo que já tinha sido feito |
| Relatório | fotos gerais sem equipamento | pendente | o escritório marca; aguarda decisão |
| Equipamento | aparelho desinstalado no cadastro ativo | pendente | aguarda decisão |

## Decisões registradas

- **Equipamentos do local "sem registro" ao concluir:** uma corretiva de 1 equipamento num colégio de 45 pergunta
  "Concluir com menos equipamentos? 44 equipamentos deste local estão sem registro". A regra veio do caso OS-4479:
  preventiva com 2 de 8 aparelhos feitos.
  - O tipo de OS não diz se a visita é do local inteiro.
  - Proposta: uma opção no tipo de OS, "Conferir os demais equipamentos do local ao concluir", ligada nos tipos de
    local inteiro (preventiva, PMOC, higienização).
  - Fica como está até a decisão.
- **OS atrasada de dias anteriores:** não iniciada, só aparece em "Dias anteriores".
  - Proposta mais simples para o técnico: mostrar no Meu dia, junto das "Começadas antes", com "Atrasada N dias".
  - Fica como está até a decisão, porque muda o que o aparelho baixa para o dia.
- **"Concluir com menos equipamentos?" numa corretiva de 1 equipamento:** o dia simulado confirmou o toque a mais
  ("44 equipamentos do local sem registro", depois "46" na instalação). Segue como a decisão acima.
- **Material previsto da OS e material padrão do tipo:** os dois entram na lista ao concluir; o que o padrão já prevê
  não repete. A trava ("Obrigatório") continua só a do tipo de OS: o previsto não obriga, porque pode não ter sido
  usado (decisão mais simples para o técnico: um toque em "Confirmar o previsto" ou "Não usei material").
- **Primeira vez no app (23/12):** cinco decisões para o Edione em `docs/app-tecnico/primeira-vez.md`.
- **Materiais da demonstração:** os tipos sem "materiais ao concluir" gravado valem como Opcional (regra de
  propósito). A regra "material obrigatório antes de concluir" depende do SQL de preenchimento dos tipos. Conferir em
  produção.

## O Resumo não contradiz a medição (24/12)

| Tela | O que faz | Resultado |
|---|---|---|
| Concluir › Resumo | "Funcionando normalmente após o serviço" saía com medição fora do esperado num equipamento marcado Normal | corrigido |
| Concluir › Resumo pela IA | A frase desmentida pelos dados sai da resposta antes de chegar ao app | corrigido |
| Concluir de OS reaberta | A frase do resumo anterior sai quando a medição ou a situação mudou | corrigido |
| Relatório › Conclusão automática | "… e funcionando." saía ao lado de "fora do esperado" | corrigido |

Prints: `docs/varredura/prints/app-tecnico/resumo-medicao/`.

## Anotado fora deste trabalho

- `fetch(dataUrl)` que a CSP (connect-src sem data:) também bloqueia:
  - `components/financeiro/lancamento/ler-documento.tsx`;
  - `components/financeiro/conta-receber-acoes.tsx`.
  - São telas do escritório.
- Estoque por veículo:
  - o capacitor saiu do veículo que não o tinha, e o saldo do veículo pode ficar negativo sem aviso;
  - o seed de demonstração tem uma SAIDA com quantidade positiva.
- Escritório, OS › atividade: o selo "Pausada" ficava por baixo dos ícones do cartão. Corrigido em 24/12.
- Servidor local (`next start`): o service worker não instala.
  - A lista do modo offline tem 1440 arquivos.
  - Os de rota com `[id]` e `(.)` vêm codificados (`%5B`) e dão 404 no `next start`.
  - Na Vercel não dá para conferir daqui.

## Ainda não testado

Etiqueta por foto (OCR); o relatório do cliente aberto pelo link depois de concluir (na base local o envio fica
pendente, sem e-mail nem WhatsApp configurados); "Resumo do relatório desatualizado" e "Lista cortada depois de concluir"
(reabrir e concluir de novo: no dia simulado a OS não reabriu porque já tinha comissão liberada, como manda a regra).

## Pedir material (30/12)

O atalho fica na área de Materiais, na OS e no equipamento. É a pausa de sempre, com o motivo já marcado: não há regra nova.
Aparece só quando a pausa é possível (em andamento, sem outra pausa, com permissão de gravar).

**Para o Edione decidir:** pedir material sem pausar a visita. Hoje não existe: todo pedido para a atividade e o relógio
dela. Seria regra nova, com registro próprio do pedido e aviso próprio ao escritório.

Prints: `docs/varredura/prints/app-tecnico/pedir-material/`.

## Etiqueta de cadastro inativo (31/12)

Caso real: o cadastro estava em dobro, o escritório inativou um, e a etiqueta colada no aparelho ficou no inativo.

| Onde | Antes | Agora |
| --- | --- | --- |
| Leitor na OS, com sinal | "QR não vinculado… reative o cadastro" e um erro preso na sincronização | "Cadastro inativo", com a lista de equipamentos ativos do local |
| Leitor na OS, sem sinal | "QR guardado no celular", recusado depois | a mesma folha; a troca fica guardada e sobe com o sinal |
| Leitura no Meu dia | a ficha abria como a de um equipamento normal, com "Inativo" em cinza | com OS aberta no local, abre a OS na troca; sem OS, a ficha diz "Cadastro inativo" e o escritório é avisado |
| Colar etiqueta na ficha do ativo | "Este QR Code já está vinculado." | pergunta e passa a etiqueta para ele |
| Página pública do QR | nada dizia que o cadastro estava inativo | "Cadastro inativo. Os dados podem estar desatualizados." |

- **Quem troca:** quem já pode vincular etiqueta em campo (Equipamentos › Criar ou Editar, com o módulo QR Codes). Sem permissão nova.
- **O ativo já tem etiqueta:** a confirmação diz qual é. Ela sai do equipamento e fica livre em QR Codes.
- **Quem não pode, ou local sem ativo:** o aviso vai sozinho para as Pendências (Conferir cadastro), uma vez por equipamento. Fecha
  sozinho quando a etiqueta sai do inativo ou o cadastro é reativado.
- **Histórico:** nos dois equipamentos e na OS.
- **Recusas do servidor:** outra etiqueta no destino, cadastro reativado, destino inativo, outro local, outra empresa.

**Decisão do Edione, 31/12/2026:** a página pública de um cadastro inativo continua aceitando chamado.

Prints: `docs/varredura/prints/app-tecnico/etiqueta-inativo/`.

## Assumir a visita de um colega (24/12, desligado por padrão)

| Tela | O que faz | Resultado |
|---|---|---|
| Configurações › App do colaborador › Assumir visita de colega | Liga a opção na empresa | ok |
| Hoje › Visitas da equipe › Assumir | Passa a visita ainda não iniciada do colega, com aviso, histórico e Desfazer | ok |
| Assumir sem sinal | "Assumida, aguardando sinal"; o servidor confere na volta e mostra o motivo da recusa | ok |
| Lista do dia depois de assumir | Ficava com a visita no colega quando outra leitura estava em curso | corrigido |
| Hoje › visita assumida | Aparecia em duas linhas; agora uma só, a do dia: abre a OS e tem o Desfazer embaixo | corrigido |
| Desfazer sem sinal, com a lista antiga | A visita sai do dia na hora e volta às Visitas da equipe, uma vez só | corrigido |
| Visitas da equipe › título em 390 | "Orçamento/Vistoria" quebrava no meio; o título tem a largura toda e o botão fica embaixo | corrigido |

Prints: `docs/varredura/prints/app-tecnico/assumir-visita/`.

## O primeiro dia do técnico (30/12, do convite à primeira OS)

| Tela | O que faz | Resultado |
|---|---|---|
| Convite › Definir senha e entrar, com a internet caindo | Grava a senha uma vez; o segundo toque entra | corrigido |
| Login › Entrar, sem internet | Diz "Sem conexão. Tente de novo." e fica na tela | corrigido |
| Primeiro acesso › Instale o app | Primeiro passo; o botão do Android não se perde mais no login | corrigido |
| Primeiro acesso › Permita a localização / a câmera, negadas | Mostra onde liberar e deixa seguir com "Fazer depois" | corrigido |
| Hoje › Cheguei | "Registrando..." na hora; o segundo toque não conta | corrigido |
| OS › Ler etiqueta e fotos, com a câmera negada | Foto do QR, código digitado ou câmera do celular | ok |
| OS › Material, despesa, conclusão e assinatura sem sinal | Sobem na volta do sinal, uma vez cada | ok |

Relatório: `docs/app-tecnico/primeiro-dia-do-convite.md`. Prints: `docs/varredura/prints/app-tecnico/primeiro-dia/`.

## Um dia inteiro do técnico (31/12, sinal ruim e sem sinal)

| Tela | O que faz | Resultado |
|---|---|---|
| Hoje › "+" › Serviço já feito, sem sinal | Abre a tela guardada no celular | corrigido |
| Hoje › Serviço já feito · Falta conferir | Leva ao relato que ainda não virou OS | corrigido |
| Hoje › Parado › OS reaberta | Mostra o motivo escrito pelo escritório | corrigido |
| OS reaberta › Concluir atividade | Dia, horários, tempo de serviço e pausas | corrigido |
| Hoje › Concluídas | "Falta a assinatura do cliente" | corrigido |
| OS › Continuar equipamento, depois de fechar o app | Volta ao equipamento que estava aberto | corrigido |
| Hoje, com o sinal voltando por um instante | A OS concluída continua em Concluídas | corrigido |
| OS concluída › Ir para a próxima | Abre a próxima do dia, e não a pausada | corrigido |
| Preventiva com 18 itens, corretiva com peça, modelo exigente e duas seguidas | Do "Cheguei" à assinatura | ok |
| Serviço já feito › cartão fechado no meio | Volta como estava | ok |

Relatório: `docs/app-tecnico/dia-do-tecnico-31-12.md`. Prints: `docs/prints/dia-do-tecnico/`.
