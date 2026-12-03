# Anotações 02/12 — 5: Imagem anexada às Anotações Internas

> Ferramenta de construção do dono do Frivo (SUPER_ADMIN). Nenhum cliente vê o botão, o modo, as rotas ou os dados.
> O funcionamento geral está em [anotacoes-internas.md](anotacoes-internas.md).

## Levantamento (antes de mexer)

| Ponto do pedido | Como estava |
|---|---|
| Imagem na anotação | Só o **print automático** da viewport (`anotacao_prints`, 1-1, data URL JPEG ≤ 400 KB no banco, rota `/api/anotacoes/[id]/print`). Não havia como juntar uma imagem escolhida pelo dono. |
| Botão e Ctrl+V | O balão tinha só o campo de texto e "Salvar". Colar fazia o colar normal do campo. |
| `lib/arquivos` | `guardar(empresa, tipo, bytes, mime)` com tipos `chat`, `chat-miniatura`, `os-anexo`, `pmoc-laudo`, `projeto-doc`, `art`; `camposDoArquivo` (conteúdo/chave/sha256/pendente); `criarComArquivo`; `respostaDoArquivo`. Sem tipo para anotação. |
| Conferência do tipo pelos bytes | Já existia: `identificarTipo` (`lib/anexos.ts`) e `validarArquivoUpload` (`lib/anexos-server.ts`), usados pelos anexos da OS. |
| Redução no navegador | Já existia: `reduzirImagem` (`lib/imagem-cliente.ts`, canvas, orientação, lado maior, JPEG com fundo branco), usado pelo chat, equipamento e veículo. |
| Ver ampliado | Já existia: `Lightbox` (`components/ui/lightbox.tsx`), na camada 75, **abaixo** da ferramenta de anotações (84 a 89). Aberto de dentro do balão ficaria por baixo do véu. |
| Trava | `guardaDoDono()` em cada rota `/api/anotacoes*` (403 para quem não é SUPER_ADMIN) e toda consulta presa a empresa + usuário da sessão. |

## O que mudou

- **Tabela nova `anotacao_imagens`** (modelo `AnotacaoImagem`): anotação (FK com cascade), empresa, nome, tipo, tamanho,
  largura/altura e os campos de arquivo do padrão da casa (`conteudo`, `chave_arquivo`, `sha256`, `arquivo_pendente`).
- **`lib/arquivos`**: tipo novo `"anotacao"` (`TipoArquivo` e `chaveDaEmpresa`), e a linha da imagem conta como
  referência em `apagarNuncaReferenciado`.
- **Servidor** (`lib/anotacoes/imagens-servidor.ts`, uma porta só):
  - `anexarImagem`: anotação alheia → 404; acima de 2 MB → **413** (antes de ler); tipo pelos **bytes** (PNG, JPEG,
    WEBP) → 400 mesmo com o rótulo mentindo; mais de 4 → 400. Grava por `guardar(empresa, "anotacao", …)` e cria a
    linha com `criarComArquivo` numa transação que **trava a anotação** e confere a contagem de novo: duas colagens
    juntas não passam de 4, e o arquivo da que perdeu (nunca referenciado) é apagado. Sem armazenamento (ou se falhar),
    o data URL fica no banco e a linha fica pendente.
  - `imagemParaServir` e `removerImagem`: filtro com o id da imagem, o id da anotação, a empresa na linha e
    empresa + usuário da anotação.
- **Rotas**, todas com `guardaDoDono()`:
  - `POST /api/anotacoes/[id]/imagens` (multipart: `arquivo`, `largura`, `altura`) → 201 `{ imagem: { id, nome, largura, altura } }`;
  - `GET /api/anotacoes/[id]/imagens/[imagemId]` → `respostaDoArquivo` (tipo pelos bytes, nosniff, sandbox; do armazenamento
    com cache privado longo; chave de outra empresa → 404);
  - `DELETE /api/anotacoes/[id]/imagens/[imagemId]` → tira a linha.
- **Listagem** (`GET /api/anotacoes` e a página `/anotacoes`): cada anotação leva `imagens: [{ id, nome, largura, altura }]`,
  nunca o conteúdo.
- **Navegador** (`lib/anotacoes/imagem-cliente.ts`): `imagensDoColar` (lê o Ctrl+V), `prepararImagem` (reduz pelos
  degraus com o `reduzirImagem` de sempre), `enviarImagem` (multipart) e `anexarNaAnotacao` (várias, respeitando o que cabe).
- **Tela** (`components/anotacoes/imagens.tsx`: `MiniaturasAnotacao` e `BotaoAnexarImagem`):
  - **balão**: "Anexar imagem" e **Ctrl+V** no balão; miniaturas com "tirar" antes de salvar; as imagens sobem logo
    depois que a anotação é salva;
  - **cartão do pin**: miniaturas pela rota própria, tirar (com confirmação), "Anexar imagem" e Ctrl+V com o cartão aberto;
  - **lista `/anotacoes`**: miniaturas na linha, ampliar, tirar e um botão (ícone) para anexar;
  - a miniatura abre o **`Lightbox` do sistema**. Ele ganhou a prop opcional `camada`, e a escala ganhou
    `anotacoesAmpliada` (z 90, acima da ferramenta e abaixo da confirmação). O Esc fecha primeiro a imagem ampliada:
    o balão só fecha num segundo Esc.

## Decisões de produto

1. **Até 4 imagens por anotação**, além do print automático. A 5ª é recusada no navegador (aviso) e no servidor (400).
2. **Sempre JPEG**: o navegador reduz tudo (inclusive o print de tela PNG colado) para JPEG com fundo branco. Fica de
   3 a 10 vezes menor e o texto continua legível no 1º degrau.
3. **Degraus da redução**: lado maior 1920 px / qualidade 0,85; depois 1600/0,80, 1280/0,75 e 1024/0,70, até caber em
   **800 KB**. Se nem o menor couber em 2 MB, recusa no navegador, sem enviar.
4. **Servidor aceita PNG, JPEG e WEBP**, decididos pelos bytes, **até 2 MB** por imagem (acima: 413). **GIF não**: o
   navegador já converte para JPEG e um GIF animado não serve de contexto. HEIC também não: o navegador não decodifica.
5. **Texto vence no Ctrl+V**: se a área de transferência tem texto, o colar é de texto. O Excel e o Word levam uma
   figura junto com o texto copiado, e colar texto não pode virar imagem. Só a imagem pura (print, "copiar imagem")
   vira anexo.
6. **Na anotação nova, as imagens sobem depois de salvar** (uma requisição por imagem). A anotação nunca se perde por
   causa de uma imagem: se alguma falhar, a anotação fica salva e o aviso diz quantas não entraram e por quê.
7. **Também se anexa em anotação existente**: no cartão do pin (botão ou Ctrl+V com o cartão aberto) e na lista
   (botão). Na lista **não há Ctrl+V**: com várias linhas na tela, não fica claro em qual anotação a imagem cairia.
8. **Tirar a imagem apaga só a linha.** O arquivo no armazenamento fica, como manda a Fase 1 de `lib/arquivos`
   ("excluir um anexo não apaga o arquivo do armazenamento nesta fase"). O mesmo vale ao excluir a anotação inteira (as
   linhas caem por cascade). Liberar espaço é a Fase 3.
9. **Sem miniatura separada**: a imagem já sai reduzida (centenas de KB) e é ferramenta de uma pessoa só. A miniatura
   na tela é a própria imagem em 48 px; do armazenamento ela vem com cache privado longo (a chave nunca muda).
10. **O exportar em Markdown não leva as imagens**, como já não levava o print: o texto circula, a imagem não.
11. **`empresa_id` na linha da imagem sem chave estrangeira para `empresas`**: a anotação já cai com a empresa (cascade),
    e assim o modelo `Empresa` não precisou mudar. A coluna existe para o filtro e para conferir a chave do arquivo.

## SQL

🔵 **Aditivo**: `prisma/sql/2027-04-04_anotacao_imagens.sql`. Cria a tabela `anotacao_imagens` (nasce vazia), três
índices (`anotacao_id, criado_em`, `empresa_id`, `chave_arquivo`) e a chave estrangeira para `anotacoes_internas` com
`ON DELETE CASCADE`. Idempotente (`IF NOT EXISTS` e a chave só se não existe), numa transação, sem UPDATE, DELETE, DROP
ou enum. Nenhuma tabela existente muda. Rodar antes do merge:

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-04_anotacao_imagens.sql
```

Sem o armazenamento ligado (sem `BLOB_READ_WRITE_TOKEN`), tudo funciona: a imagem reduzida fica no banco, marcada
pendente, como os outros arquivos.

## Testes

- `tests/unit/anotacoes-imagens-pg.test.ts` (PostgreSQL real, rotas de verdade, armazenamento em memória), 22 testes:
  - desligado: data URL no banco, pendente, e a rota serve os mesmos bytes (tipo, nosniff, inline);
  - ligado: chave `e1/anotacao/aaaa/mm/<32 hex>.jpg`, sha256 conferido, conteúdo vazio, cache privado longo;
  - ligado com falha no envio: cai no banco (pendente) e nada fica no armazenamento;
  - HTML, SVG, PDF e GIF com rótulo `image/png` → 400 e nada enviado; acima de 2 MB → 413 (no limite exato entra);
    sem arquivo → 400; nome com a extensão do tipo real; dimensões absurdas ficam vazias;
  - limite de 4 (a 5ª → 400 e não sobe; outra anotação aceita); corrida com três ao mesmo tempo (só duas entram, nada
    sobra sem linha); a vaga tomada durante o envio → 400 e o arquivo enviado é apagado (prova da trava, confirmada
    tirando a conferência: o teste falha);
  - listagem com só id/nome/largura/altura, na ordem, sem base64; tirar (linha sai, arquivo fica, 404 depois);
    imagem pedida por outra anotação → 404; chave de outra empresa na linha → 404; excluir a anotação leva as imagens;
  - ADMIN e OPERADOR → 403 nas três rotas; sem sessão → 401; dono de **outra empresa** e **outro dono da mesma
    empresa** → 404 em anexar, servir e tirar, sem mudar nada.
- `tests/unit/anotacoes-imagens-ui.test.ts` (DOM), 18 testes: Ctrl+V com imagem cria o anexo com miniatura (e não cai
  no texto); colar texto não; colar do Excel (texto + figura) não; o botão abre o seletor; até 4 com aviso; tirar do
  rascunho; salvar manda a anotação e depois cada imagem em multipart (JPEG, nome "imagem-colada.jpg"); ampliar acima
  da ferramenta (z 90) e o Esc fecha só a imagem; no pin: miniaturas pela rota, tirar com confirmação, Ctrl+V no
  cartão e no pin; na lista: miniatura, ampliar, anexar e botão desligado com 4; as regras puras (nome, degraus,
  colar); e que nada fora da ferramenta importa as peças da imagem.
- `tests/unit/sql-anotacao-imagens.test.ts` (PostgreSQL real), 4 testes: o SQL rodado 3 vezes é idêntico ao
  `prisma db push` (colunas, índices, chaves), nasce vazio, cascade da anotação, e só aditivo.
- Ajustados: `anotacoes-ancora.test.ts` (toda rota debaixo de `/api/anotacoes` passa pela guarda, em cada método) e
  `arquivos-nucleo.test.ts` (o tipo "anotacao" e a linha da imagem segurando o arquivo).
- Rodados: anotações, arquivos, SQL (o novo e o dos arquivos fora do banco), camadas e lightbox (`leva-i*`,
  `d15-voltar-ui`, `os-fotos-anexos-ui`, `nfse-aplicar-fiscal-ui`), despoluição e `leva2-cadastro-padrao`:
  **40 arquivos, 545 testes, todos passando**. `npm run typecheck` sem erros. `scripts/checar-sql-schema.sh` aceita o SQL.

Prints: não foram gerados neste PR.
