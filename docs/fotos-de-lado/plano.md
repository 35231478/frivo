# Fotos de lado: corrigir as antigas

**Status:** só o plano e o script (`scripts/fotos-de-lado/corrigir.ts`). **Nada foi rodado em produção.** Alterar foto
de produção é decisão do Edione. Substitui a proposta P-12 ("Girar foto"), que foi recusada.

## Em resumo

- As fotos da câmera do app tiradas com o celular deitado, de **11/11 a 07/12/2026**, foram gravadas de lado.
- O arquivo **não diz** como o celular estava. Por isso nenhuma regra automática acerta sozinha qual foto girar nem
  para que lado.
- O plano:
  1. o script separa as **candidatas**;
  2. uma pessoa confere numa folha local, foto a foto (em pé, girar para a esquerda, girar para a direita);
  3. o script gira só as conferidas, em lotes pequenos, guardando o original.
- Tudo volta atrás com o manifesto da execução. Nada é apagado.

## Por que ficaram de lado (no código)

- Até o commit `529eba6c` (PR #473, "foto em pé"), as duas câmeras do app (`components/tecnico/camera-rapida.tsx` e
  `camera-sequencia.tsx`) desenhavam o quadro do vídeo como ele vinha:
  `quadro.width = video.videoWidth; quadro.height = video.videoHeight; drawImage(video, 0, 0, …)`.
- O app instalado fica travado em retrato (`public/manifest.json`: `"orientation": "portrait"`). Então o quadro do
  vídeo é **sempre retrato** (1080 × 1920), com o celular em pé ou deitado. Deitado, a cena entra de lado no quadro.
- Depois, a redução no aparelho deixa a foto com **900 × 1600** (desde 05/12, `reduzirFotoApp`) ou **720 × 1280**
  (antes, `FOTO_GALERIA`). As duas são **9:16 em retrato**.
- **O sentido.** A correção na origem (`lib/tecnico/orientacao-foto.ts`, `giroPelaGravidade`) mostra que acontecem
  os dois:
  - topo do celular para a esquerda: a foto precisa girar **270° no sentido horário** (90° para a esquerda);
  - topo para a direita: **90° no sentido horário**;
  - de ponta-cabeça: 180°.

  O arquivo antigo não guarda qual foi. Então **não existe um sentido único para todas**.

## Onde as fotos ficam e quem lê

Armazenamento: **Vercel Blob privado** (`lib/arquivos/vercel-blob.ts`), ligado pela variável `BLOB_READ_WRITE_TOKEN`.
A chave é `empresa/tipo/aaaa/mm/<32 hex>.jpg` e nunca é sobrescrita. Sem chave, a foto mora no próprio banco, como
data URL (base64).

| Tabela | O que é | Câmera do app? | Onde mora | Quem lê | Cópias guardadas (também giram) |
|---|---|---|---|---|---|
| `fotos_atendimento` | Antes, depois, item do checklist, foto do problema, câmera rápida | **Sim** | Banco (`url`). No armazenamento (`chave_arquivo`) só depois da migração R1 | `/api/fotos-atendimento/[id]` (escritório e app), relatório (página e PDF), proposta, IA, PMOC, diário de obra | `chave_miniatura` (o `?tam=mini`). Sem ela, a miniatura é feita na hora a partir da foto. |
| `os_anexos` | Fotos gerais da OS | **Sim** (câmera rápida "Geral", fotos gerais) | Armazenamento (`chave_arquivo`) ou banco (`conteudo`) | `/api/ordens/[id]/anexos/[anexoId]`, relatório | `chave_miniatura` existe, mas ainda não é gerada |
| `os_comentarios_fotos` | Fotos do chat | **Sim**, desde 06/12 (PR #442) | Armazenamento ou banco (`conteudo`) | Rota da foto; miniatura no escritório; app (miniatura guardada no aparelho) | `miniatura` (data URL no banco, feita no aparelho) e `chave_miniatura` |

Também mudam sozinhas, porque são feitas a partir da foto: o PDF guardado do relatório (`relatorio_pdfs`) é refeito
no próximo pedido, porque a versão dele é o sha256 do conteúdo, e o conteúdo leva as fotos.

Não foram afetadas (CERTO):
- **Fotos do veículo**: usam a câmera do app, mas o PR #475 entrou na master às 19:30:53 de 07/12, depois da
  correção (19:26:23). Nenhuma versão publicada gravou foto de veículo sem a correção.
- **Serviço extra, cupom da despesa, pausa, etiqueta, cadastro e ficha do equipamento.** Usam a câmera do sistema
  ou a galeria (`BotaoFoto`). O arquivo do celular traz a marca de orientação, e o app a aplica ao reduzir.
- **Assinaturas**: são desenho, não foto.

Ficam de lado e **não** são tocadas pelo script: as cópias que já saíram da foto.
- A foto copiada para uma proposta (`lib/orcamentos/anexos-server.ts`).
- O anexo da ocorrência automática do PMOC.
- PDFs e e-mails já enviados ao cliente.

## Como achar as afetadas: o que é certo e o que é suspeito

**(a) Marca de orientação (EXIF): CERTO que não existe.**
- Toda foto do app passa por canvas → JPEG (`processarFoto` → `reduzirImagem`), e o canvas não grava EXIF.
- O servidor guarda os bytes como chegam.
- Teste no Chromium, com o mesmo `lib/imagem-cliente.ts`:

  | Entrada | Saída |
  |---|---|
  | Foto 1600 × 900 com EXIF 6 (galeria) | 900 × 1600, em pé, sem EXIF |
  | Quadro 1080 × 1920 (câmera ao vivo) | 900 × 1600, sem EXIF |

- Conclusão: a marca não ajuda nem a achar nem a girar. Uma foto **com** EXIF de orientação não é deste problema, e o
  script não mexe nela.

**(b) Proporção.**
- CERTO: **paisagem não é deste problema.** A câmera do app só gravava paisagem quando a tela girava junto (aba do
  navegador sem a trava). Nesse caso o quadro já vinha deitado e a cena saía em pé.
- A foto de lado é **retrato 9:16**, não paisagem.
- SUSPEITO: o retrato 9:16 é o quadro do vídeo. Só que a foto tirada **em pé** também é retrato 9:16. A proporção
  separa as possíveis, mas não decide.
- Retrato 3:4 é mais provável da câmera do sistema. Alguns aparelhos, porém, entregam o vídeo em 3:4. Por isso esse
  retrato fica como "duvidosa", numa seção à parte.

**(c) Origem e período.**
- CERTO fora:
  - `os_anexos.origem = 'GALERIA'` (galeria);
  - `os_anexos.atividade_id` nulo (enviada pelo escritório);
  - chat com `os_comentarios.origem = 'ESCRITORIO'`.
- `fotos_atendimento` **não tem campo de origem**. Ali entram a câmera ao vivo, a câmera do sistema (quando a ao vivo
  não abre) e a tela de execução do escritório. Para essa tabela, a proporção é o sinal.
- Período (merge na master, horário de Brasília):

| Marco | PR | Commit (merge) | Quando |
|---|---|---|---|
| Começa: câmera rápida (`fotos_atendimento`, `os_anexos`) | #173 | `487eeda3` | 11/11/2026 12:24 |
| Câmera em sequência (botões de foto do equipamento) | #267 | `45c942d0` | 27/11/2026 07:43 |
| Fotos gerais pela câmera ao vivo | #427 | `b0113205` | 05/12/2026 17:49 |
| Começa no chat: câmera do chat | #442 | `d3ad75fe` | 06/12/2026 22:45 |
| **Corrigido na origem** ("foto em pé") | #473 | `529eba6c` (commits `a13af3f4`, `9c2ec9a9`) | 07/12/2026 19:26 |

- **Margem de 3 dias depois da correção** (até 10/12 19:26), por dois motivos:
  - o app que já estava aberto no celular segue com o código antigo até recarregar;
  - a foto tirada sem sinal sobe depois, e o `criado_em` é a hora em que chegou ao servidor.

  Na simulação, essas aparecem como "margem".

**(d) Outros sinais guardados.**
- Largura e altura **não estão no banco**: o script lê do arquivo.
- O nome do arquivo (chave) é aleatório e não diz nada. `tamanho` é só a quantidade de bytes.
- **QR da etiqueta (SUSPEITO, só dica).** Se a foto tem um QR legível, o script calcula o giro que deixa o QR em
  pé. A etiqueta costuma estar colada em pé, mas nem sempre. A dica aparece na folha; ela não decide.
- **Marca d'água**: não ajuda. Ela era desenhada depois, embaixo do quadro, igual nas duas posições.

## A regra proposta

1. **Candidatas (automático).** Entra a foto que cumpre tudo:
   - foi tirada pelo app (exclusões do item c);
   - está no período da tabela;
   - é JPEG sem marca de orientação;
   - está em retrato.

   Separadas em duas seções: **9:16** (quadro da câmera ao vivo) e **outro retrato** (duvidosa).
2. **Conferência (olho humano, para todas as candidatas).** A simulação gera a folha `conferir.html`, um arquivo
   local sem nada de fora:
   - cada foto tem quatro opções: "Em pé" (o padrão, não gira), "Girar para a esquerda" (270), "Girar para a
     direita" (90) e "De ponta-cabeça" (180);
   - a miniatura gira na tela ao escolher;
   - "Baixar decisoes.csv" gera a lista com `tabela,id,giro,sha256`.
3. **Aplicar só a lista conferida**, uma empresa por vez, com limite.
   - Antes de cada foto, o script confere que ela ainda é a mesma que a pessoa viu (sha256).
   - A foto de outra empresa, fora do período, da galeria ou do escritório é recusada, mesmo que esteja na lista.

Sem olho humano, a alternativa seria girar todas as 9:16 do período para um lado só. Isso deixaria de lado todas as
fotos tiradas em pé e todas as deitadas para o outro lado. **Não recomendado.**

## Exemplos com imagens de teste

Imagens geradas com as funções do próprio script (`girar`, `analisar`, `dicaDoQr`), numa cena de teste com
"TOPO DA CENA", uma seta para cima e um QR em pé. Não são fotos de clientes.

| O que é | Arquivo | Tamanho | 9:16? | EXIF | Dica do QR | Marca |
|---|---|---|---|---|---|---|
| Gravada pelo app antigo, celular deitado com o topo para a esquerda | [01](exemplos/01-gravada-celular-topo-para-esquerda.jpg) | 900 × 1600 | sim | nenhuma | 270 | não |
| Gravada pelo app antigo, celular deitado com o topo para a direita | [02](exemplos/02-gravada-celular-topo-para-direita.jpg) | 900 × 1600 | sim | nenhuma | 90 | não |
| Tirada com o celular em pé (certa) | [03](exemplos/03-tirada-em-pe.jpg) | 900 × 1600 | sim | nenhuma | 0 | não |
| A 01 depois de girar 270 (para a esquerda) | [04](exemplos/04-corrigida-girar-270.jpg) | 1600 × 900 | não | nenhuma | 0 | girada 270 |
| A 02 depois de girar 90 (para a direita) | [05](exemplos/05-corrigida-girar-90.jpg) | 1600 × 900 | não | nenhuma | 0 | girada 90 |

O que os exemplos mostram:
- A 01, a 02 e a 03 têm o **mesmo tamanho**, sem EXIF. Só olhando dá para saber qual está de lado e para que lado.
- A 01 e a 02 estão de lado para lados opostos, então pedem giros opostos.
- Depois de girar, a foto fica em pé, sem EXIF, e com a marca que impede girar de novo.

## Quantas são (consulta só de leitura)

O Edione roda no banco de produção. A consulta não muda nada. Ela conta, por tabela e por empresa, as fotos do app
no período. É o teto: a simulação diz quantas são retrato 9:16. Datas em UTC, como o banco guarda.

```sql
SELECT 'fotos_atendimento' AS tabela, f.empresa_id,
       count(*) FILTER (WHERE f.criado_em <= '2026-12-07 22:26:23') AS antes_da_correcao,
       count(*) FILTER (WHERE f.criado_em >  '2026-12-07 22:26:23') AS margem,
       count(*) FILTER (WHERE f.chave_arquivo IS NOT NULL)          AS no_armazenamento,
       min(f.criado_em) AS primeira, max(f.criado_em) AS ultima
FROM fotos_atendimento f
WHERE f.criado_em >= '2026-11-11 15:24:28' AND f.criado_em <= '2026-12-10 22:26:23'
GROUP BY f.empresa_id
UNION ALL
SELECT 'os_anexos', o.empresa_id,
       count(*) FILTER (WHERE a.criado_em <= '2026-12-07 22:26:23'),
       count(*) FILTER (WHERE a.criado_em >  '2026-12-07 22:26:23'),
       count(*) FILTER (WHERE a.chave_arquivo IS NOT NULL),
       min(a.criado_em), max(a.criado_em)
FROM os_anexos a
JOIN ordens_servico o ON o.id = a.ordem_servico_id
WHERE a.atividade_id IS NOT NULL AND a.origem IS DISTINCT FROM 'GALERIA' AND a.tipo LIKE 'image/%'
  AND a.criado_em >= '2026-11-11 15:24:28' AND a.criado_em <= '2026-12-10 22:26:23'
GROUP BY o.empresa_id
UNION ALL
SELECT 'os_comentarios_fotos', f.empresa_id,
       count(*) FILTER (WHERE f.criado_em <= '2026-12-07 22:26:23'),
       count(*) FILTER (WHERE f.criado_em >  '2026-12-07 22:26:23'),
       count(*) FILTER (WHERE f.chave_arquivo IS NOT NULL),
       min(f.criado_em), max(f.criado_em)
FROM os_comentarios_fotos f
JOIN os_comentarios c ON c.id = f.comentario_id
WHERE c.origem = 'APP'
  AND f.criado_em >= '2026-12-07 01:45:17' AND f.criado_em <= '2026-12-10 22:26:23'
GROUP BY f.empresa_id
ORDER BY 1, 2;
```

Por OS, para planejar a conferência (as OS com mais fotos primeiro):

```sql
SELECT a.ordem_servico_id, count(*) AS fotos_do_equipamento
FROM fotos_atendimento f
JOIN atividades_os a ON a.id = f.atividade_id
WHERE f.criado_em >= '2026-11-11 15:24:28' AND f.criado_em <= '2026-12-10 22:26:23'
GROUP BY a.ordem_servico_id
ORDER BY count(*) DESC
LIMIT 50;
```

**Quanto tempo.**
- Simular: cerca de 0,5 s por foto. Medido numa foto 900 × 1600: procurar o QR leva ~0,2 s, medir e fazer a
  miniatura da folha ~0,01 s; o resto é ler a foto do banco ou do armazenamento. 1.000 fotos dão uns 8 minutos.
- Conferir: cerca de 2 s por foto. 500 fotos dão uns 20 minutos.
- Aplicar: cerca de 1 a 2 s por foto. Girar leva ~0,04 s; o resto é ler a foto, fazer três gravações conferidas no
  armazenamento e uma atualização no banco. Uma rodada de 200 (o limite) leva uns 5 minutos.

## Riscos

- **Girar uma foto que estava em pé** (erro na conferência): desfaz pelo manifesto.
- **A marca d'água vai para a lateral.** Ela foi desenhada embaixo da foto de lado. Depois de girar, fica em pé ao
  longo de uma borda. Não dá para refazer: a data e a OS estão nos pixels.
- **Qualidade.** A foto é regravada (JPEG, qualidade 90). A perda é pequena, mas existe. O original fica guardado.
- **Cache: a foto girada pode demorar a aparecer.** O endereço da foto não muda, então quem já viu a foto pode
  continuar vendo a versão antiga por um tempo:

  | Onde | Por quanto tempo |
  |---|---|
  | `fotos_atendimento` no armazenamento | até 30 dias |
  | `fotos_atendimento` no banco | até 1 dia |
  | Miniatura do chat no escritório | até 1 ano |
  | Conversa do chat guardada no aparelho do técnico | até a conversa ser baixada de novo |
  | Imagens guardadas pelo app do técnico | o mesmo prazo do navegador (linhas de cima) |

  O banco e os arquivos ficam certos na hora. O que demora é só o que já está guardado em cada navegador ou celular.
  Pedido para outra sessão: um `?v=` com o sha256 curto no endereço das fotos.
- **Cópias fora do alcance** continuam de lado: as cópias que já saíram (proposta, ocorrência do PMOC, PDF enviado).
- **Espaço.** Cada foto girada deixa três arquivos sem uso no armazenamento: o original, a cópia e a miniatura antiga.
  São uns 300 KB por foto. Nada é apagado; apagar é outra decisão.
- **A linha muda no meio** (alguém tirou ou legendou a foto): o script não toca nela e diz por quê.

## Como desfazer

- Cada execução com `--aplicar` cria uma pasta com:
  - `manifesto.jsonl`: uma linha por foto girada, com as chaves e o sha256 de antes e de depois;
  - `originais/`: os bytes originais e os campos da linha como estavam.
- `--desfazer <pasta>/manifesto.jsonl --aplicar` devolve cada foto ao original byte a byte e confere o sha256 lido de
  volta.
  - Só volta a foto que ainda está como o script deixou. Se alguém mexeu depois, ela fica como está.
  - Rodar o desfazer duas vezes não muda nada.
- Sem a pasta `originais/`, ainda dá para voltar as fotos de `fotos_atendimento` e `os_anexos`:
  - a chave antiga continua no armazenamento;
  - a cópia do original foi gravada numa chave nova e conferida.

  As do chat precisam da pasta, porque a miniatura delas só está lá. **Guardar a pasta da execução.**

## Como rodar

Sempre por empresa (`--empresa`), com `DATABASE_URL` e `BLOB_READ_WRITE_TOKEN` de produção no ambiente. O script
recusa rodar sem as duas. Nunca na linha de comando, nunca em print. Sem `--aplicar`, nada é gravado.

```bash
export NODE_ENV=production
S="npx vite-node --config vitest.config.ts scripts/fotos-de-lado/corrigir.ts --"

# 1. Simular (não grava nada): gera simulacao.csv, simulacao.json e conferir.html numa pasta nova
$S --empresa <empresa_id>

# 2. Conferir: abrir conferir.html no navegador, marcar o giro de cada foto, "Baixar decisoes.csv"

# 3. Aplicar num lote pequeno e conferir na tela do escritório
$S --empresa <empresa_id> --aplicar --decisoes decisoes.csv --limite 5 | tee aplicar-1.log

# 4. Aplicar o resto (a lista pode ser a mesma: o que já foi girado é pulado)
$S --empresa <empresa_id> --aplicar --decisoes decisoes.csv --limite 200 | tee aplicar-2.log

# Desfazer (simular primeiro, depois com --aplicar)
$S --empresa <empresa_id> --desfazer fotos-de-lado-saida/<pasta>/manifesto.jsonl
$S --empresa <empresa_id> --desfazer fotos-de-lado-saida/<pasta>/manifesto.jsonl --aplicar
```

Opções:

| Opção | O que faz |
|---|---|
| `--de` / `--ate` | Período (ISO). Padrão: o da tabela acima. |
| `--tabela fotos_atendimento,os_anexos,os_comentarios_fotos` | Só essas tabelas. |
| `--limite N` | Na simulação, no máximo N fotos. No aplicar, padrão 20 e no máximo 200. |
| `--lote N` | Fotos por vez (padrão 10). |
| `--saida <pasta>` | Onde gravar os arquivos da execução. |
| `--sem-miniaturas` | A folha sai sem as imagens. |

A pasta `fotos-de-lado-saida/` tem fotos de clientes e fica fora do git.

**SQL:** nenhum. A marca de "já girada" fica no próprio arquivo, num comentário JPEG que nenhum visualizador mostra.
O registro do que foi feito fica no manifesto. Nenhuma coluna nova.
