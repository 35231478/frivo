# Assinatura reforçada

Vale para o contrato da admissão digital e para os documentos do colaborador (aditivo, termo,
advertência). Liga por empresa em Configurações › Admissão digital, e **nasce desligada**: sem a chave,
admissão e documentos assinam como antes, e o que já foi assinado não muda.

## O que entra na prova

| Item | Regra |
| --- | --- |
| Vistos | O texto se divide em cláusulas e anexos (`lib/assinatura-reforcada/partes.ts`). Cada parte recebe um visto, com a hora do servidor. Sem todos os vistos, não assina |
| Texto | Se o texto mudar entre a leitura e a assinatura, a rota recusa e a tela volta às partes sem visto |
| Localização | Pedida ao tocar em Assinar. Recusa ou falha não impede; o PDF registra "Localização não informada" |
| Desenho | Assinatura com o dedo, além do nome e da foto |
| Código de integridade | SHA-256 do texto congelado, em UTF-8, sem ajuste nenhum. O texto fica em `assinatura_provas.texto` |
| Representante | Nome e cargo da configuração, copiados na assinatura. Trocar depois não altera o assinado |

O PDF traz a rubrica no rodapé de todas as folhas, os títulos em negrito, a razão social ao lado do nome
fantasia e a lista de vistos.

## Assinar um documento à distância

"Enviar para assinar" cria um link de 7 dias e mostra o documento no app do colaborador. O link só
mostra o documento depois do CPF, pedido em toda chamada; CPF errado conta no limite de tentativas.
Reenviar devolve o link que ainda vale. Cancelar o documento ou desativar o link tira os dois do ar.
A advertência exige a permissão própria, como nas outras ações.

## Banco

`prisma/sql/2027-07-22_assinatura_reforcada.sql`, aditivo e idempotente: `assinatura_provas`,
`assinatura_vistos`, três colunas em `admissao_config` e quatro em `documento_emitidos`.
Roda **antes** da publicação.
