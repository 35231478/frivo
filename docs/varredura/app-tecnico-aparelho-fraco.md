# App do técnico no aparelho fraco: 45 equipamentos e 12 OS no dia (22/12)

Base local de QA (Polar), build de produção, técnica de teste com 12 OS hoje (duas com 45 equipamentos). Chromium em
360 px com CPU 6 vezes mais lenta e 3G pelo DevTools. Números do próprio navegador (tempo de CPU, memória JS, pedidos
de rede e leituras do banco do aparelho).

## O que gastava

| Medida | Antes | Depois |
|---|---|---|
| Meu dia parado, 60 s com sinal: pedidos ao servidor | 10 | 1 |
| Meu dia parado, 60 s com sinal: CPU | 1,4 s | 0,36 s |
| Meu dia parado, 30 s: dados lidos do aparelho | 2,1 MB | 13 KB |
| 60 fotos sem sinal, Meu dia parado 30 s: dados lidos | 21,6 MB | 13 KB |
| 60 fotos sem sinal, Meu dia parado 30 s: CPU | 1,1 s | 0,24 s |
| 60 fotos sem sinal, voltar de uma OS ao Meu dia | 0,67 s | 0,26 s |
| 60 fotos sem sinal, voltar: dados lidos | 24 MB | 27 KB |
| 60 fotos sem sinal, memória JS no Meu dia | 36 MB (pico 72 MB) | 19 MB (pico 20 MB) |
| Próximo equipamento (OS de 45), média de 15 trocas | 0,45 s | 0,38 s |
| Abrir o Meu dia com 12 OS | 1,8 s | 1,4 s |

Sem mudança (já estava bom): abrir a OS de 45 equipamentos (0,35 a 0,5 s), memória estável em 15 trocas de
equipamento e em 10 idas e voltas Meu dia ↔ OS (sem vazamento), 20 fotos de 160 KB sobem em 42 s no 3G.

## Causas e correções

1. **O banco do aparelho era relido inteiro a cada mudança.** O Meu dia, a chegada pelo GPS (a cada 30 s), a próxima
   parada, os comentários novos e as comissões liam a fila (com as fotos esperando sinal, em texto) e os 12 retratos
   de novo, cada um por conta própria. Agora a fila e os retratos ficam também na memória e o IndexedDB só é lido
   quando algo muda (`lib/tecnico/offline/banco.ts`). Gravar acerta a cópia sem reler as fotos já guardadas; depois de
   uma sincronização só o retrato gravado é relido; outra aba que grava avisa e a cópia é descartada.
2. **O contador do Chat perguntava ao servidor a cada 8 s o dia todo.** Fora da conversa, o contador da barra agora
   espera 45 s entre as perguntas (o rádio do celular descansa). Ao voltar para o app e ao chegar um push, pergunta na
   hora; a conversa aberta continua em tempo real. A presença no escritório não muda (contato a cada minuto).
3. **O ponto verde de "Em andamento" piscava sem parar.** Dobrava a CPU do Meu dia parado. Agora fica fixo.

## Decisão registrada

O contador do Chat no Meu dia pode levar até 1 minuto para mudar quando o técnico está com o app aberto e sem o
aviso do celular (push) ligado. Com push, ou ao voltar para o app, muda na hora. Opção mais simples para o técnico:
bateria acima de contador instantâneo.

## Prints

`docs/varredura/prints/app-tecnico/aparelho-fraco/`: Meu dia com 12 OS e a OS de 45 equipamentos, antes (360) e
depois (360 e 390). As telas não mudam: a mudança está nos números acima.
