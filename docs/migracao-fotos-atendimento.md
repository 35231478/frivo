# Fotos do atendimento: levar as antigas para o armazenamento de arquivos

**Status:** só o plano e o script. **Nada foi rodado.** Alterar dado de produção é decisão do dono.

## O que já muda com o PR R1 (sem rodar nada daqui)

- O SQL `prisma/sql/2027-04-12_fotos_atendimento_arquivo.sql` só acrescenta colunas em `fotos_atendimento`
  (`chave_arquivo`, `chave_miniatura`, `sha256`, `tamanho`, `arquivo_pendente`) e um índice. Nenhuma linha muda.
- Foto **nova** do atendimento (depois que a sessão do App ligar a gravação em `adicionarFoto`): vai para o
  armazenamento com uma miniatura, e a linha fica com a chave e a `url` vazia. Sem o armazenamento, ou se ele falhar,
  a foto vai para o banco como hoje, marcada `arquivo_pendente`.
- Toda leitura (relatório, PDF, galeria, diário da obra, proposta, IA, ocorrência do PMOC) lê dos dois lugares.

As fotos **antigas** continuam no banco e continuam abrindo. Este plano é para liberar o espaço que elas ocupam.

## A ordem dos passos

| Passo | O que faz | Muda dado? | Volta atrás |
|---|---|---|---|
| 0. Prévia | Os SELECTs abaixo: quantas fotos e quanto espaço, por empresa | Não | — |
| 1. Simular a cópia | `--copiar` sem `--aplicar` | Não | — |
| 2. Copiar (Fase 2) | Envia cada foto e a miniatura, confere e grava a chave. **A `url` continua no banco** | Sim, só as colunas novas | Volta A |
| 3. Observar | Algumas semanas usando o sistema. As fotos copiadas já são lidas do armazenamento | Não | — |
| 4. Simular a limpeza | `--limpar` sem `--aplicar`: confere cada foto de novo e diz quanto libera | Não | — |
| 5. Cópia do banco | Criar uma branch do Neon antes de limpar | Não | — |
| 6. Limpar (Fase 3) | Confere de novo e esvazia a `url` das fotos conferidas | **Sim, apaga o conteúdo do banco** | Volta B |
| 7. Recuperar o espaço | `VACUUM` da tabela (o espaço só volta depois dele) | Não | — |

Sempre comece por **uma empresa** (`--empresa`) e um **limite** pequeno (`--limite 20`). Confira na tela algumas fotos
dessa empresa e só depois rode para todas.

## Comandos

Rodar com a `DATABASE_URL` e o `BLOB_READ_WRITE_TOKEN` da produção no ambiente (nunca na linha de comando, nunca em
print). Sem `--aplicar` é só simulação: nada é gravado no banco nem no armazenamento. `NODE_ENV=production` deixa o
log só com as linhas do script (sem as consultas do Prisma).

```bash
export NODE_ENV=production

# 1. simular a cópia de uma empresa
npx vite-node --config vitest.config.ts scripts/migrar-fotos-atendimento.ts -- --copiar --empresa <empresa_id> --limite 20

# 2. copiar de verdade (depois, sem --limite; pode repetir: continua de onde parou)
npx vite-node --config vitest.config.ts scripts/migrar-fotos-atendimento.ts -- --copiar --empresa <empresa_id> --aplicar | tee copiar.log

# 4. simular a limpeza
npx vite-node --config vitest.config.ts scripts/migrar-fotos-atendimento.ts -- --limpar --empresa <empresa_id>

# 6. limpar de verdade (só depois da branch do Neon)
npx vite-node --config vitest.config.ts scripts/migrar-fotos-atendimento.ts -- --limpar --empresa <empresa_id> --aplicar | tee limpar.log
```

Opções: `--empresa a,b` (ou repetida), `--limite N` (no máximo N fotos nesta rodada), `--lote N` (fotos lidas por vez,
padrão 20). Cada foto sai numa linha do log, sem o conteúdo da foto. No fim sai o resumo por empresa. Se alguma
falhou, o comando termina com erro e é só rodar de novo: ele pega o que ainda falta.

### O que o script confere

- **Copiar:** envia os mesmos bytes que estão na `url` (sem reduzir), lê de volta e compara tamanho e sha256. Só então
  grava a chave, e só se a linha ainda está sem chave. Se a linha foi apagada no meio, o arquivo enviado é apagado.
  Foto que não é imagem em data URL fica no banco, e o log diz por quê.
- **Limpar:** só esvazia a `url` quando, ao mesmo tempo, (a) a chave é da empresa da linha, (b) o arquivo lido agora do
  armazenamento tem o tamanho e o sha256 gravados na linha, (c) os bytes da `url` têm esse mesmo sha256, e (d) a `url`
  se refaz idêntica a partir do arquivo. Qualquer diferença: a foto fica no banco.
- **Idempotente e retomável:** quem decide o que falta é o estado da linha. Rodar duas vezes não copia duas vezes nem
  muda o que já foi feito.

## Prévia para o dono aprovar (só leitura)

Quantas fotos ainda estão no banco e quanto ocupam, por empresa. `bytes_texto` é o tamanho do texto (base64);
`bytes_no_disco` é o que o PostgreSQL guarda de fato (o TOAST comprime um pouco).

```sql
SELECT f.empresa_id,
       coalesce(e."nomeFantasia", e.nome)                        AS empresa,
       count(*)                                                  AS fotos_no_banco,
       pg_size_pretty(sum(octet_length(f.url))::bigint)          AS bytes_texto,
       pg_size_pretty(sum(pg_column_size(f.url))::bigint)        AS bytes_no_disco,
       min(f.criado_em)::date                                    AS mais_antiga,
       max(f.criado_em)::date                                    AS mais_nova
FROM fotos_atendimento f
JOIN empresas e ON e.id = f.empresa_id
WHERE f.chave_arquivo IS NULL AND f.url LIKE 'data:%'
GROUP BY f.empresa_id, coalesce(e."nomeFantasia", e.nome)
ORDER BY sum(pg_column_size(f.url)) DESC;
```

Depois da cópia, antes de limpar: o que já tem chave e ainda ocupa o banco (é o que a limpeza libera).

```sql
SELECT f.empresa_id,
       count(*)                                           AS copiadas_ainda_no_banco,
       pg_size_pretty(sum(pg_column_size(f.url))::bigint) AS libera_no_disco
FROM fotos_atendimento f
WHERE f.chave_arquivo IS NOT NULL AND f.url <> ''
GROUP BY f.empresa_id
ORDER BY sum(pg_column_size(f.url)) DESC;
```

O tamanho da tabela inteira, antes e depois:

```sql
SELECT pg_size_pretty(pg_total_relation_size('fotos_atendimento')) AS tabela_com_toast;
```

## Quanto espaço libera

- A cópia (passo 2) **não libera nada**: ela só acrescenta a chave. O banco cresce alguns bytes por linha.
- A limpeza (passo 6) libera o `bytes_no_disco` da prévia: praticamente todo o tamanho da tabela. Exemplo: a OS-4471
  do teste de campo tinha 99 fotos com 33 MB; no banco, em base64, são ~44 MB de texto.
- O espaço só volta a ser usado depois do `VACUUM` (passo 7). Para devolver o espaço ao disco de vez é preciso
  `VACUUM FULL fotos_atendimento`, que trava a tabela enquanto roda: fazer fora do horário de trabalho.
- No armazenamento, cada foto ocupa o tamanho do arquivo (sem os 33% do base64) mais ~20 KB da miniatura.

## Como voltar atrás

- **Volta A, depois da cópia e antes da limpeza:** nada precisa voltar para o banco, a `url` ainda está lá. Rodar o script
  com `--restaurar --aplicar` (por empresa) tira as chaves dessas linhas, e a leitura volta a ser do banco.
- **Volta B, depois da limpeza:** `--restaurar --aplicar` lê cada foto do armazenamento, confere o sha256 e devolve a foto
  para a `url`, tirando as chaves. Isso precisa do armazenamento ligado. Se ele não existir mais, o caminho é a branch
  do Neon criada no passo 5.
- Os arquivos **não são apagados** do armazenamento em nenhum passo. Apagar arquivo é outra decisão.
- Fotos novas gravadas depois do PR já nascem no armazenamento. O `--restaurar` também as traz para o banco, se
  for preciso voltar tudo.

## Cuidados

- Não desligar o armazenamento depois da cópia: as fotos novas e as limpas deixam de abrir até ele voltar.
- Rodar em horário de pouco uso. Cada foto leva uma leitura e uma escrita no armazenamento. Com lote 20, o banco recebe
  poucas consultas por vez.
- O script recusa `--aplicar` com o armazenamento desligado.
