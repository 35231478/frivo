/**
 * P-14 — o SQL da cor do tipo de OS (dado existente, arquivo separado, NÃO roda sozinho) rodado de verdade num
 * PostgreSQL descartável, com o schema de hoje e tipos fictícios de duas empresas:
 *  - 2027-05-06_tipo_os_cor_paleta_conferir.sql: só leitura; o "(total)" é o número de tipos que mudam, por empresa;
 *    o de-para linha a linha; depois do UPDATE, total 0;
 *  - 2027-05-06_tipo_os_cor_paleta_aplicar.sql: troca só a cor proibida, pela MESMA regra do código
 *    (lib/os/cor-tipo-os › corPermitidaTipoOs), conferida em 4.096 cores e nas divisas das faixas; ativos e inativos;
 *    nenhuma outra coluna muda; rodar de novo não muda nada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-tipo-os-cor-paleta --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { corPermitidaTipoOs, familiaProibida } from "@/lib/os/cor-tipo-os";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const CONFERIR = path.join(RAIZ, "prisma/sql/2027-05-06_tipo_os_cor_paleta_conferir.sql");
const APLICAR = path.join(RAIZ, "prisma/sql/2027-05-06_tipo_os_cor_paleta_aplicar.sql");
const SCHEMA = `teste_p14_cor_tipo_os_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

const MAX_SAIDA = 64 * 1024 * 1024;
const envDo = (schema: string) => ({ ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` });
const argsPsql = (args: string[]) => [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-F", "|", ...args];

/**
 * O preparo roda sem travar o processo do teste. Num shard carregado do CI ele passa de 60 s (24 s na master, 105 s
 * num PR) e, síncrono, o vitest derruba a rodada inteira com "Timeout calling onTaskUpdate", mesmo com tudo verde.
 */
function rodar(cmd: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string } = {}) {
  return new Promise<string>((ok, falha) => {
    const p = execFile(cmd, args, { cwd: opts.cwd, env: opts.env, encoding: "utf8", maxBuffer: MAX_SAIDA }, (erro, saida, saidaErro) =>
      erro ? falha(new Error(`${erro.message}\n${saidaErro}`)) : ok(saida));
    p.stdin?.end(opts.input ?? "");
  });
}

function psql(args: string[], input?: string, schema = SCHEMA) {
  return execFileSync("psql", argsPsql(args), { env: envDo(schema), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: MAX_SAIDA, input }).trim();
}
const psqlNoPreparo = async (args: string[], input?: string) => (await rodar("psql", argsPsql(args), { env: envDo(SCHEMA), input })).trim();
/** A consulta vai pela entrada padrão (o INSERT das 4.096 cores passa do limite de um argumento) */
const sql = (q: string) => psql(["-f", "-"], q);
const sqlNoPreparo = (q: string) => psqlNoPreparo(["-f", "-"], q);
/** As linhas de cada consulta do conferir, separadas (o psql -At junta tudo; a consulta 2 começa depois do "(total)") */
async function conferir() {
  const linhas = (await psqlNoPreparo(["-f", CONFERIR])).split("\n").filter(Boolean);
  const fim = linhas.findIndex((l) => l.startsWith("(total)|"));
  return { resumo: linhas.slice(0, fim + 1), dePara: linhas.slice(fim + 1) };
}

// As cores fictícias: a grade de 16 tons por canal (4.096), as de fábrica, as do seletor, as divisas e textos que não são cor
const hex2 = (n: number) => n.toString(16).padStart(2, "0");
const GRADE: string[] = [];
for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) GRADE.push(`#${hex2(r)}${hex2(g)}${hex2(b)}`);
const AVULSAS = [
  "#22c55e", "#ef4444", "#f59e0b", "#0d9488", "#3b82f6", "#8b5cf6", "#06b6d4", "#14b8a6", "#15803D", "#B45309", "#B42318", "#A16207",
  "#0F766E", "#0E7490", "#4338CA", "#BE185D", "#ff6937", "#d7ff0f", "#37ffcd", "#00ffff", "#ff3769", "#5a8060", "#5a8160",
  " #EF4444 ", "#f00", "#0f0a", "#22c55e80", "red", "", "#12",
];

describe.skipIf(!URL)("SQL P-14: cor do tipo de OS na paleta (PostgreSQL real)", () => {
  let antes: Awaited<ReturnType<typeof conferir>>;
  let depois: Awaited<ReturnType<typeof conferir>>;
  let saidaUpdate = "";
  let segundaRodada = "";
  const esperado = new Map<string, { antiga: string; nova: string }>();

  beforeAll(async () => {
    await rodar("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    await rodar(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) },
    });
    await sqlNoPreparo(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES
      ('e1', 'Clima (fictícia)', '12.345.678/0001-90', 'e1@x.exemplo', now()), ('e2', 'Outra (fictícia)', '98.765.432/0001-10', 'e2@x.exemplo', now())`);
    // e1: os tipos de fábrica antigos (um inativo) e uma atividade; e2: a grade e as avulsas
    await sqlNoPreparo(`INSERT INTO "tipos_os" ("id", "empresa_id", "nome", "cor", "ativo", "descricao") VALUES
      ('fPrev', 'e1', 'Manutenção Preventiva', '#22c55e', true, 'desc'), ('fCorr', 'e1', 'Manutenção Corretiva', '#ef4444', true, null),
      ('fPmoc', 'e1', 'PMOC', '#0d9488', false, null), ('fOrc', 'e1', 'Orçamento/Vistoria', '#f59e0b', true, null),
      ('fInst', 'e1', 'Instalação', '#3b82f6', true, null), ('fVis', 'e1', 'Visita Técnica', '#8b5cf6', true, null),
      ('fPet', 'e1', 'Limpeza', '#0E7490', true, null)`);
    await sqlNoPreparo(`SET session_replication_role = replica;
      INSERT INTO "atividades_os" ("id", "empresa_id", "ordem_servico_id", "titulo", "tipo_os_id", "atualizado_em") VALUES
        ('a1', 'e1', 'os1', 'Preventiva', 'fPrev', now()), ('a2', 'e1', 'os1', 'Preventiva', 'fPrev', now())`);
    const todas = [...GRADE, ...AVULSAS];
    const valores = todas.map((c, i) => `('g${i}', 'e2', 'Tipo ${i}', '${c}')`).join(",");
    await sqlNoPreparo(`INSERT INTO "tipos_os" ("id", "empresa_id", "nome", "cor") VALUES ${valores}`);
    todas.forEach((c, i) => esperado.set(`g${i}`, { antiga: c, nova: familiaProibida(c) ? corPermitidaTipoOs(c)! : c }));
    for (const [id, c] of [["fPrev", "#22c55e"], ["fCorr", "#ef4444"], ["fPmoc", "#0d9488"], ["fOrc", "#f59e0b"], ["fInst", "#3b82f6"], ["fVis", "#8b5cf6"], ["fPet", "#0E7490"]]) {
      esperado.set(id, { antiga: c, nova: familiaProibida(c) ? corPermitidaTipoOs(c)! : c });
    }
    await sqlNoPreparo(`CREATE TABLE "copia_antes" AS SELECT * FROM "tipos_os"`);

    antes = await conferir();
    saidaUpdate = await rodar("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-f", APLICAR], { env: envDo(SCHEMA) });
    segundaRodada = await rodar("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-f", APLICAR], { env: envDo(SCHEMA) });
    depois = await conferir();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  const aMudar = () => [...esperado.values()].filter((e) => e.nova !== e.antiga).length;

  it("conferência ANTES: o número por empresa e o total, ativos e atividades; o total é o 'UPDATE n' do aplicar", () => {
    const e2 = [...esperado.entries()].filter(([id, e]) => id.startsWith("g") && e.nova !== e.antiga).length;
    expect(antes.resumo).toEqual([
      "Clima (fictícia)|4|3|2", // Preventiva, Corretiva, PMOC (inativo) e Orçamento; 2 atividades na Preventiva
      `Outra (fictícia)|${e2}|${e2}|0`,
      `(total)|${e2 + 4}|${e2 + 3}|2`,
    ]);
    expect(e2 + 4).toBe(aMudar());
    expect(saidaUpdate).toContain(`UPDATE ${aMudar()}`);
  });

  it("conferência ANTES: o de-para linha a linha (cor antiga → nova, com o nome da cor)", () => {
    const e1 = antes.dePara.filter((l) => l.startsWith("Clima"));
    expect(e1).toEqual([
      "Clima (fictícia)|Manutenção Corretiva|t|#ef4444|vermelho|#BE185D|Rosa|0|",
      "Clima (fictícia)|Manutenção Preventiva|t|#22c55e|verde|#0E7490|Petróleo|2|Limpeza",
      "Clima (fictícia)|Orçamento/Vistoria|t|#f59e0b|ambar|#A21CAF|Fúcsia|0|",
      "Clima (fictícia)|PMOC|f|#0d9488|verde-agua|#1E3A8A|Marinho|0|",
    ]);
    expect(antes.dePara).toHaveLength(aMudar());
  });

  it("o UPDATE grava exatamente a cor que o app já mostrava (mesma regra do código), em 4.096 cores e nas divisas", () => {
    const linhas = sql(`SELECT "id", "cor" FROM "tipos_os"`).split("\n").map((l) => l.split("|"));
    expect(linhas).toHaveLength(esperado.size);
    for (const [id, cor] of linhas) expect(cor, `${id} (${esperado.get(id)!.antiga})`).toBe(esperado.get(id)!.nova);
    // e o que o app mostra depois é o mesmo que mostrava antes
    for (const [id, cor] of linhas) expect(corPermitidaTipoOs(cor), id).toBe(corPermitidaTipoOs(esperado.get(id)!.antiga));
  });

  it("só a cor muda: as outras colunas, os tipos permitidos e os textos que não são cor ficam como estavam", () => {
    expect(sql(`SELECT count(*) FROM "tipos_os" t JOIN "copia_antes" c USING ("id")
      WHERE (to_jsonb(t) - 'cor') IS DISTINCT FROM (to_jsonb(c) - 'cor')`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "tipos_os"`)).toBe(String(esperado.size));
    expect(sql(`SELECT "cor" FROM "tipos_os" WHERE "id" IN ('fInst', 'fVis', 'fPet') ORDER BY "id"`)).toBe("#3b82f6\n#0E7490\n#8b5cf6");
    // quantas vezes cada uma entrou (o #00ffff está na grade e nas avulsas)
    for (const c of ["red", "", "#12", "#5a8060", "#00ffff"]) {
      const vezes = [...GRADE, ...AVULSAS].filter((x) => x === c).length;
      expect(sql(`SELECT count(*) FROM "tipos_os" WHERE "empresa_id" = 'e2' AND "cor" = '${c}'`), c).toBe(String(vezes));
    }
  });

  it("rodar de novo não muda nada; conferência DEPOIS: total 0 e nenhuma linha no de-para", () => {
    expect(segundaRodada).toContain("UPDATE 0");
    expect(depois.resumo).toEqual(["(total)|0|0|0"]);
    expect(depois.dePara).toEqual([]);
  });
});
