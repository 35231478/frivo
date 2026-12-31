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

## Vários documentos na mesma admissão

Configurações › Admissão digital › "Documentos junto com o contrato" diz quais modelos vão junto, para
todos os cargos ou só alguns, obrigatórios ou voluntários. Exige a assinatura reforçada ligada; com a
lista vazia, a admissão segue só com o contrato.

| Regra | Como funciona |
| --- | --- |
| Quando nascem | Na mesma transação da assinatura do contrato. Admissão já assinada não ganha documento |
| Modelos aceitos | Ativo, que pede assinatura, não disciplinar, sem lista de itens e sem campo que só o RH preenche |
| Sequência | Nome, foto, desenho e localização do contrato valem por 2 horas no mesmo link. Depois, a tela pede de novo. Os vistos são de cada documento |
| Recusa | Só o voluntário. Guarda data, motivo, IP e navegador; não pode ser desfeita |
| Admitir | Só com o contrato e os obrigatórios assinados. Cancelar um obrigatório na ficha tira a exigência dele |
| Em uso | Modelo da lista não pode ser inativado; cargo da lista não pode ser excluído |
| Aviso | Sino e push a quem cuida de admissões quando alguém assina ou recusa à distância |

As regras puras ficam em `lib/admissao/fila.ts`. O zip do contador não leva esses documentos: eles ficam
na ficha do colaborador.

## Documentos em lote

Equipes › Documentos em lote envia um modelo, como um aditivo, para vários colaboradores já contratados. Pede a
permissão "Documentos do colaborador › Criar", o módulo Documentos e a assinatura reforçada ligada.

| Regra | Como funciona |
| --- | --- |
| Modelos aceitos | Ativo, que pede assinatura, não disciplinar, sem lista de itens e sem campo desconhecido |
| Campos do modelo | Preenchidos uma vez, valem para todos. Os do cadastro saem da ficha de cada um |
| Quem recebe | Colaborador ativo da empresa da sessão, com CPF e com os dados que o modelo usa |
| Quem fica de fora | Aparece na conferência, com o motivo. Também fica quem já tem o mesmo documento por assinar |
| Limite | 200 colaboradores por envio. O mesmo clique repetido devolve o mesmo envio |
| Como chega | Link próprio de 7 dias por e-mail (até 5 por chamada) ou WhatsApp, um a um, e no app do colaborador |
| E-mail | Não repete em menos de 2 minutos e renova o link vencido. O nome do documento não vai no texto |
| Andamento | Quem falta vem primeiro. O documento cancelado sai da conta |

As regras puras ficam em `lib/documentos/lote.ts`; a criação, em `lib/documentos/documentos-server.ts`.

## Banco

`prisma/sql/2027-07-22_assinatura_reforcada.sql`, aditivo e idempotente: `assinatura_provas`,
`assinatura_vistos`, três colunas em `admissao_config` e quatro em `documento_emitidos`.
Roda **antes** da publicação.

`prisma/sql/2027-07-23_admissao_varios_documentos.sql`, depois do anterior e também **antes** da
publicação: `admissao_config.documentos_assinar`, sete colunas em `documento_emitidos` e
`assinatura_provas.sequencia_em`.

`prisma/sql/2027-07-24_documentos_em_lote.sql`, depois dos anteriores e também **antes** da publicação:
tabela `documento_lotes` e `documento_emitidos.lote_id`.
