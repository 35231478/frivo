# Uma semana de rua

Pedido do Edione em 24/12/2026, antes de a equipe de verdade começar em janeiro: uma semana com um serviço diferente por
dia e as condições ruins da rua. Nada pode sumir nem entrar em dobro, e o técnico sabe o que já subiu.

## Como foi feito

- Base local de demonstração (empresa Polar), sem produção e sem dado real. Semana de 4 a 9 de janeiro de 2027.
- Dois celulares (Ana e Bruno), com toques de verdade, em 390, e o escritório aberto ao lado.
- Cenário: `tests/robo/dia/semana.ts`. Condições ruins: `tests/robo/dia/condicoes.mjs`.

## A semana

| Dia | Serviço | Resultado | O que mudou |
|---|---|---|---|
| Segunda | Corretiva de VRF, placa a trocar, pausa por falta de peça | ok | O trabalho do colega sem sinal era recusado se a OS concluísse antes. Agora entra, com linha no histórico |
| Terça | Preventiva de 2 chillers em dupla | ok | O resumo ao cliente dizia "Central de água gelada" para os dois. Agora diz o equipamento |
| Quarta | Instalação com material a mais | ok | Sem mudança: previsto em um toque, quantidade corrigida, item do catálogo e item avulso |
| Quarta à tarde | Retorno do VRF com a placa | ok | "Cheguei" abria outro equipamento. Agora abre o que ficou pela metade |
| Quinta | Higienização de 20 splits em dupla | ok | Sem mudança: 20 de 20, os dois concluíram juntos e ficou uma conclusão só |
| Sexta | App aberto de manhã sem sinal | **mostrava a quinta** | O app já baixa os 3 dias seguintes. Sem a lista do dia, diz "Serviços de hoje não baixados" |
| Sexta, 22h | Câmara fria de madrugada, concluída 1h41 | ok | Saíram "Expediente encerrado" e "Começou em outro dia" no meio do serviço. A OS concluída fica em "Hoje" até o fim do dia |

## As condições ruins

Cada condição usa um celular próprio, com a conferência no banco: tudo que estava na fila está no escritório, uma vez só.

| Condição | Android 390 e 360 | iPhone simulado 390 | O que mudou |
|---|---|---|---|
| O dia inteiro sem sinal, 195 fotos na fila | ok, em 390 | não rodado | Sem mudança: 372 gravações subiram, 230 fotos no escritório, nenhuma repetida |
| Sinal que cai no meio do envio | ok | ok | Sem mudança: o servidor recebeu dois lotes sem o celular saber e nada entrou em dobro |
| Armazenamento cheio | ok | ok | Sem mudança: "Não foi possível guardar no celular. Libere espaço e toque de novo." A foto não conta como tirada |
| Pouca memória, com a câmera aberta | ok | ok, só com o app fechado | Sem mudança: as fotos já tiradas ficam |
| Data do aparelho errada em um dia | **travava o "Cheguei"** | ok | O dia de hoje e a hora de cada gravação seguem o relógio do escritório |
| App fechado no meio do formulário | **perdia o texto e a foto** | ok | Serviço extra, pausa, nova OS, despesa, equipamento e materiais voltam preenchidos |
| Versão nova com a OS em andamento | **a OS não abria**, em 390 | não rodado | O app reconhece a versão nova e abre de novo na mesma tela |
| Dois celulares com o mesmo usuário | ok | ok | Sem mudança: o antigo diz "Entre de novo. Nada foi perdido" e sobe a fila depois |
| Troca de aparelho | ok | ok | Sem mudança: o novo mostra a OS e a foto dele fica junto das do antigo |
| Bateria acaba antes de concluir | ok | ok | Os materiais já escolhidos voltam. Concluída uma vez |

O defeito da versão nova só aparece no celular cheio, quando o navegador já apagou os arquivos temporários.

**O que o técnico vê:** no alto da OS, "Sem sinal 17", "Enviando 17" e "Enviado". A tela Sincronização lista cada gravação
que falta, com o número da OS.

## Mudanças de regra que os testes antigos fixavam

- OS iniciada ontem à noite: não vira mais "Começou em outro dia" de madrugada.
- OS concluída de madrugada: fica em "Hoje", em "Concluídas", até o fim do dia.
- Trabalho do colega sem sinal depois da conclusão: entra o registro do equipamento, não só foto e resposta. Só preenche
  o que falta: resposta já dada não muda.

## Anotado, sem mudança

- O envio só anda com o app aberto. Está no roteiro de teste.
- Câmera negada no primeiro acesso: o app não segue. É a regra da empresa, em Configurações.
- O relatório já concluído mantém "não atendido" no resumo quando o registro do colega chega depois. O histórico avisa.
- A observação do equipamento escrita sem sinal e enviada depois da conclusão continua recusada, com aviso.
- A visita encerrada sem concluir sai de "Hoje".
- Concluir com material previsto pede um toque a mais, em "Lançar material".
- Escritório: a OS pausada mostra "Duração real: 0s".

## Falta conferir em aparelho de verdade

O iPhone daqui é simulado. Câmera, notificação, memória e o fechamento do app pelo sistema dependem do aparelho:
`docs/app-tecnico/roteiro-de-teste.md`.
