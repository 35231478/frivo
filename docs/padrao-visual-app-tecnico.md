# App do técnico: padrão visual

Decisão do Edione no PR B (#400). O **Meu dia** é o piloto. Aprovado pelo print, o mesmo padrão desce para
**OS, Equipamento, Agenda e Chat**, uma tela por PR.

O objetivo: o app deixa de ter "cara de IA" (saudação, frases explicando, pílulas coloridas, cartões dentro de
cartões, ícones de enfeite) e passa a ter cara de ferramenta de trabalho. Lista densa, rótulo e número, cor só
para estado.

## As 8 regras

1. **Texto: rótulo e número, sem frase com verbo.**
   - Exceções: erro e bloqueio (ex.: "Aguardando pedido do cliente: o escritório precisa informar o pedido
     antes do início"; a trava do checklist do veículo).
   - Sem saudação ("Bom dia, Nome") e sem frase de resumo ("3 OS para hoje, na ordem do horário").
   - Cabeçalho do Meu dia: data curta (`Sex, 4 dez`) e contador (`3 OS, 1 concluída`), com a barra de progresso.
   - "Atualizado às 10:00" e "Atualizar" ficam numa linha discreta.
2. **Objeto repetido é LINHA de lista, não cartão.**
   - Uma linha por item, dentro de uma única caixa com divisórias.
   - Na OS do dia:
     - o horário fica à esquerda;
     - o cliente ocupa até 2 linhas, como no topo da OS (o nome inteiro no `title`);
     - o endereço ocupa outra linha (a unidade abre essa linha, em negrito);
     - depois vêm o serviço e os equipamentos;
     - por último, o estado, com o prazo e a urgência na MESMA linha ("Em andamento", "Vence hoje",
       "Urgente") e o nº da OS à direita. Se não couber, quem desce é o nº da OS, nunca o prazo.
     - Os ícones de ação ficam no canto de cima, ao lado do nome e do endereço; as linhas de baixo usam a
       largura toda.
   - O estado é uma **barra fina à esquerda** (exceção registrada em `docs/design-system.md`).
   - O item atual ou próximo se destaca pelo **peso** do texto, sem moldura grossa.
   - A ação de cada linha é um **ícone de 44 px** na própria linha ("Como chegar", "Câmera"), não um rodapé de
     cartão, no canto de cima.
   - Meta: caber pelo menos 4 OS inteiras em 390x844 sem rolar.
3. **Cor só para estado.**
   - Sem pílulas: o estado é a barra lateral ou um ponto de cor, com o rótulo em texto simples.
   - Exceção (item 17, pedido do Edione): no cartão do equipamento o estado é um chip, cor = significado
     (`ChipEstado`, `components/tecnico/cartao-equipamento.tsx`): A fazer neutro, Em andamento azul, Feito
     verde com ✓, Atenção âmbar, Parado vermelho, Não atendido cinza.
   - Contagens viram texto ("1 equip.", "2 materiais").
   - Uma cor de destaque só, a do Frivo (`acento`), reservada para a ação principal da tela ("Cheguei",
     "Ativar").
4. **Menos caixas: cartão só para o que é objeto.**
   - Ações rápidas são uma barra única dividida, não blocos separados (`BARRA_ATALHOS` em
     `components/tecnico/atalho-dia.ts`).
   - Valor com rótulo curto: "R$ 135,00 a receber".
5. **Ícone só onde é botão.** Sai o ícone decorativo (o sol da data, o pin do endereço, o relógio do prazo).
   O nome do botão de ícone vai no `aria-label`.
6. **Pontuação: sem cadeias de "·" e sem travessão em nome e endereço.**
   - Separar por linha ou por peso.
   - O travessão do endereço vira vírgula (`semTravessao`).
7. **Faixa de aviso é uma linha só: rótulo curto e o botão.**
   - Ex.: "Notificações desligadas" com o botão "Ativar".
   - O porquê vai para a tela própria (Perfil › Avisos).
8. **Vocabulário do ofício na frente, onde couber:** tipo de serviço (Preventiva, Corretiva, PMOC), TAG,
   ambiente. Nunca inventar dado: sem tipo cadastrado, usa o título da OS.

**Rótulo de grupo** ("Meu dinheiro", "Hoje") em texto normal com peso (`TITULO_GRUPO`), sem maiúsculas
gritadas.

## Estados da linha (Meu dia)

| Estado | Barra | Rótulo |
|---|---|---|
| A fazer | cinza (`surface-border`) | A fazer |
| Em deslocamento | índigo (`deslocamento`, o mesmo do painel do gestor) | Em deslocamento |
| No local / em andamento / pausada | âmbar (`atencao`) | No local, Em andamento, Pausada |
| Concluída | verde (`success-600`) | Concluída |
| Atrasada | vermelho (`atrasado`) | o estado (A fazer, Em andamento…) e "Atrasada N dias" |
| Cancelada | cinza claro (`surface-linha`) | Cancelada |

"Atrasada" segue a regra única do sistema: o prazo **definido pelo escritório** já passou
(`lib/os/prazo-execucao`, `prazoParaOTecnico`). Nunca é um palpite pelo horário.

## Agenda (PR C)

- A mesma `LinhaOs` do Meu dia; o `CartaoAtividade` antigo saiu do código.
- Cabeçalho: "Agenda" e o período ("14 dias"), sem frase.
- Cada dia é um rótulo de grupo: "Hoje" ou "Amanhã" à frente, a data curta (`Sáb, 5 dez`, `dataCurtaDaChave`)
  e o número de OS à direita ("2 OS").
- Em cada dia, a primeira OS não concluída é a "próxima" (peso maior, "Cheguei" e "A caminho" na linha), como
  no Meu dia.
- Sem OS: "Nenhuma OS agendada" (varredura g1-14).
- **Ver mais e dias anteriores** (P-13, varredura g1-15): no fim da lista, uma caixa com dois botões de texto,
  "Ver mais 14 dias" e "Dias anteriores" (`BARRA_DIVIDIDA`).
  - "Ver mais 14 dias" junta o trecho seguinte à lista e o cabeçalho passa a contar "28 dias". Vai até 12 semanas;
    no fim, o botão some. Trecho sem OS: "Nenhuma OS de 22 dez a 4 jan", em cinza.
  - "Dias anteriores" abre, depois da caixa, o grupo "Dias anteriores" com os 7 dias de antes, de ontem ("Ontem") para
    trás, na mesma linha da Agenda, sem "Cheguei" e sem "O que levar". Sem OS: "Nenhuma OS nos 7 dias anteriores".
  - Sem sinal, o trecho que já desceu abre do aparelho, com "Guardado no aparelho, atualizado às 14:20" em cinza.
    O que nunca desceu mostra o aviso de sempre ("Sem sinal e nada guardado ainda", com "Tentar de novo").
  - A Agenda abre sempre nos 14 dias: os trechos pedidos valem enquanto a tela está aberta.

## Tela da OS (PR C)

- **Topo**:
  - o cliente em até 2 linhas (o nome inteiro no `title`), sem travessão;
  - o tipo de serviço em negrito e o nº da OS;
  - o estado com o ponto de cor e o rótulo (`PontoEstado`), o prazo em texto colorido e a prioridade em texto
    vermelho, sem pílulas e sem frase;
  - Rota, Ligar, WhatsApp e Detalhes numa barra só, dividida.
- **Detalhes**: rótulos de seção em texto normal com peso; o endereço sem o pin e sem travessão.
- **Abas**: texto com o contador embaixo; a aberta é sublinhada, sem a caixa cinza em volta.
- **Lista de equipamentos**: uma caixa, uma linha por equipamento, com a barra do estado:

  | Estado | Barra | Rótulo |
  |---|---|---|
  | A fazer | cinza (`surface-border`) | A fazer |
  | Com pendência | âmbar (`atencao`) | Falta 1, Faltam N |
  | Concluído | verde (`success-600`) | Concluído, num rótulo verde-claro à direita (T1) |
  | Não atendido | cinza claro (`surface-linha`) | Não atendido |

  - Na linha: o nome (sem travessão), a TAG em negrito, o ambiente e o tipo; embaixo, o estado, a garantia e a
    comissão em texto ("R$ 15,00 Prevista"), sem pílula, sem ícone de enfeite e sem a seta.
  - "Ler QR Code" e "Da lista" (ou "Cadastrar", sem o módulo de equipamentos) numa barra só, dividida.
- **Extras**: uma linha por serviço extra ("Adicional" e a situação em texto), sem a caixa colorida, sem
  maiúsculas e sem pílula.
- Não muda: a faixa de aviso da OS (só perdeu os ícones de enfeite), o rodapé com a ação principal, o
  comportamento offline e a fila de envio.

## Telas e navegação (T1, leva de campo 05/12)

Substitui o que acima diz o contrário.

- **Identidade da OS** (Meu dia, Agenda e topo da OS; `LinhasIdentidadeOs`):
  - linha 1: o tipo de OS com o ponto na cor do tipo (Cadastros › Tipos de OS);
  - linha 2: a localização inteira;
  - linha 3, menor: o cliente e a contagem de equipamentos;
  - embaixo, o estado e o prazo num formato só (`textoPrazoApp`).
- **Meu dia**: cabeçalho baixo; a barra de progresso só aparece quando há o que contar e conta as OS em
  andamento e concluídas; o ícone de detalhes abre, na própria linha, o que fazer, o local, o contato e os
  equipamentos.
- **Localização**: um ícone no topo; o detalhe fica em Perfil › Localização; a faixa só volta com problema.
- **Telas internas** (OS, equipamento):
  - barra fina fixa no lugar do cabeçalho: voltar à esquerda, chat à direita, "Tipo · OS-0000" no meio ao
    rolar, sincronização em ícone; a marca só nas telas da barra de baixo;
  - o "Meu dia" da barra de baixo volta à lista, que reabre na mesma rolagem;
  - o gesto de voltar segue o histórico do app;
  - sair com texto digitado e não gravado pergunta antes.
- **Topo da OS**: Rota antes de iniciar e em andamento; Detalhes é um ícone; "O que fazer" aparece inteiro.
- **Lista de equipamentos**: pendentes em cima, concluídos e não atendidos no fim; a barra com o número
  ("2 de 3").
- **Rodapé da OS**: a câmera rápida fica no rodapé (não cobre linhas); "Próximo equipamento" só na aba
  Equipamentos; o fim da tela desce até acima do rodapé medido (`--tec-rodape`) e da barra de baixo.
- **Equipamento**: a contagem ("N de M", "Faltam N") vem de uma função só (`contagemDoEquipamento`); o QR sem
  "QR QR-"; "Legenda" discreta, centrada sob a foto.

## Equipamento (PR D)

- **Topo** sem cartão:
  - o nome em até 2 linhas, sem travessão;
  - embaixo, a TAG em negrito, o ambiente, o tipo e o QR, cada um no seu espaço (sem "·");
  - a garantia e "No aparelho, sem envio" em texto colorido;
  - a barra de progresso (é estado) e a comissão em texto ("Comissão R$ 15,00 Prevista"), sem pílula.
- **Etapas** (Antes, Checklist e medições, Depois): abas sublinhadas, como as da OS. A etapa feita ganha o ponto
  verde (com o nome acessível "feita"), sem o ícone de visto.
- **Seções**: "Fotos antes", "Fotos depois", "Checklist" e "Observação do equipamento" em texto, sem ícone de
  enfeite e sem caixa alta; a contagem de fotos em texto, sem pílula.
- **Checklist**: uma caixa, um item por linha. Com "ver o que falta" aberto, o item que falta ganha o fundo do
  estado "atrasada". A medição fica sem o ícone de régua. Sem checklist: "Sem checklist para este tipo".
  - Leva de campo 05/12 (T2): sem o verde chapado. "Tudo normal" é um botão neutro (borda, fundo branco); OK,
    Atenção e N/A são uma barra dividida e o escolhido fica em neutro (borda escura, fundo cinza claro). O estado
    vai numa etiqueta discreta em texto, à direita do item, no tom do estado (`etiquetaDaResposta`).
  - P-15 (decisão do Edione, 08/12; substitui o hotfix de 06/12, que tinha voltado com o verde chapado): o escolhido é
    sólido, com letra branca e o check. OK (e o Normal da Situação) em cinza escuro (`ink`); só Atenção (âmbar) e Parado
    (vermelho) com cor; N/A no cinza do previsto. As cores ficam em `components/tecnico/escolha.ts`.
  - Item 9 da 2ª rodada (A22): o "OK" não se repete na etiqueta (já está no botão escolhido); Atenção e N/A
    continuam com a etiqueta. Tocar de novo no botão escolhido desmarca (OK, Atenção e N/A); apagar o número da
    medição limpa o valor. "Tudo normal" mostra a faixa escura do Desfazer ("2 itens OK, situação Normal"),
    a mesma do desvincular (`FaixaDesfazer`).
- **Fora da faixa**: "Atenção" e a faixa esperada em texto, sem ícone de enfeite e sem "·"; a foto e a
  observação continuam a um toque.
- **Rodapé**:
  - incompleto: "Faltam 3" e, embaixo, "Ver o que falta" (sem travessão);
  - completo: o próximo equipamento e "2 de 3" lado a lado, ou "Último equipamento".
- Não muda:
  - o "Tudo normal";
  - os botões OK, Atenção e N/A (botão pode ter ícone);
  - a lista do que falta (é aviso de bloqueio, a frase fica);
  - a câmera em sequência;
  - o offline e a fila de envio;
  - a comissão ao vivo.

## Situação do equipamento (ponta solta do R4)

- No fim da aba Checklist e, na vistoria, também na aba Fotos: o rótulo "Situação", a barra dividida
  "Normal / Atenção / Parado" (a mesma dos botões OK / Atenção / N/A).
- Um vocabulário só: as mesmas palavras do relatório e do escritório (`ROTULO_SITUACAO`), que combinam com o
  OK / Atenção do checklist. O valor gravado continua FUNCIONANDO / COM_RESTRICAO / PARADO.
- Sem escolha, a sugestão pelo checklist fica no botão dela com "Sugestão" embaixo, em cinza (sem borda tracejada,
  sem frase). Tocar na escolhida desmarca e a sugestão volta. "Parado" nunca é sugerido.
- Não aparece no equipamento marcado como não atendido.
- Item 9 da 2ª rodada (A22+A33), por empresa (`Configuracao.app_situacao_equipamento`, `lib/tecnico/regras-situacao.ts`):
  - obrigatória (padrão de fábrica): asterisco vermelho no rótulo "Situação" e conta como um item no "Faltam N"
    ("Situação" no ver o que falta); "Tudo normal" com o checklist sem Atenção já escolhe Normal;
  - opcional: como antes (não entra no "Faltam N"); desligada: a seção some.
- Em Atenção ou Parado abre, embaixo da barra, "O que está acontecendo" (obrigatório, asterisco; texto, Ditar ou
  áudio; o campo começa com 2 linhas e cresce com o texto, sem alça) e, embaixo, as miniaturas e o botão
  "Foto do problema" (a mesma câmera do equipamento). Em Normal a caixa some (o texto gravado fica guardado). O que
  já estava gravado sem situação continua à vista.
- P-10 (g3-11, aprovada 08/12): uma caixa de texto só. Em Atenção ou Parado, só "O que está acontecendo" (a
  "Observação (opcional)" sai); em Normal ou sem situação, só a observação. Com a observação já escrita e o "O que está
  acontecendo" vazio, a caixa única traz a observação e grava nela (ela já conta como a descrição). Quem já escreveu nas
  duas vê as duas. Regra: `caixasDeTexto`.
- Foto do problema opcional: no Concluir/Próximo, um lembrete só por equipamento, "Sem foto do problema. Tirar
  agora?" (Tirar foto / Seguir sem foto). Obrigatória pela empresa: o botão diz "Foto do problema (pedida)" e entra no
  "Faltam N", sem lembrete.
- Normal escolhido com item em Atenção (ou medição fora) no checklist: uma linha curta embaixo da barra, "Checklist com
  Atenção", em texto no tom de atenção (sem caixa, sem ícone). Não trava nada.
- Regras: `lib/tecnico/situacao-equipamento.ts`; tela: `components/tecnico/situacao-equipamento.tsx`.

## Acompanhado por e orçamento no Concluir (item 4, 2ª rodada)

- **Acompanhado por**: o rótulo e, num cartão, a pessoa sugerida (nome em destaque; a função e a origem, "Última
  visita 29/11" ou "Contato do cliente", em cinza). Embaixo, a barra dividida (`BARRA_DIVIDIDA`) Confirmar / Trocar.
  Confirmado: "Confirmado" em verde ao lado do nome e só o Trocar. Trocar abre Nome e Função (com Cancelar).
- Nada se grava sem o toque em Confirmar ou sem digitar: a sugestão sozinha não vai na conclusão. O nome confirmado
  já vem no campo de nome da confirmação do cliente (assinatura).
- **Precisa de orçamento**: vem marcado quando algum equipamento atendido ficou em Atenção ou Parado, com
  "Sugestão" e a contagem ("1 em Atenção", "2 Parados") em cinza embaixo. Desmarcado pelo técnico, não volta sozinho.
- As duas sugestões são do tipo de OS (Cadastros › Tipos de OS › App do técnico); desligadas, o Concluir fica como era.
- Regras: `lib/tecnico/acompanhante.ts`, `lib/tecnico/orcamento-situacao.ts`; tela:
  `components/tecnico/acompanhante-concluir.tsx` e `components/tecnico/precisa-orcamento.tsx`.

## Fotos mínimas por equipamento (item 16, 2ª rodada)

- O tipo de OS diz quantas fotos de antes e de depois cada equipamento atendido precisa (padrão de fábrica 1 e 1; 0
  desliga). Só no tipo com antes e depois (a vistoria não tem).
- **Contador** (P-18, aprovada 08/12; antes, abaixo do mínimo o equipamento não contava e o técnico via "0 de 5"): o
  "N de M" da aba e o do bloco contam o atendido e completo mesmo abaixo do mínimo; embaixo do contador, em texto escuro,
  "Sem as fotos mínimas: Sala 102 e Sala 103". O chip não vira "Feito": o rótulo é o que falta ("Sem foto de antes").
  A trava do Concluir não muda.
- **Próximo do equipamento**: abaixo do mínimo, abre a folha "Faltam fotos" com a contagem ("2 salas"), o (i) com o
  porquê e os cartões das salas sem foto (os mesmos da lista da OS), com o que falta embaixo. A sala aberta leva às
  fotos dela; as outras abrem o equipamento. Embaixo, "Seguir sem foto" (neutro).
- **Concluir**: antes do resumo, "Faltam fotos" com o (i) e os mesmos cartões. "Concluir mesmo assim" (neutro) só para
  quem tem OS › Concluir sem as fotos mínimas; sem ela, "Sem permissão para concluir sem as fotos" com o (i). Depois
  de "Concluir mesmo assim", uma linha "Sem as fotos mínimas: Sala 102 e Sala 103" com "Ver".
- Sem frase no meio da tela; sem cor de alerta (é aviso, não falha): texto escuro.
- Regras: `lib/tecnico/fotos-minimas.ts`; servidor: `lib/execucao/fotos-minimas.ts`; tela:
  `components/tecnico/fotos-minimas.tsx`.

## Concluir no menu e "Faltam N" (item 14, D3, 2ª rodada)

- **"Concluir atividade" é o último item do "Mais ações" (⋯)** da OS, depois de Pausar, Precisa de orçamento e
  Despesa. Aparece quando o botão principal é outro (Próximo, ou nenhum nas abas Materiais, Fotos e Extras); não
  aparece pausada, encerrada como não concluída nem só para leitura.
- **Com equipamento a fazer** (a regra do Próximo: nem atendido e completo, nem marcado como não atendido), o toque abre
  antes a folha "Faltam N" ("Falta 1"): a linha "Ficam como não atendidos" com o (i), os cartões por bloco da lista da
  OS com o chip, cada um um atalho para o equipamento, e embaixo "Seguir para concluir" e "Voltar" (neutros). Seguir
  abre o Concluir de sempre.
- **Sem a folha**: sem pendência, OS dispensada de equipamento, e quando o Concluir já trava (a trava lista o que falta).
- **Ordem com as fotos mínimas**: primeiro "Faltam N" (os que ficariam sem atender), depois, dentro do Concluir,
  "Faltam fotos" (os atendidos abaixo do mínimo). As duas listas nunca têm o mesmo equipamento.
- Chip: "Feito" só no atendido e completo; o intocado é "A fazer" mesmo sem checklist.
- Regras: `lib/tecnico/faltam-ao-concluir.ts`; tela: `components/tecnico/faltam-ao-concluir.tsx`.

## Tipo do equipamento no cadastro em campo (A16, item 8, 2ª rodada)

- **Sem dúvida, sem pergunta**: o campo "Tipo de equipamento" já vem preenchido e, embaixo, em cinza, de onde veio:
  "Modelo já cadastrado na empresa", "Corrigido antes neste modelo", "Lido da etiqueta" ou "Pela foto do aparelho".
- **Na dúvida**: o campo fica vazio ("Escolha…") e, embaixo, 2 a 3 botões de sugestão numa barra dividida (a mesma da
  Situação), com o nome do tipo; um toque escolhe e a barra sai. Sem borda tracejada e sem frase.
- **Lista**: os tipos pelo uso da empresa (mais equipamentos primeiro); os sem uso no fim, na ordem de sempre.
- A explicação (quando vem preenchido, a dúvida, a correção que ensina) fica no (i) ao lado do rótulo.
- "Lendo a foto" em cinza, com o ícone girando, enquanto a foto do aparelho é lida.
- Empresa que desliga (ou retrato antigo): o campo como era, sem sugestão e sem o (i).
- Regras: `lib/tecnico/tipo-sugestao.ts`; servidor: `lib/execucao/tipo-sugestao-server.ts`; tela:
  `components/tecnico/cadastro-equipamento.tsx`.

## Etiqueta sem sinal (A23, item 10, 2ª rodada)

- **Sem sinal não é erro**: embaixo da foto da etiqueta, em cinza (`text-ink-muted`), com o ícone de sem sinal,
  "Sem sinal: a etiqueta será lida quando o sinal voltar." Uma linha, sem vermelho e sem parágrafo.
- **Ler de novo**: botão de texto (`text-primary-700`, ícone de girar) ao lado do aviso; lê a MESMA foto, que fica no
  aparelho. Aparece quando não leu (sem sinal ou "Não deu para ler a etiqueta: digite os dados.").
- **O sinal voltou**: a foto é lida sozinha; o que veio entra só nos campos vazios e fica "Lido da etiqueta: confira
  os campos." em verde, como na leitura com sinal.
- **Salvar não espera**: o botão Salvar não trava na leitura. Lida depois, ela preenche só o que ficou vazio (nunca
  troca o digitado nem o tipo) e o técnico vê "Etiqueta lida: marca e modelo de Sala 201." (toast).
- **Tipo sem leitura**: com a etiqueta fotografada e não lida, a barra de sugestões do A16 mostra 4 botões (os tipos
  mais usados da empresa), em vez de 3, em 2 × 2 (em 4 colunas, "Condensadora" não cabe a 390 px). Com A16
  desligado, o campo como era.
- No leitor ("Ler etiqueta ou QR"): sem sinal, o título continua o do leitor (não "Etiqueta não lida"), o aviso em
  cinza, "Cadastrar este equipamento" (leva a foto para o cadastro, onde é lida quando o sinal voltar), "Ler de novo"
  e Cancelar. Com o leitor aberto, a foto também é lida sozinha quando o sinal volta.
- Regras: `lib/tecnico/etiqueta-sem-sinal.ts`; no aparelho: `lib/tecnico/offline/etiqueta-guardada.ts`; servidor:
  `lib/execucao/etiqueta-campo.ts`; tela: `components/tecnico/cadastro-equipamento.tsx` e
  `components/tecnico/leitor-etiqueta.tsx`.

## Ficha do equipamento (item 7, 2ª rodada)

- Abre pelo nome (a sala) no topo do equipamento, em **tela cheia** (`TelaInterna`), com o voltar "o equipamento".
  Tudo vem do aparelho (o retrato da OS do dia): abre sem sinal.
- De cima para baixo, sem frase explicativa no meio:
  - **Foto do cadastro** (4:3, cantos do card). Sem foto: o ícone e "Sem foto no cadastro", em cinza, num card de
    borda contínua; com "Permitir cadastrar equipamento em campo", o botão "Adicionar foto" (só pela câmera). A foto
    tirada aparece na hora, com "No aparelho, sem envio" embaixo até subir.
  - **Sala** em letra grande e, embaixo, a mesma linha da lista (bloco, tipo, marca e o QR; sem QR, a TAG).
  - **Selos** em texto, sem pílula: a garantia (as cores de sempre), "PMOC até 31/12/2027" e "Idade 8 anos" em
    texto escuro (a cor é só do estado).
  - **Pendências abertas** (a contagem ao lado do título): "Parado" em vermelho, "Atenção" em âmbar, o resto em texto
    normal; a data à direita.
  - **Últimos atendimentos**: os 3 últimos, com o mesmo cartão da ficha pelo QR (`LinhaAtendimento`).
  - **Últimas medições** e **Peças trocadas** (o valor só com "Esconder valores" desligado).
  - **Unidade externa**: o resumo e, embaixo, cada campo; o que falta, "falta" em cinza claro.
  - **Dados técnicos**: rótulo à esquerda, valor à direita; o campo vazio como "falta" em cinza claro. Série que
    falta: "Ler etiqueta" (o leitor único) embaixo.
- **Rodapé fixo** (`BARRA_DIVIDIDA`): Corrigir (a conversa da OS com a mensagem já começada), Unidade externa (só
  quando o aparelho conhece a condensadora) e QR (o QR grande, desenhado no aparelho; sem QR, "TAG" e a TAG grande).
  O código do QR e a TAG nunca quebram a linha.
- Regras: `lib/tecnico/ficha-equipamento.ts`; servidor: `lib/execucao/ficha-equipamento.ts` e
  `lib/execucao/foto-cadastro-campo.ts`; tela: `components/tecnico/ficha-equipamento.tsx`.

## Corrigir o equipamento pela ficha (A24, item 11, 2ª rodada)

- O **Corrigir** do rodapé da ficha abre a folha "Corrigir o cadastro" (com a OS aberta para gravar). Campos, um
  embaixo do outro, já preenchidos com o cadastro: Tipo (a lista pelo uso da empresa), Sala e Setor (lado a lado,
  sugerindo o que a unidade já tem), Marca e Modelo (lado a lado), Capacidade (número + BTU/h, TR, HP ou kW, gravada em texto
  como o cadastro: "12000 BTU/h") e Nº de série. Unidade, PMOC, contrato, QR e fotos não aparecem (a foto do cadastro
  vazio continua no "Adicionar foto" da ficha).
- Embaixo: "Outro dado: escrever ao escritório" (link, leva à conversa da OS com a mensagem já começada) e o botão
  principal, apagado enquanto nada mudou: **Salvar correção** (CONFERENCIA) ou **Enviar sugestão** (SUGERE).
- O que o modo da empresa faz fica no (i) do topo da folha; nenhuma frase na tela.
- **Mesmo modelo cadastrado como outro tipo**: uma linha em cinza embaixo do Tipo ("Mesmo modelo já cadastrado como
  Cassete (2)."), só quando o tipo, a marca ou o modelo mudam. Sem cor de erro, sem ícone, nunca trava o botão.
- Depois de salvar, a ficha mostra na hora (sem sinal também), em cinza embaixo da linha da sala: "Corrigido neste
  aparelho: Tipo, Sala" (CONFERENCIA, já com os dados novos) ou "Correção sugerida, aguardando o escritório" (SUGERE;
  o cadastro fica como estava, e a linha continua enquanto o escritório não conferir).
- Empresa com a correção desligada (NAO): o Corrigir não aparece. OS concluída ou retrato antigo: o Corrigir é a
  conversa, como antes.
- O modelo é o do escritório (#461): operação `corrigirEquipamento` e `lib/equipamento/alteracoes-campo*`; o escritório
  confere em Equipamentos › Conferir cadastro. Regras do aparelho: `lib/tecnico/corrigir-equipamento.ts`; tela:
  `components/tecnico/corrigir-equipamento.tsx`. Prints: `docs/prints/app-corrigir-equipamento/`.
- Na tela, vale o modo de quando o técnico salvou (a gravação leva `correcaoNaTela`, o mesmo da unidade externa):
  a mesma correção mostra os campos da folha e os da unidade externa, numa aplicação só (`lib/tecnico/offline/estado`).

## Unidade externa depois do cadastro (item 12, 2ª rodada, A30+A31)

- Entra pelo "⋯" do equipamento: **Unidade externa** na evaporadora, **Ligar evaporadoras** na condensadora. Abre em
  **tela cheia** (`TelaInterna`, voltar "o equipamento"), com a OS aberta para gravar.
- Duas permissões, cada parte com a sua:
  - **Ligar, desligar e fotos**: "Equipamentos › Editar" (a mesma da ligação no escritório) e "Permitir cadastrar
    equipamento em campo". Sem elas, a tela não mostra Ligada a, Sugestão, Escolher nem as fotos.
  - **Dados da unidade externa**: seguem "O técnico corrige dados do equipamento" (#461), como os outros campos do
    cadastro. "Sim, com conferência do escritório": grava na hora e o escritório confere. "Só sugere": o botão vira
    **Sugerir**, o cadastro não muda e aparece o cartão com a pílula **Sugestão** (a mesma do escritório), "A conferir"
    e o que foi sugerido. "Não": a seção some.
- Evaporadora, de cima para baixo:
  - **Ligada a**: o card da condensadora (a sala em negrito, a linha da lista embaixo) com Trocar e Desligar. O
    Desligar mostra a faixa "Unidade externa desligada · Desfazer" (a mesma do desvincular).
  - **Sugestão**: um card-botão com a sala, o motivo em letra pequena ("Mesma série da etiqueta", "Mesma sala"...)
    e "Ligar" à direita. Nunca liga sozinha.
  - "Ler etiqueta da condensadora" (o leitor do cadastro, com "Ler de novo") e "Escolher condensadora cadastrada" (a
    lista, com busca a partir de 6). Sem sinal, a mesma frase do cadastro: "Sem sinal: a etiqueta será lida quando o
    sinal voltar."; a leitura sai sozinha quando o sinal volta e, se a tela fechar antes, a etiqueta fica guardada.
  - Sem ligação: **Dados da unidade externa** (marca, modelo, série, capacidade + unidade, fluido, tensão e o Local
    com as opções rápidas em pílulas; a escolhida em cinza escuro) e Salvar, apagado enquanto nada mudou.
  - **Fotos da unidade externa** "N de 5": miniaturas e "Foto da unidade externa" (só pela câmera). A foto ainda no
    aparelho tem "no aparelho" e o X; a que já subiu não sai pelo app.
- Condensadora: o card dela; **Ligadas** (cada uma com Desligar); **Sugeridas** com "Ligar as N sugeridas";
  **Evaporadoras desta unidade** com caixa de marcar e "Ligar (N)"; as fotos.
- As opções do Local são da empresa (`configuracoes.app_locais_externa`; nulo = Telhado, Fachada, Sacada, Casa de
  máquinas, Área técnica; lista vazia = só o campo). O cadastro em campo usa o mesmo bloco de campos
  (`CamposDaExterna`); na condensadora, o cadastro ganha Fluido e Tensão.
- A ficha mostra capacidade, fluido e tensão da externa só quando preenchidos, e as fotos da unidade externa.
- Regras: `lib/tecnico/unidade-externa.ts`; servidor: `lib/execucao/unidade-externa-campo.ts`; telas:
  `components/tecnico/unidade-externa.tsx` e `components/tecnico/campos-externa.tsx`.

## Continuidade entre equipes (A26 no app, item 15, 2ª rodada)

- **Atendimento anterior**: um card na OS, logo abaixo da faixa da OS. Primeira linha: "Atendimento anterior" e a
  data ("05/12") à direita; embaixo, quem fez em cinza e o recado (senão o resumo) em até 2 linhas. Sem frase: o
  resto fica no detalhe, que abre no toque (folha com Atividade, Quem fez, Resumo e o Recado com quem e quando).
  Só aparece com atividade anterior na OS ou com o recado da visita anterior desta mesma atividade.
- **Falar com quem atendeu**: botão secundário no detalhe; abre a conversa da OS (o chat de sempre). Conversa só para
  leitura: "Ver conversa da OS". Conversa da OS desligada na empresa: sem botão.
- **Selo** do equipamento já feito em outra atividade da OS: texto cinza embaixo da linha do equipamento, sem
  pílula: "Feito em 05/12 por Equipe B" (em aberto: "Em aberto com Ana"). Aparece na lista da OS, no "Da lista" e
  no QR.
- **Atender de novo (refazer)**: incluir o já feito pede confirmação com o selo de cada um; no QR, o botão principal
  troca "Incluir e abrir" por "Atender de novo (refazer)". O vínculo recusado pelo servidor vira um card vermelho
  (o das gravações recusadas) com o porquê e a barra dividida "Atender de novo (refazer)" / "Deixar de fora". Nada trava sem
  dizer por quê.
- **Recado para a próxima equipe**: campo opcional (até 1000 caracteres, com Ditar e a contagem só perto do fim) no
  "Encerrar a visita" do impedimento e no Concluir quando fica equipamento não atendido. Vai pela fila, sem sinal.
- Regras: `lib/tecnico/continuidade.ts`; servidor: `lib/os/continuidade-server.ts` (PR #455); tela:
  `components/tecnico/continuidade.tsx`.

## Câmera do equipamento: antes e depois automático (A1)

- Vale para o tipo de OS com "Antes e depois automático" (o padrão de fábrica). "Em abas" (Antes › Checklist ›
  Depois, cada aba com a sua câmera) e a vistoria (Fotos › Checklist) continuam como na seção Equipamento.
- **Etapas**: Fotos › Checklist e medições. A etapa Fotos ganha o ponto quando tem foto antes E depois.
- **Uma câmera só**, no rodapé, ao lado do Concluir: o ícone da câmera e, embaixo, o grupo que recebe a foto
  ("Antes" ou "Depois"). O técnico não escolhe aba. Não há câmera dentro dos grupos.
  - Vai para Antes: equipamento aberto sem foto nenhuma e "Iniciar limpeza" não tocado.
  - Vai para Depois: depois de "Iniciar limpeza", ou ao voltar ao equipamento que já tinha foto.
- **Grupos**: "Antes" e "Depois", um embaixo do outro, cada um com a contagem em texto ao lado do nome (sem
  pílula). Grupo vazio: "Sem fotos", em cinza, sem borda tracejada e sem frase de instrução.
- **Iniciar limpeza**: o botão principal da aba Fotos (no lugar do "Continuar") enquanto a câmera está em Antes.
  Grava na fila (funciona sem sinal) e segue para o Checklist. Depois do toque, a aba mostra "Limpeza iniciada
  14:05" em texto cinza.
- **Corrigir o grupo**:
  - arrastando a foto de um grupo para o outro (mouse: arrasta direto; toque: segura um instante e arrasta). A foto
    segue o dedo e o grupo de destino ganha o fundo e o contorno da cor principal;
  - sem arrastar (acessível): tocar na foto abre a folha com a foto e "Mover para Depois" (ou "Mover para Antes").
  - Só quem tirou a foto muda o grupo dela (a mesma regra de excluir, N8). Atividade encerrada: só leitura.
- Regras: `lib/tecnico/camera-antes-depois.ts`; grupos e arrasto: `components/tecnico/fotos-antes-depois.tsx`;
  servidor: `lib/execucao/antes-depois.ts`.

## Despesas (PR D)

- Uma caixa, uma linha por despesa:
  - a categoria e o valor;
  - embaixo, a data, a OS (em negrito), como pagou e a descrição, cada um no seu espaço (sem "·");
  - o estado com o ponto e o rótulo (`PontoEstado`):

  | Situação | Tom | Rótulo |
  |---|---|---|
  | Pendente / no aparelho | andamento (âmbar) | Aguardando aprovação / No aparelho |
  | Aprovada, Reembolsada | concluída (verde) | Aprovada / Reembolsada |
  | Recusada, envio recusado | atrasada (vermelho) | Recusada / Não enviada |

- "Correção no aparelho" é um rótulo ao lado do estado. O motivo da recusa e os erros de envio continuam como
  frase (são erro).
- Corrigir e Excluir numa barra só, dividida (`BARRA_DIVIDIDA`), com toque de 44 px.
- Recusada (P-23): embaixo do motivo, a mesma barra dividida com "Corrigir e reenviar" e "Falar com o escritório".
  - "Corrigir e reenviar" abre o mesmo formulário, preenchido, com o título "Corrigir e reenviar" e o motivo da
    recusa no alto. O botão é "Reenviar" e só acende depois de mudar alguma coisa.
  - Reenviada, a linha volta a "Aguardando aprovação". "Reenvio no aparelho" é um rótulo ao lado do estado, como
    "Correção no aparelho".
  - Só leitura (lançamento desligado): fica só o link "Falar com o escritório".

## Chat (PR D)

- **Lista de conversas**: as não lidas em número negrito na cor do acento, sem pílula; a linha inteira é o toque,
  sem a seta. A barra inferior continua com o selo.
- **Aviso sem sinal**: a frase fica (é bloqueio); o ícone de enfeite sai.
- **Conversa aberta (PR E, decidido: app e web)**: os balões, a etiqueta da OS e o seletor de OS são o mesmo
  componente da tela Conversas do escritório (`components/chat/`), então a mudança vale nas duas telas:
  - balão: o nome em destaque e, ao lado, em cinza, de onde escreveu ("Ana Souza escritório", "Bruna Líder
    encarregado", "Carlos Visita técnica"), sem "·";
  - etiqueta da OS: substituída pelo título do trecho (A28, pedido do dono no campo, por cima da regra 6): o dia, o
    número e o local numa linha só, preso no topo ao rolar ("Hoje · OS-4475 · Henrique Santillo");
  - seletor de OS: chips em duas linhas (A29, pedido do dono): "OS-4477 · Colégio Militar" e, menor, "Higienização ·
    Conselho…"; o selo embaixo diz o estado real da OS escolhida (D2). Detalhes em `docs/chat-os-estado-trecho.md`.
  - A lista de comentários da OS (`components/tecnico/comentarios.tsx`) não mudou: o papel vem de `NOME_PAPEL`
    e ali continua com `ROTULO_PAPEL`.

## Barra de baixo (PR E)

Referência: a barra do WhatsApp no iPhone. O vidro de verdade (refração) não existe no navegador; o alvo é o
desfoque, a transparência e a bolha que desliza.

- **Cápsula flutuante**, não mais a faixa colada na borda:
  - arredondada, centrada, com largura máxima (`max-w-md`);
  - margem dos lados (10 px) e do rodapé (8 px + a área do gesto de início, `env(safe-area-inset-bottom)`);
  - fundo branco a 85% com desfoque e saturação do que passa por trás (`backdrop-filter` e
    `-webkit-backdrop-filter`); sem suporte ao desfoque, branco sólido;
  - borda fina clara e sombra suave.
- **Bolha do ativo**: uma só, cinza translúcido, atrás do ícone e do rótulo. Ela desliza de um item para o outro
  com uma mola curta (280 ms, passa um pouco e volta) e o item dá um leve aperto ao toque. Com "reduzir movimento"
  no aparelho, a bolha só troca de lugar, sem deslizar nem apertar.
- **Cores**: ícone e rótulo do ativo no acento; os outros em cinza.
- **Não lidas do Chat**: a pílula no canto do ícone, com um anel branco que a separa do vidro.
- **Toque e rótulos**: cada item tem 52 px de altura (alvo de 44 px garantido). O rótulo nunca corta: 11 px com
  quatro itens; com cinco (Desempenho), 10,5 px, letras um pouco mais juntas e a borda interna menor, e
  "Desempenho" cabe em 360 px.
- **O conteúdo rola por baixo**: a lista passa por trás da cápsula, e o fim da página tem o espaço da barra
  (`main` com `--tec-barra` + 1 rem), para a última linha não ficar escondida.
- **Barras de ação da OS e do equipamento** ("Próximo equipamento", "Faltam 3"): os botões ficam logo acima da
  cápsula, e o fundo da barra desce até a borda por trás dela (`RODAPE_SOBRE_A_BARRA`), sem a faixa por onde a
  lista apareceria cortada. A câmera flutua acima dos botões (`ACIMA_DA_BARRA` + 5,25 rem).
- **Teclado aberto**: a barra some, como antes (`--tec-barra` vai a 0).
- `--tec-barra` mede o envoltório inteiro (cápsula + margens). Tudo o que fica "acima da barra" usa essa medida.

## Trava do checklist do veículo (PR D)

- **Topo** sem cartão e sem a frase "Antes de começar o dia…":
  - o rótulo "Checklist do veículo";
  - a placa (mono, negrito) e o modelo lado a lado;
  - a data ("Sexta, 04/12").
- **Grupos** (Pneus, Motor…): o nome como rótulo, sem caixa alta e sem a faixa cinza. Isso vale só no app
  (`ItensChecklist grupoApp`); a tela do escritório fica como está.
- Continuam como estão, sem decisão ainda:
  - "Hoje não vou usar o veículo";
  - a correção do checklist de hoje (D13), com as frases dela;
  - a troca do "não vou usar".

## Lista, Próximo e estados (A18, varredura visual)

Substitui o que acima diz o contrário.

- **Equipamento na lista, no topo do equipamento e no Próximo** (`linhaDoEquipamento`,
  `lib/tecnico/equipamento-na-lista.ts`; `PartesDoEquipamento` em `components/tecnico/os-moldura.tsx`):
  - a sala em letra grande;
  - embaixo: bloco · tipo com a capacidade · marca, e a TAG em negrito. O tipo não se repete;
  - o nome próprio do equipamento só aparece quando diz mais que a sala e o tipo (ex.: "Split Sala 1");
  - sem travessão (a capacidade vem depois do tipo, com espaço).
- **Ordem**: a do relatório (`ordemDosEquipamentos`, `lib/relatorio-os/resumo-equipamentos.ts`): bloco, sala,
  nome. Os sem bloco vão para o fim. Com dois blocos ou mais, a lista se agrupa por bloco (rótulo do grupo; o
  bloco sai da linha); o grupo sem bloco é "Sem setor", como na lista da unidade.
- **Botão do rodapé** (equipamento e OS): um só, na largura toda, plano (sem sombra), sem seta, sem travessão e
  sem reticências:
  - completo: "Próximo" e "2 de 7" numa linha; embaixo, a sala do próximo em letra grande e a linha dele;
  - no último: "Concluir atividade" (abre a conclusão na OS); se ficou um pulado para trás, "Concluir
    equipamento".
  - A câmera e o ⋯ ficam na barra fina de cima (`AcoesDaBarraOs`), não flutuam sobre a tela.
- **Estados** (`estadoDaLinha`, `PontoEstado`):

  | Estado | Ponto | Rótulo |
  |---|---|---|
  | Em andamento (cronômetro correndo) | verde, pulsando (`.ponto-pulsando`; parado com "reduzir movimento"). O mesmo ponto aparece no escritório e no portal (A19), por isso a cor fica como está; o azul do g2-10 virou pedido | Em andamento |
  | Pausada | cinza | Pausada (o motivo e há quanto tempo ficam na faixa: "Pausada há 26 min · motivo") |
  | Não concluída (visita encerrada sem concluir) | cinza | Não concluída (a faixa: "Não concluída: motivo. Aguardando reagendamento.") |
  | No local | cinza | No local |
  | Prazo (vence hoje, atrasada) | — | o prazo em âmbar ou vermelho, em texto (`textoPrazoApp`) |

  Âmbar só para prazo e para "Atenção" do checklist. Aviso sem perigo fica neutro (fundo cinza claro, texto
  escuro); falha (erro, recusa, bloqueio) fica vermelha.
- **Cor do tipo de OS**: uma barra fina à esquerda (`BarraTipo`, `components/tecnico/identidade-os.tsx`), no
  lugar do ponto. Sem cor no cadastro, sem barra. P-14: a cor nunca é verde, vermelha nem âmbar (são do estado):
  paleta em `lib/os/cor-tipo-os.ts` (Azul, Petróleo, Marinho, Roxo, Fúcsia, Rosa, Cinza); o tipo antigo numa dessas
  cores aparece na cor do de-para (verde → Petróleo, verde-água → Marinho, vermelho → Rosa, âmbar → Fúcsia).
- **Varredura** em todas as telas do app:
  - nada de pílula: contagens e situações em texto ou com o ponto;
  - nada de seta em texto ("→", "›") nem de ícone de seta em botão de ação. A seta de voltar e o chevron das
    linhas de navegação ficam (são o caminho, não enfeite);
  - frase explicativa no meio da tela vai para o (i) (`Dica`, `components/ui/dica.tsx`);
  - o que já está dito no topo não se repete na linha.

## Onde está

- Regras puras: `lib/tecnico/linha-os.ts`
  - `dataCurtaBR`, `dataCurtaDaChave`, `contadorDoDia`, `estadoDaLinha`, `semTravessao`, `textoEquipamentos`
  - testes em `tests/unit/linha-os.test.ts`
- Ponto de estado: `PontoEstado`, `BARRA_TOM`, `TEXTO_TOM` em `components/tecnico/estado-linha.tsx` (uma
  definição só, usada pelo Meu dia e pela Agenda)
- Equipamento em lista (item 17): `CartaoEquipamento`, `ChipEstado`, `ListaPorBloco` e `SeletorEquipamento` em
  `components/tecnico/cartao-equipamento.tsx` (a OS, o Concluir, a conferência das fotos e qualquer tela que
  escolha um equipamento); o estado em `lib/tecnico/estado-do-equipamento.ts`
- Linha da OS: `LinhaOs` em `components/tecnico/meu-dia.tsx` (Meu dia e Agenda)
- Topo e ações da OS: `TopoOs` em `components/tecnico/os-moldura.tsx`
- Lista de equipamentos: `components/tecnico/execucao.tsx` (`situacao` dá o rótulo e o tom)
- Ícone de ação: `ACAO_ICONE` em `components/tecnico/rota.tsx`
- Barra de atalhos: `BARRA_ATALHOS` / `ATALHO_DIA` em `components/tecnico/atalho-dia.ts`
- Grade e tipografia: `components/tecnico/grade.tsx`
- Barra de ações dividida: `BARRA_DIVIDIDA` em `components/tecnico/grade.tsx` (topo da OS, "Ler QR / Da lista",
  Corrigir / Excluir da despesa)
- Equipamento: `components/tecnico/equipamento.tsx`; Despesas: `components/tecnico/despesas.tsx`; Chat:
  `components/tecnico/chat.tsx`; Trava: `components/tecnico/porteiro.tsx`
- Barra de baixo: a casca em `components/tecnico/app-tecnico.tsx` (`data-barra-app`, `data-capsula-barra`,
  `data-bolha-barra`) e o vidro, a mola e o "reduzir movimento" em `app/globals.css` (`.barra-app*`); testes em
  `tests/unit/barra-capsula-ui.test.ts`
- Rodapé fixo sobre a barra: `ACIMA_DA_BARRA` e `RODAPE_SOBRE_A_BARRA` em `components/tecnico/os-moldura.tsx`

## Tela da OS e Concluir (varredura g2)

Substitui o que acima diz o contrário.

- **Atendido com pendência** (feito, mas falta item ou foto mínima): o chip diz o que falta, em neutro
  (`CHIP_PENDENTE`: fundo cinza claro, texto escuro), não "Em andamento". Ex.: "Falta 1", "Sem foto de antes e
  de depois". A regra do que conta como concluído não muda: o "N de M" continua contando só o completo, e embaixo
  aparece "1 atendido com pendência". O "Próximo equipamento" da OS aponta para o primeiro não atendido; o
  atendido com pendência fica para a trava do Concluir.
- **Próximo da OS**: sem a posição ("1 de 5"), com as mesmas partes do cartão da lista (nome, sala, TAG).
- **Topo**: o número de equipamentos fica só na aba; "O que fazer" igual ao título não se repete; o (i) não repete
  "O que fazer" nem "Atividade"; código (nº da OS, QR, TAG) sem `tabular-nums`.
- **Abas**: um cabeçalho de seção só (`CabecalhoSecao`, `components/tecnico/abas-os.tsx`): título, contagem e o
  (i) à direita, sem ícone. Foto e material sem equipamento: "Geral da OS"; a seção das fotos: "Fotos gerais".
  O rótulo do equipamento é um só (`rotuloCurtoEquipamento`): "Split Sala 101 · VR-01".
- **Menu ⋯**: lista simples (`LISTA_MENU_OS`), sem cartão por item. Com um item só (a despesa), não há ⋯: o link
  fica no rodapé.
- **Pausar**: folha de baixo; o sino marca o motivo que avisa o escritório; "Pausar" é o botão principal padrão,
  fixo no rodapé da folha.
- **Concluir**: a trava se chama "Falta para concluir", um item por linha, em texto escuro (o vermelho é de erro).
  Sem a permissão de pular as fotos mínimas, o botão principal é "Tirar as fotos" (abre a primeira sala que falta).
  A trava de materiais fica colada ao passo Materiais. Os horários numa linha: "17:15–17:56 · 41 min".
- **Revisar o resumo** (P-03): com "Conclusão obrigatória" ligada na empresa, o resumo abre inteiro e embaixo dele
  fica "Revisei o resumo" (caixa de marcar, no cartão da linha "Precisa de orçamento"). O botão só conclui com ela
  marcada; editar o texto já conta. Se o resumo do app mudar depois, marca de novo. Desligada, nada aparece.
- **Marcar como não atendidos** (P-21): na folha "Antes de concluir", embaixo da lista "Ficam como não atendidos",
  um botão neutro. Um toque marca todos com o motivo "Marcado ao concluir a atividade." (a mesma gravação do "Não
  atendido" do equipamento, pela fila). "Continuar" fica como está e não marca nada.
- **"celular", não "aparelho"**, em todo texto do técnico (o aparelho é o de ar).
- **Conferir fotos**: folha de baixo; "Resolver depois" secundário; "Fechar" (não "Concluído"); as organizadas em
  cartão neutro (verde é Normal e feito).

## Comparação com o Field (22/12/2026)

A tabela completa está em `docs/app-tecnico/diferencas-field.md`; a guarda, em `tests/unit/app-padrao-field.test.ts`.

- **Cartão de destaque do Meu dia:** a rota à esquerda e o botão largo à direita. Nada flutua sobre a lista:
  o "+" fica no alto, na linha do "Hoje", ao lado da contagem.
- **Folha Concluir atividade:** o botão fica no fim, e uma sombra na base avisa que ainda há conteúdo para baixo
  (`components/tecnico/sombra-rolagem.tsx`).
- **Formulário longo em folha de baixo** (Lançar despesa, Pausar): o botão principal fica preso na base da folha.
- **O que falta** é neutro também dentro do equipamento. O vermelho é de erro e de recusa.
- **Ponto do estado no Chat:** as mesmas cores da linha da OS (verde em andamento, cinza pausada).
- **Letra:** 12 px é o mínimo em conteúdo. Menor que isso, só rótulo da barra, contador e hora da mensagem.

Nova tela no app: segue as regras acima e entra com prints antes/depois em 390 px. Se usar a barra lateral,
registra a exceção em `docs/design-system.md` e no teste de design.
