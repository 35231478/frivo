# Arquivos fora do banco — Fase 1 (Vercel Blob privado)

O plano está em [armazenamento-fotos.md](armazenamento-fotos.md). Esta leva faz **só a Fase 1**: as gravações novas
vão para fora do banco, e a leitura funciona com os dois tipos de linha. A **Fase 2** (copiar os arquivos que já
existem) e a **Fase 3** (liberar o espaço do banco) ficam para depois e dependem do OK do Zé.

## O que muda

| | Antes | Agora (Fase 1) |
|---|---|---|
| Foto nova no chat da OS | foto inteira e miniatura no banco | foto inteira **fora do banco**. A miniatura fica no banco e também fora dele (o app usa a do banco quando está offline) |
| Anexo novo da OS e foto da execução | arquivo inteiro no banco | arquivo **fora do banco** |
| Arquivos que já existem | no banco | **continuam no banco**, lidos como sempre |
| Sem o armazenamento ligado (prévia, CI, local, ou antes do Zé criar) | — | grava no banco como hoje e marca a linha para migrar depois. **Ninguém perde foto** |

**Onde a gravação nova já vai para fora:**

- foto do chat da OS (app e escritório), com a foto inteira e a miniatura;
- anexo da OS enviado pelo escritório;
- foto da execução tirada no app do técnico (a fila offline não muda, e um reenvio não envia de novo);
- fotos do chamado aberto pelo cliente, no portal e pelo QR Code.

**Quem lê, e lê dos dois:**

- abrir e baixar o anexo;
- ampliar a foto do chat (escritório e app);
- miniatura do chat no escritório;
- relatório da OS e relatório público da atividade;
- foto copiada para a proposta;
- descrição por IA;
- página do chamado no portal.

- **Isolamento por empresa.** Toda chave de arquivo começa pelo id da empresa (`<empresa>/<tipo>/<ano>/<mês>/<32 letras aleatórias>.<ext>`).
  Antes de entregar um arquivo, o servidor confere que a chave é da empresa de quem pediu.
- **Nada com endereço público.** O armazenamento é **privado**. Os arquivos saem pelas **mesmas rotas de hoje**, que
  conferem a permissão primeiro. Até 4 MB, a rota repassa o arquivo. Acima disso, ela redireciona para um endereço
  assinado que vale **5 minutos** e só para aquele arquivo.
- **Miniaturas com cache longo.** Uma miniatura nunca muda, porque cada arquivo tem chave nova. Por isso o navegador
  guarda a miniatura por 1 ano e não pede de novo.
- **Gravação conferida.** O servidor envia o arquivo, lê de volta e compara o tamanho e o SHA-256. Só então cria a linha,
  com a chave e com o conteúdo vazio. Se o envio falhar, a linha vai com o arquivo no banco (`arquivo_pendente`). Se o
  banco falhar depois do envio, o arquivo enviado, que nenhuma linha referencia, é apagado. Assim não sobra arquivo
  órfão nem linha sem arquivo.
- **Excluir um anexo não apaga o arquivo** do armazenamento nesta fase. Apagar de verdade é assunto da Fase 3.
- **Trocar de fornecedor** (Cloudflare R2, Amazon S3) muda só `lib/arquivos/` (o arquivo `vercel-blob.ts` e a escolha
  em `armazenamento.ts`). Nenhuma rota e nenhuma tela mudam.
- O token **nunca** aparece no código, em log, em tela ou em print. Quem o lê da variável de ambiente é a biblioteca
  `@vercel/blob`.

## O banco (🔵 — o Zé aplica)

O arquivo é `prisma/sql/2027-03-01_arquivos_fora_do_banco.sql`. Ele **só acrescenta** e pode rodar mais de uma vez.
Ele cria quatro colunas novas em `os_comentarios_fotos` e em `os_anexos`:

- `chave_arquivo`, nula: onde o arquivo mora fora do banco;
- `chave_miniatura`, nula: a miniatura fora do banco;
- `sha256`, nula: o hash conferido ao gravar;
- `arquivo_pendente`, falsa por padrão: a linha ficou com o arquivo no banco e deve ser migrada depois.

Ele também cria um índice em `chave_arquivo`. A coluna `conteudo` continua `NOT NULL`, porque o vazio (`''`) já cabe
na regra de hoje. Nenhuma linha existente muda e nada é apagado.

**Aplique o SQL antes de publicar esta versão.** O código novo lê e grava essas colunas.

## O passo do Zé no painel da Vercel

1. Abra o projeto do Frivo na Vercel e vá em **Storage**. Clique em **Create Database** (ou **Create Store**) e
   escolha **Blob**.
2. Dê um nome, por exemplo `frivo-arquivos`. Em **acesso**, escolha **Private**. Não escolha Public: os arquivos de
   clientes não podem ter endereço aberto. Se o painel pedir uma região, escolha a mesma das funções do projeto.
3. **Conecte** o armazenamento ao projeto do Frivo. A Vercel cria sozinha a variável de ambiente
   `BLOB_READ_WRITE_TOKEN`. Não copie o token para nenhum lugar: nem código, nem mensagem, nem print.
   - **Recomendação:** marque só **Production** no começo. As prévias e o ambiente local continuam funcionando sem o
     token, gravando no banco como hoje. Se quiser testar numa prévia antes, marque **Preview** também. É escolha do
     Zé (veja as perguntas no PR).
4. Faça um **Redeploy** da produção. A variável só vale para as publicações feitas depois de criada.

## Como conferir que ligou

1. Entre como dono do Frivo e abra **Empresas** (`/admin/empresas`). Abaixo do título aparece a linha:

   > Armazenamento de arquivos: **ligado** · N arquivos fora · N ainda no banco

   Ela mostra "desligado" enquanto a variável não existe.
2. Mande uma foto no chat de uma OS (ou anexe um arquivo numa OS) e recarregue **Empresas**. O número de
   "arquivos fora" deve subir em 1.
3. Abra a foto ou o anexo pela tela, como sempre. Ele deve aparecer igual.
4. Opcional, no banco: as linhas novas têm `chave_arquivo` preenchida e `conteudo = ''`.

   ```sql
   SELECT id, chave_arquivo IS NOT NULL AS fora, length(conteudo) AS bytes_no_banco, arquivo_pendente
   FROM os_comentarios_fotos ORDER BY criado_em DESC LIMIT 5;
   ```

Se o número de "arquivos fora" não subir, as linhas novas continuam com o arquivo no banco e marcadas como pendentes.
Ninguém perde nada nesse caso. Confira se a variável está em **Production** e se o redeploy foi feito depois de
conectar.

## Cuidado: desligar depois de ligado

Depois que os primeiros arquivos foram para fora do banco, **não apague o armazenamento e não desconecte o token**.
Sem o token, as gravações novas voltam para o banco, mas os arquivos que já estão fora deixam de abrir. A tela mostra
"Arquivo indisponível no momento". Eles voltam a abrir quando o token volta. Para voltar ao banco de verdade, seria
preciso copiar os arquivos de volta antes, e isso não está nesta leva.

## Onde está no código

- `lib/arquivos/chave.ts`: monta a chave (empresa no caminho, nome aleatório) e confere de quem ela é.
- `lib/arquivos/armazenamento.ts`: a interface única. Liga só quando `BLOB_READ_WRITE_TOKEN` existe.
- `lib/arquivos/vercel-blob.ts`: o Vercel Blob privado (gravar, ler, endereço assinado, apagar).
- `lib/arquivos/servidor.ts`: guardar e conferir, criar a linha sem deixar órfão, ler dos dois, a resposta das rotas.
- `lib/arquivos/diagnostico.ts`: a linha do super admin.
- `lib/arquivos/memoria.ts`: o armazenamento em memória dos testes, com falhas simuladas e expiração do endereço.
