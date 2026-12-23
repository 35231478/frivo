# Caçada: anexos e fotos

Escopo: todo lugar do escritório que recebe arquivo (cliente, fornecedor, contrato, orçamento, OS, conta a pagar e a
receber, documentos do colaborador e do veículo, comprovantes, fotos do equipamento, respostas de formulário).
O chamado do portal e o vídeo são do PR do envio em partes e ficaram fora.

## O que foi corrigido

| # | Onde | O que acontecia | Agora |
|---|------|-----------------|-------|
| 1 | Todos os anexos | A tela prometia 5 MB, mas a hospedagem recusa acima de 4,5 MB com uma página de erro: aparecia "Erro de conexão" | Limite de 4 MB dito na tela, conferido antes de enviar, com o tamanho do arquivo na mensagem |
| 2 | Todos | Foto grande da câmera era recusada | Reduzida no navegador até caber, ainda boa para imprimir |
| 3 | Todos | HEIC do iPhone: não aparecia na escolha de arquivos, era "tipo não permitido" no Windows, ou virava imagem quebrada | Passa a JPG quando o navegador abre. Se não abre: guardada como arquivo no cadastro; recusada, com a saída, na OS e no orçamento |
| 4 | OS, orçamento | O servidor aceitava HEIC, que não abre no documento do cliente nem no PDF | Recusada com o motivo |
| 5 | Todos | Resposta perdida, clique dobrado ou o mesmo arquivo de novo: entrava duas vezes | O servidor reconhece o conteúdo igual e devolve o que já está; a tela avisa "já estava anexado" |
| 6 | Cliente, fornecedor, contrato, documentos e fotos da OS | Um arquivo por vez | Vários de uma vez, um por pedido, com o andamento |
| 7 | Orçamento | No primeiro erro, os arquivos seguintes sumiam sem aviso | Cada arquivo tem o seu resultado; os que passam do limite de 12 são listados |
| 8 | Todos | A internet caía no meio e não dava para saber o que tinha ido | Os que faltam ficam na lista, com "Tentar de novo", e saem sozinhos quando ela volta |
| 9 | Fotos da OS | Erro no envio: escolher a foto de novo | A foto, a referência e a legenda continuam na janela |
| 10 | Nome do arquivo | Nome comprido perdia a extensão (planilha recusada); emoji cortado ao meio derrubava o download; caracteres que invertem a leitura passavam | Corte antes da extensão, sem partir caractere, sem os invisíveis; acento do iPhone normalizado |
| 11 | Planilhas | Com senha ou salva com a outra extensão (.xls/.xlsx): "tipo não permitido" | Aceitas |
| 12 | Vídeo e compactado | Mensagem genérica | A mensagem diz o que é e o que fazer |
| 13 | Anexos da OS, orçamento, serviço adicional | A grade baixava a foto inteira: 30 fotos de 4 MB, 120 MB | Miniatura de até 320 px; a original só ao abrir |
| 14 | Sete lugares com anexo | Excluir era sem volta | "Excluídos (n)": recuperar por 30 dias, no mesmo endereço |
| 15 | Cliente e contrato no celular | Ver e excluir só apareciam com o mouse em cima | Sempre visíveis no celular |
| 16 | Cliente novo | A soma dos anexos podia derrubar o cadastro inteiro | Até 3 MB no total, com aviso para anexar o resto depois de salvar |
| 17 | Documentos do colaborador | Prometia 8 MB, mas falhava acima de 3 MB com "Erro de conexão" | Limite real, foto reduzida |
| 18 | Documento do veículo, comprovantes, despesa da OS | Qualquer arquivo passava na escolha; HEIC sem tipo recusada | Conferido pelos bytes, com o motivo |
| 19 | Formulário da OS (imagem e várias imagens) | A foto que o navegador não abria sumia sem aviso, e derrubava as outras do lote | As boas entram; a ruim é citada pelo nome |
| 20 | Fotos do equipamento | Acima de 5, as que sobravam sumiam sem aviso; HEIC recusada | Aviso de quantas ficaram de fora |
| 21 | Envio cortado no meio | O servidor respondia erro interno | Resposta de arquivo ausente |

## O que foi conferido e já estava certo

- Arquivo aberto por outra empresa: "não encontrado" nos sete lugares, na foto, na miniatura, na lista de excluídos e no
  recuperar, também pelo cadastro da outra empresa. Sem permissão, recusado.
- Foto deitada: a rotação do celular é respeitada na redução e na miniatura.
- PDF com senha: entra como arquivo e abre pedindo a senha. Na ART do PMOC, que é juntada ao documento, já sai o aviso de
  que o PDF não pôde ser incluído.

## Banco

`prisma/sql/2027-07-04_anexos_excluidos.sql` (tabela nova, aditivo, pode rodar mais de uma vez). Sem ele, a exclusão
continua funcionando como antes, sem o "Excluídos".

## Fica para o dono decidir

- **Espaço por empresa**: não existe limite nem medição por empresa. Os limites hoje são por arquivo (4 MB) e por orçamento
  (12). Proposta: medir primeiro e só depois definir uma cota por plano.
- **20 anexos por OS**: a tela da OS mostra "n/20", como no Field, mas nada impede o 21º. Ou vale de verdade, ou o número sai.
- **Vídeo**: segue recusado nos anexos do escritório. O envio em partes do portal pode servir de base.
- **Aparelho dividido**: a foto vista fica guardada no navegador por 30 dias. Encurtar o prazo protege mais o computador
  compartilhado e deixa as telas mais pesadas.
- **Arquivo dentro do cadastro** (documentos do veículo e do colaborador): vai junto com o formulário; o limite real é 3 MB.

## Testes

- `tests/unit/anexos-cacada-pg.test.ts`: as rotas dos sete lugares em PostgreSQL.
- `tests/unit/anexos-cacada-ui.test.ts`: preparo do arquivo, 30 de uma vez com queda no meio, repetido, recuperar.
- `tests/unit/os-fotos-anexos-ui.test.ts`: 30 fotos da OS, vídeo recusado, recuperar.

## Prints

Em `docs/varredura/prints/cacada-anexos/`, 1440 e 390, com dados de teste:

- `antes-cliente` e `depois-cliente`: PDF repetido, PDF de 4,8 MB e vídeo.
- `depois-cliente-excluir` e `depois-cliente-recuperar`: excluir e recuperar.
- `antes-os-fotos` e `depois-os-fotos`: fotos da OS e a HEIC que o navegador não abre.
- `antes-os-galeria` e `depois-os-galeria`: resultado na aba Anexos.
- `antes-orcamento` e `depois-orcamento`: quatro arquivos, o primeiro acima do limite.
