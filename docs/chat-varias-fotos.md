# A21: várias fotos de uma vez no chat

Pedido do dono no teste de campo (sessão Chat do app).

## Como fica

- **Uma entrada só:** o botão da câmera ao lado do campo de texto.
  - App com galeria liberada: um menu com **Câmera** e **Galeria**. O menu abre em portal no `body` (o `MenuAcoes` de
    sempre), não dentro do rodapé do chat.
  - App com "Foto somente pela câmera": o botão abre a câmera direto, sem galeria.
  - Escritório: a galeria/pasta, várias de uma vez.
- **Câmera:** a câmera em sequência das fotos gerais da OS (`CameraSequencia`). Tira várias sem sair, com o contador
  "n de 10" e "Concluir". Sem câmera ao vivo no aparelho, vale a câmera do sistema (uma por vez).
- **Galeria:** escolha múltipla. Entram até completar 10 na fila; o resto fica de fora, com o aviso
  "Até 10 fotos por envio: 2 fotos ficaram de fora.".
- **A fila antes de enviar,** acima do texto:
  - as miniaturas na ordem em que vão;
  - cada uma com o X para tirar;
  - o contador "3 de 10" quando há mais de uma;
  - um texto só, opcional.
- **Equipamento:**
  - Os chips escolhem o equipamento do **lote**, e ele vale para todas as fotos.
  - Tocar numa miniatura escolhe aquela foto: os chips passam a valer só para ela ("Equipamento da foto 2"). A
    miniatura ganha um ponto no canto, e **Todas** volta ao lote.
  - A foto em que o aparelho leu um QR code mostra "QR" no canto e segue as regras de sempre (o QR vai junto e o
    servidor decide). O lote não vale para ela, só a escolha feita na própria foto.
  - Com uma foto só sem QR, a escolha é do lote e vale também para as que entrarem depois.
- **Envio:**
  - Cada foto vira **uma mensagem**, na ordem da fila; o texto e a citação (responder) vão na primeira.
  - No app, cada uma entra na fila offline do aparelho (`comentario`, uma operação por foto, `seq` em ordem). Sem
    sinal, ficam "Enviando…" e sobem na ordem quando o sinal volta.
  - Se o aparelho não aceitar uma (sem espaço), as anteriores já estão na conversa; ela e as seguintes ficam na
    fila de fotos, com o aviso. Nada se perde.

## Galeria x só câmera

Segue a configuração que já existe: Equipes › App do colaborador › "Foto somente pela câmera"
(`config.fotoSomenteCamera`).
- **Desligada** (padrão de fábrica): Câmera e Galeria.
- **Ligada:** sem galeria. A foto antiga que a câmera do sistema devolver é recusada com `MSG_SO_CAMERA`, como nas
  outras fotos do app.

Antes deste PR, o chat do app abria o seletor de arquivo comum, que deixava a galeria mesmo com a opção ligada. Agora
o chat segue a mesma regra das outras fotos do app.

## Onde está

| O quê | Onde |
|---|---|
| Regras puras (as mensagens do lote, o equipamento de cada foto, o limite) | `lib/chat/lote-fotos.ts` |
| O botão (menu Câmera/Galeria, entradas de arquivo, a câmera) | `components/chat/botao-fotos.tsx` |
| A fila de miniaturas | `components/chat/fila-fotos.tsx` |
| A caixa de escrever (fila, equipamento, envio uma a uma) | `components/chat/conversa.tsx` |
| De onde vêm as fotos no app (configuração e câmera em sequência) | `components/tecnico/fotos-chat.tsx` |

Na câmera em sequência, a foto passa por `processarFoto` (a marca d'água, se a empresa ligou, como nas outras fotos
da câmera do app). Depois, `prepararFoto` faz a versão do chat e a miniatura.

## iOS

- O menu Câmera/Galeria é o `MenuAcoes` em portal no `body`, com `position: fixed` fora do rodapé.
- A câmera em sequência já abre em `TelaCheia`, também em portal no `body`.
- A fila de miniaturas fica dentro do rodapé do chat, no fluxo normal: nada `fixed` e nenhum desfoque.

## Testes

- `tests/unit/chat-varias-fotos.test.ts`:
  - regras do lote;
  - fila na tela: ordem, X, contador, limite de 10, foto que não dá;
  - equipamento do lote, de uma foto e "Todas", e a foto com QR;
  - envio interrompido: o que fica;
  - o menu em portal, só câmera, câmera do sistema com foto antiga recusada;
  - a configuração da empresa no app.
- `tests/unit/chat-1-app-ui.test.ts` ("A21"):
  - sem sinal, três fotos viram três operações na fila do aparelho, na ordem e na OS escolhida, e sobem na ordem;
  - com "só câmera", o chat não oferece a galeria.
