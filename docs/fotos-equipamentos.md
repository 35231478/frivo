# Fotos dos equipamentos

Leva com duas partes. Primeiro, a foto do equipamento sai do banco e vai para o armazenamento de arquivos (`lib/arquivos`, Vercel Blob privado). Segundo, uma nova importação na Implantação, **Fotos dos equipamentos**, que baixa as fotos a partir de links numa planilha.

**SQL: nenhum.** A referência ao arquivo fica na mesma coluna `equipamentos.fotos` (`text[]`), ao lado das data URLs que já existem. O lote da importação usa as tabelas de lote que já existem. Nenhum dado existente é convertido ou alterado.

## 1. Onde a foto fica

| Situação | O que vai para `equipamentos.fotos` |
|---|---|
| Com `BLOB_READ_WRITE_TOKEN` (Produção e Preview) | `arquivo:<empresa>/equipamento-foto/aaaa/mm/<32 hex>.jpg` |
| Sem token (desenvolvimento) | `data:image/jpeg;base64,…`, como antes |
| Foto antiga (data URL) | Fica **exatamente** como está; nada é convertido |

- **Redução no servidor** (`lib/arquivos/foto-reduzir.ts`): aplica a rotação do EXIF e descarta os metadados (EXIF/GPS). O lado maior vai até 800 px e o arquivo fica em ~60 KB. A qualidade do JPEG desce em degraus até caber, e fundo transparente vira branco.
  - Por que JPEG e não WebP: o pdf-lib não lê WebP, e JPEG funciona em todo lugar.
  - O que o servidor não consegue abrir (ex.: HEIC no cadastro) é guardado como veio.
- **Leitor** (feito primeiro, isolado, para o Portal usar):
  - `lib/arquivos/foto-equipamento-ref.ts` é puro e pode rodar no navegador. Expõe `srcDaFoto`, `srcsDasFotos` e `ROTA_FOTO.escritorio`/`ROTA_FOTO.portal`.
  - `lib/arquivos/foto-equipamento.ts` é a parte do servidor. Expõe `lerFotoEquipamento`, `escolherFoto` e `respostaFotoEquipamento`.
  - Uma data URL vai direto para o `<img>`. Um valor `arquivo:` vira `/api/…/foto?f=<id>`, e o id acha a foto mesmo depois de reordenada.
- **Rotas**:
  - `GET /api/equipamentos/[id]/foto` (escritório).
  - `GET /api/portal/equipamentos/[id]/foto` (portal): exige sessão do portal, a permissão `verEquipamentos` e um equipamento ativo de uma unidade do cliente da sessão.
  - Nas duas, outra empresa recebe 404 e armazenamento fora do ar recebe 503 sem cache.
- **Telas que mostram foto**: ficha (formulário + galeria), perfil do equipamento, lista de equipamentos (miniatura) e portal.
  - O app do técnico só **grava** foto (cadastro em campo, pelo mesmo caminho novo); ele não exibe as fotos salvas.
  - Relatórios e PDFs não leem `Equipamento.fotos`.
- **Editar e salvar** (`prepararFotosEquipamento`):
  - A foto que já estava (nos dois formatos) é mantida exatamente como está.
  - Uma data URL nova é validada pelos bytes, reduzida e guardada.
  - Um `arquivo:` que não era deste equipamento é recusado.
  - Se o banco falhar, o arquivo enviado é apagado, para não ficar órfão.

## 2. Importação "Fotos dos equipamentos" (Implantação)

Fica em Configurações › Empresa › Implantação, na etapa **Fotos dos equipamentos**, logo depois de Equipamentos. A etapa é **opcional**.

- **Planilha** (CSV/XLSX): `numero_serie` (ou `patrimonio`) e `url_foto`.
  - O equipamento é procurado primeiro pelo número **exato** (só as pontas aparadas) e só depois pelo normalizado: sem espaço, hífen, ponto ou barra, e em maiúsculas. Assim `9000-01` e `9.000 01`, de clientes diferentes, não dão repetido.
  - A planilha exportada do Field entra direto: os cabeçalhos dela (Número de Série, Url da Imagem, QR Code, Tag de identificação) e **todas as abas** (uma por tipo de equipamento). Aba sem as colunas fica de fora, e a prévia diz qual.
  - Linha sem foto é pulada, sem virar erro.
  - O modelo e as instruções podem ser baixados na própria etapa.
- **Prévia**: nada é baixado nem gravado. Cada linha cai numa situação:
  - **achado**;
  - **não achado**;
  - **repetido**: a mesma foto já apareceu na planilha, ou já foi importada, ou a chave está em mais de um equipamento;
  - **link com erro**: a forma do link (o download em si só acontece ao gravar);
  - **sem espaço**: o equipamento ficaria com mais de 5 fotos.
- **Download** (`lib/arquivos/baixar-imagem.ts`):
  - Só https, sem usuário/senha e sem porta. Máximo de 5 MB (pelo Content-Length e contando os bytes no meio da transferência). Prazo total de 10 s.
  - O tipo é conferido pelos **bytes** (JPEG/PNG/WebP/GIF); HEIC é recusado.
  - **SSRF**: o DNS é resolvido antes, e basta um endereço interno ou reservado na resposta para recusar. A conexão vai para o IP conferido, sem uma segunda consulta ao DNS. Cada redirecionamento (no máximo 3) passa pelas mesmas regras.
- **Gravar em lotes de 6 linhas** com barra de progresso e a opção "Parar depois deste lote".
  - A cada lote, o servidor analisa a planilha de novo.
  - Todas as chamadas entram no **mesmo** lote da Implantação.
  - Se o equipamento já tem foto, a nova vira a **primeira** e a antiga continua. Várias fotos do mesmo equipamento entram na ordem da planilha.
  - O `atualizado_em` do equipamento não muda.
  - Reenviar o mesmo lote não duplica a foto.
- **Desfazer** (Implantação › Importações): tira só as fotos que o lote pôs. As outras fotos, e a ordem delas, ficam. Precisa de Equipamentos › Editar.
- **Permissão para importar**: Equipamentos › Editar, com o módulo de equipamentos ligado.

## Decisões de produto

1. **Formato `arquivo:<chave>` dentro de `fotos`**: sem coluna nova e sem SQL. Os dois formatos convivem, e a foto antiga nunca é convertida.
2. **JPEG, não WebP**: o PDF (pdf-lib) e qualquer leitor conseguem abrir.
3. **Sempre reduz**, mesmo sem token. Sem token, a foto reduzida vai para o banco como data URL, menor que antes.
4. **O que o servidor não consegue reduzir** (HEIC) é guardado como veio no cadastro. Na importação, o HEIC é recusado com o motivo.
5. **`arquivo:` estranho ao salvar é recusado**: ninguém consegue "pegar" a foto de outro equipamento pelo formulário.
6. **A importação não mexe em `atualizado_em`**: o lote da planilha de equipamentos continua podendo ser desfeito. A miniatura da lista agora segue a identidade da capa, não a data.
7. **Desfazer não apaga o arquivo do armazenamento**, como em todo o `lib/arquivos` nesta fase.
8. **A etapa é opcional**: não conta no progresso nem vira a "próxima". Quem já está em 100% continua em 100%.
9. **"Repetido"** junta três casos: a mesma foto repetida na planilha, a foto já importada antes (e que continua no equipamento) e a chave ambígua. Também criamos uma 5ª situação, **sem espaço**, para o limite de 5 fotos, que já existia.
10. **Links diferentes para o mesmo equipamento = várias fotos**, na ordem da planilha.
11. **A busca é em todos os equipamentos da empresa**. Se a chave está em dois e só um está ativo, a foto vai para o ativo; se não dá para decidir, a linha fica como repetido (ambígua).
12. **A prévia confere só a forma do link**. Baixar milhares de fotos para mostrar a prévia seria lento; o erro do download aparece no resultado, linha a linha.
13. **Permissões**: importar exige Equipamentos › Editar com o módulo ligado. O desfazer segue o lote (Configurações › Gerenciar) e, para tirar a foto, também Equipamentos › Editar.
14. **Aviso**: o script avulso antigo `prisma/sql/2026-10-22_limpeza_fotos_senha.sql` mantém só valores `data:image`. Se fosse rodado de novo, apagaria as referências `arquivo:`. **Não rode de novo** (ele não foi alterado).

## Testes

- `tests/unit/foto-equipamento-leitor.test.ts`: o leitor (os dois formatos, empresa, armazenamento fora do ar, cabeçalhos).
- `tests/unit/foto-equipamento-gravar-pg.test.ts`:
  - a redução;
  - ligado e desligado;
  - editar e salvar com os dois formatos;
  - recusa de `arquivo:` estranho;
  - nenhum arquivo órfão;
  - rotas do escritório e do portal;
  - o `<img>` certo em cada tela.
- `tests/unit/baixar-imagem.test.ts`: um servidor HTTPS de verdade, local. Cobre a forma do link, IPs internos, a conexão no IP conferido, redirecionamentos, tamanho, prazo e tipo pelos bytes.
- `tests/unit/fotos-equipamentos-importacao.test.ts`: a análise (as 5 situações, normalização, ambiguidade, limite de 5) e a etapa opcional.
- `tests/unit/fotos-equipamentos-importacao-pg.test.ts`:
  - prévia;
  - gravação em lotes num só lote da Implantação;
  - capa nova com a foto antiga mantida, e outra empresa sem nenhuma mudança;
  - `atualizado_em` igual;
  - reenvio sem duplicar a foto;
  - ligado e desligado;
  - desfazer só do lote;
  - limite de 5 fotos;
  - permissão e módulo.

## 3. Importação "Etiquetas QR dos equipamentos" (Implantação)

Etapa opcional, logo depois da de fotos, com o mesmo assistente e a mesma leitura da planilha (`lib/importacao/planilha-equipamentos.ts`). Serve para a etiqueta de outro sistema, já colada no aparelho, abrir o equipamento no Frivo. **SQL: nenhum.**

- **Planilha**: `numero_serie` (ou `patrimonio`) e `qr_code`, o UUID puro ou um link que termina nele. O UUID vai em minúsculas para `qrcodes.token_publico`; o código sai do contador normal (QR-n) e a etiqueta já nasce no equipamento.
- **Prévia**: achado; não achado; número repetido; já tem etiqueta (não é trocada); QR Code em uso; QR Code com erro (não é UUID).
  - O token é único no sistema todo. A mensagem de "em uso" é a mesma para a etiqueta desta empresa e para a de outra.
  - Na dúvida não grava: o mesmo número em linhas com QR Codes diferentes, ou o mesmo QR Code em dois equipamentos da planilha.
- **Gravar em lotes de 100 linhas**. Reenviar não duplica: a etiqueta que já está no equipamento conta como feita.
- **Desfazer**: tira só as etiquetas que o lote pôs e que ninguém mudou depois (soltou, trocou de equipamento, inativou ou cancelou).
- **Permissão**: Equipamentos › Editar, com os módulos Equipamentos e QR Codes ligados.
