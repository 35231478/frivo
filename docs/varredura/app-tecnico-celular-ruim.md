# App do técnico: celular ruim (3ª rodada de QA, 22/12)

Ambiente: base local de QA (Polar, seed de demonstração e `robo:seed` cenário `dia`), build de produção e servidor
local. Celular simulado: Android 360x800 no Chromium, CPU 6 vezes mais lenta e rede "3G" do DevTools (562 ms de ida e
volta, 1,6 Mbps de descida, 750 kbps de subida). Nada em produção. Prints em `prints/app-tecnico/celular-ruim/`.

## Medidas (Android lento, 3G)

| O quê | Master | Depois |
|---|---|---|
| Abertura com o app instalado (service worker) | 1,9 s, 10 KB | 2,2 a 2,6 s, 10 KB (variação da máquina) |
| Abertura sem o app instalado (1ª vez) | 7,7 s, 569 KB (422 KB de JS) | igual (o código da tela não mudou de tamanho) |
| Meu dia para a OS de 45 equipamentos | 1,0 s instalado; 1,9 s sem instalar (+115 KB) | 1,2 s; 2,0 s |
| OS para o equipamento | 0,5 a 0,7 s | 0,5 a 0,8 s |
| Próximo equipamento | 0,3 s | 0,3 s |
| Volta ao Meu dia | 1,2 s | 1,2 s |
| Pacote guardado no celular ao instalar e a cada versão | 881 arquivos, 6,3 MB comprimidos, 15,7 MB no aparelho | 536 arquivos, 4,3 MB, 12,7 MB |
| Envio de 201 gravações (63 fotos, 2,1 MB) no 3G | 35 s, contador parado em 201 até o fim | igual; o número desce a cada lote e mostra "Enviadas X de Y" |
| Lote de envio em sinal fraco (20 KB/s) | 3 MB por lote: passa do prazo de 90 s e cai para 1 por vez | depois do 1º lote, cerca de 600 KB (cabe no prazo) |

O retrato da OS de 45 equipamentos tem 396 KB. No servidor local ele sai sem compressão; na Vercel sai comprimido
(22 KB em gzip). Não é defeito de produção; fica anotado para a próxima rodada de desempenho (os itens do checklist se
repetem em cada equipamento, apesar de `checklistsPorTipo`).

## Cenários

| Cenário | Resultado |
|---|---|
| 60 fotos numa OS, 47 equipamentos | 16 equipamentos sem sinal (63 fotos, 201 gravações, 2,1 MB). Tudo subiu em 35 s no 3G, sem perda nem duplicata. |
| Memória cheia | Defeito: a foto da câmera do app não era guardada e o aviso ficava atrás da câmera em tela cheia. Corrigido. |
| 3 dias sem sinal | Servidor 3 dias à frente e o relógio do celular junto. As 6 gravações subiram. O escritório registrou a hora real do 1º dia. Pediu o checklist do veículo do dia novo. |
| Bateria acabando no meio do envio | Celular desligado à força com "Enviando 13 gravações" no 3G. Ao religar, as 13 subiram; 4 fotos no escritório, 4 códigos distintos, sem duplicata. |
| Hora do celular errada | Coberto no #1370 (relógio acertado pela hora do servidor). Aqui, só a diferença de 3 dias acima. |
| Versão nova chegando com fila pendente | A fila da versão antiga subiu pela nova sem perda. Defeito: a página guardada para abrir sem sinal seguia a da versão antiga. Corrigido. |
| Dois celulares no mesmo login | A com 13 gravações; B entra: A mostra "Entre de novo. Nada foi perdido" e a lista das 13. A entra de novo e envia tudo; B vai para a entrada com "esta conta entrou em outro aparelho". |
| Troca de técnico com fila do anterior | Defeito: Paulo entrou no celular com 6 gravações da Carla e nada avisava. Corrigido: aviso no Meu dia com o nome e o número. |

## Corrigido nesta rodada

1. **Memória cheia: o aviso sumia atrás da câmera.** Os avisos (toast e confirmação) ficavam dentro da área de rolagem do
   app, que é uma camada abaixo da câmera em tela cheia. A foto não era guardada e o técnico não via nada. Os avisos
   do app do técnico agora vão para o `<body>` (`<Avisos noCorpo />`). Vale para todo aviso com a câmera aberta
   (limite de fotos, foto não guardada). Sai um aviso só por problema, e a foto não guardada deixa de contar para o
   limite de fotos do equipamento.
2. **Envio longo sem saber o que já foi.** O número de gravações só descia no fim da rodada. Agora desce a cada lote
   confirmado e a Sincronização mostra "Enviadas X de Y" desde o 1º lote (`EstadoSync.envio`).
3. **Lote maior que a rede aguenta.** O lote passa a ter o tamanho que a velocidade medida no último envio grande
   permite subir em um terço do prazo, entre 300 KB e 3 MB (`limiteDoLote`).
4. **Troca de técnico no mesmo celular.** O Meu dia mostra "6 gravações de Carla Completa neste aparelho, ainda não
   enviadas." com a explicação na (i). Elas só sobem com a sessão de quem gravou: o aviso evita refazer ou concluir por
   cima (`lib/tecnico/offline/outros-no-aparelho.ts`).
5. **Versão nova e a página guardada.** Quando a versão nova assume com o app aberto, a página guardada para abrir sem
   sinal passa a ser a da versão nova (`lib/tecnico/offline/pagina-guardada.ts`). Antes, sem sinal, o app só abria
   enquanto o cache comum do navegador ainda tivesse os arquivos antigos, e é esse cache que o celular de memória
   cheia apaga primeiro.
6. **Download do pacote do app.** Saíram do pacote guardado os ~600 arquivos vazios das rotas `/api` e as imagens da
   página de vendas e do fundo do login: 881 para 536 arquivos, 6,3 para 4,3 MB comprimidos.

## Meu dia junto com a página (23/12)

A página guardada no aparelho não leva o Meu dia de ninguém: ela traz só um pedido que sai assim que a página abre, antes
do resto do app carregar (`lib/tecnico/dia-adiantado.ts`). A lista de hoje já guardada no aparelho aparece na hora e se
confere sozinha. Uma lista só aparece se for do técnico que está no aparelho e do dia de hoje (com internet); sem
internet, vale a guardada, com a hora, e com o dia quando for de outro dia.

Celular simples emulado (CPU 4x mais lenta), 6 OS no dia, base local de 40 mil OS. Tempo até a lista aparecer, mediana:

| Rede | Abertura | Antes | Depois |
|---|---|---|---|
| 4G lento | 1ª | 3,95 s | 3,76 s |
| 4G lento | 2ª | 1,06 s | 0,86 s |
| 3G | 1ª | 7,07 s | 6,54 s |
| 3G | 2ª | 1,46 s | 0,87 s |
| 4G lento, com o servidor levando 5 s para responder | 2ª | 6,10 s | 0,85 s |

A tela parou de pular na 2ª abertura (deslocamento de 0,063 para 0). A 1ª ganha pouco porque o peso dela é o código do
app, que o PR da abertura no celular trata à parte.

Conferido no navegador, com o app instalado e a rede simulada:

| Situação | Resultado |
|---|---|
| Página guardada no aparelho | Sem nenhuma OS dentro |
| Rafael sai e Thiago entra no mesmo aparelho | Só a lista do Thiago |
| A conta muda sem passar pelo sair | A lista de um nunca aparece para o outro, nem vai para o aparelho do outro |
| Virada do dia, no 3G | A lista de ontem não aparece |
| Sem internet, no mesmo dia | "Sem internet. Lista guardada às 00:16." |
| Sem internet, de outro dia | "Lista guardada em 22/12 às 00:16." |

## Decisões registradas

- Gravações de outra pessoa no aparelho não sobem com a sessão de quem está logado (o servidor grava em nome de quem
  enviou). O aviso fica até elas subirem, sem "Entendi".
- As telas do escritório continuam no pacote guardado (o escritório também abre sem sinal). Tirá-las economizaria mais
  1,2 MB comprimidos no celular do técnico; fica para decisão do produto.
- A tela de entrada diz "Sua sessão expirou… o que você fez" (texto com "você", fora do app do técnico): anotado para
  a sessão do login.
