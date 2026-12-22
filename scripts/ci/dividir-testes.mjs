#!/usr/bin/env node
/**
 * Divide os arquivos de teste entre os shards do CI pelo TEMPO, e não pela contagem.
 *
 * O `vitest --shard=i/N` reparte por número de arquivos; como um arquivo leva 0 s e outro 47 s, os 6 shards saíam
 * desiguais: de 7 a 10 min de teste (rodada de 22/12). Aqui cada arquivo pesa o tempo medido no CI
 * (tests/duracoes-testes.json, mediana de 4 rodadas) mais um custo fixo por arquivo (importar e preparar), e a divisão
 * é gulosa: do mais pesado ao mais leve, cada um vai para o shard mais leve até ali. Todo arquivo cai em exatamente
 * um shard; arquivo novo, sem medida, entra com a mediana. A ordem é determinística (o mesmo commit dá os mesmos shards).
 *
 * Uso:
 *   node scripts/ci/dividir-testes.mjs 3 6          → os arquivos do shard 3 de 6, um por linha
 *   node scripts/ci/dividir-testes.mjs --resumo 6   → o peso previsto de cada shard
 * Atualizar as medidas: node scripts/ci/atualizar-duracoes.mjs <id da rodada do CI> (lê os logs pelo gh).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const CUSTO_FIXO_MS = 600; // importar o arquivo e preparar o ambiente (collect/setup médio por arquivo no CI)
// O `prisma db push` de cada teste com Postgres virou SQL (tests/unit/helpers/schema-rapido.ts): ~2,5 s a menos.
// As medidas antigas ainda trazem esse tempo; até serem atualizadas, ele sai da conta.
export const ECONOMIA_SCHEMA_MS = 2500;
const PUSH_PADRAO = '["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"]';

/** Os arquivos que o vitest roda (vitest.config.ts › include: tests/unit/**\/*.test.ts), relativos à raiz. */
export function arquivosDeTeste(raiz = RAIZ) {
  const saida = [];
  const andar = (dir) => {
    for (const e of fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) andar(rel);
      else if (e.name.endsWith(".test.ts")) saida.push(rel);
    }
  };
  andar("tests/unit");
  return saida.sort();
}

/** O peso de cada arquivo, em ms. */
export function pesos(arquivos, medidas, lerArquivo = (a) => fs.readFileSync(path.join(RAIZ, a), "utf8")) {
  const conhecidos = arquivos.map((a) => medidas[a]).filter((v) => typeof v === "number").sort((x, y) => x - y);
  const mediana = conhecidos.length ? conhecidos[Math.floor(conhecidos.length / 2)] : 1000;
  return new Map(arquivos.map((a) => {
    let ms = typeof medidas[a] === "number" ? medidas[a] : mediana;
    if (typeof medidas[a] === "number" && ms > ECONOMIA_SCHEMA_MS && lerArquivo(a).includes(PUSH_PADRAO)) ms -= ECONOMIA_SCHEMA_MS;
    return [a, ms + CUSTO_FIXO_MS];
  }));
}

/** Divide em `n` shards pelo peso (guloso: maior primeiro, no shard mais leve). Devolve [{ arquivos, peso }]. */
export function dividir(peso, n) {
  const shards = Array.from({ length: n }, () => ({ arquivos: [], peso: 0 }));
  const ordem = [...peso.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [arquivo, ms] of ordem) {
    let alvo = 0;
    for (let i = 1; i < n; i++) if (shards[i].peso < shards[alvo].peso) alvo = i;
    shards[alvo].arquivos.push(arquivo);
    shards[alvo].peso += ms;
  }
  for (const s of shards) s.arquivos.sort();
  return shards;
}

export function lerMedidas(raiz = RAIZ) {
  const arq = path.join(raiz, "tests/duracoes-testes.json");
  return fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const resumo = args[0] === "--resumo";
  const [i, n] = (resumo ? [1, args[1]] : args).map(Number);
  if (!Number.isInteger(n) || n < 1 || (!resumo && (!Number.isInteger(i) || i < 1 || i > n))) {
    console.error("uso: dividir-testes.mjs <shard> <total>   |   dividir-testes.mjs --resumo <total>");
    process.exit(2);
  }
  const shards = dividir(pesos(arquivosDeTeste(), lerMedidas()), n);
  if (resumo) shards.forEach((s, k) => console.log(`shard ${k + 1}/${n}: ${s.arquivos.length} arquivos, ${(s.peso / 1000).toFixed(0)} s previstos`));
  else process.stdout.write(shards[i - 1].arquivos.join("\n") + "\n");
}
