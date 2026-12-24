/**
 * NÚMERO CERTO: as cem perguntas do dia a dia, no PostgreSQL real, com o modelo simulado (sem chave, sem custo). De
 * cada uma confere:
 *  - o número feito à mão (helpers/prova-ia/perguntas-cem) está na resposta;
 *  - o link que veio na resposta, aberto com a função da PRÓPRIA tela, dá a mesma quantidade e o mesmo total, no centavo;
 *  - toda lista com número tem link interno, e nada da outra empresa aparece;
 *  - a pergunta sem ferramenta não ganha número.
 * CEM_RELATORIO=docs/frivo-ia/cem-perguntas.md grava a tabela. CEM_DUMP=caminho grava cada resposta.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-cem-perguntas
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { executarFerramenta, FERRAMENTAS } from "@/lib/ia/ferramentas";
import { semear, AGORA } from "./helpers/prova-ia/semente";
import { semearFinanceiro } from "./helpers/prova-ia/semente-financeiro";
import { semearOperacao } from "./helpers/prova-ia/semente-operacao";
import { semearComercial } from "./helpers/prova-ia/semente-comercial";
import { ctxDaPessoa, semearCem } from "./helpers/prova-ia/semente-cem";
import { CEM, type PerguntaCem } from "./helpers/prova-ia/perguntas-cem";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { NA_TELA } from "./helpers/prova-ia/telas-cem";

// As telas e as ferramentas criam o Prisma ao carregar: o endereço do banco de teste vem antes delas
const { URL_PG, SCHEMA, url } = vi.hoisted(() => {
  const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_ia_cem_${process.pid}`;
  const url = `${URL_PG}${URL_PG?.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
  if (URL_PG) process.env.DATABASE_URL = url;
  return { URL_PG, SCHEMA, url };
});
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 30_000 });

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
const temNumero = (texto: string, n: number) => new RegExp(`(?<![\\d/.,-])${n}(?![\\d/]|[.,]\\d)`).test(texto);
interface Feita { p: PerguntaCem; texto: string; links: string[]; conferidos: string[]; falhas: string[] }

describe("as cem perguntas: o gabarito", () => {
  it("são cem, dos cinco perfis, cada uma com a ferramenta ou o motivo de não ter", () => {
    expect(CEM).toHaveLength(100);
    expect(new Set(CEM.map((p) => p.pergunta)).size).toBe(100);
    const nomes = new Set(FERRAMENTAS.map((f) => f.nome));
    for (const p of CEM) {
      if (p.falta) { expect(p.chamar, p.id).toEqual([]); continue; }
      expect(p.chamar.length, p.id).toBeGreaterThan(0);
      expect(p.tem.length, `${p.id} sem nada a conferir`).toBeGreaterThan(0);
      for (const c of p.chamar) expect(nomes.has(c.ferramenta), `${p.id} ${c.ferramenta}`).toBe(true);
    }
    expect(CEM.filter((p) => p.falta).length).toBeLessThanOrEqual(7);
  });
});

describe.skipIf(!URL_PG)("as cem perguntas contra a tela (PostgreSQL real)", () => {
  let prisma: any;
  let responderPergunta: typeof import("@/lib/ia/assistente").responderPergunta;
  const feitas: Feita[] = [];

  beforeAll(async () => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    prisma = (await import("@/lib/prisma")).prisma;
    await semear(prisma);
    await semearFinanceiro(prisma);
    await semearOperacao(prisma);
    await semearComercial(prisma);
    await semearCem(prisma);
    responderPergunta = (await import("@/lib/ia/assistente")).responderPergunta;
    // Daqui em diante, qualquer gravação fora do registro de uso da IA vira erro do banco: perguntar só lê
    await prisma.$executeRawUnsafe(`CREATE FUNCTION "${SCHEMA}".so_leitura() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'gravou em %', TG_TABLE_NAME; END $f$`);
    const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT tablename AS t FROM pg_tables WHERE schemaname = '${SCHEMA}' AND tablename NOT LIKE 'ia\\_%'`);
    expect(tabelas.length).toBeGreaterThan(100);
    await prisma.$executeRawUnsafe(`DO $d$ DECLARE r record; BEGIN FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = '${SCHEMA}' AND tablename NOT LIKE 'ia\\_%' LOOP EXECUTE format('CREATE TRIGGER so_leitura BEFORE INSERT OR UPDATE OR DELETE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION %I.so_leitura()', '${SCHEMA}', r.tablename, '${SCHEMA}'); END LOOP; END $d$`);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
    if (process.env.CEM_DUMP) writeFileSync(process.env.CEM_DUMP, feitas.map((f) => `### ${f.p.id} (${f.p.quem}) ${f.p.pergunta}\n${f.texto}\nLINKS ${f.links.join(" | ")}\nTELA ${f.conferidos.join(" | ")}\nFALHAS ${f.falhas.join(" | ")}\n`).join("\n"));
    if (process.env.CEM_RELATORIO && feitas.length === CEM.length) writeFileSync(process.env.CEM_RELATORIO, relatorio(feitas));
  });

  it.each(CEM.map((p) => [p.id, p.quem, p.pergunta, p] as const))("%s (%s) %s", async (_id, _quem, _pergunta, p) => {
    const ctx = ctxDaPessoa(p.quem);
    const { cliente } = modeloSimulado(p.chamar);
    const r = await responderPergunta({ pergunta: p.pergunta, ctx, cliente });
    const texto = limpa(r.resposta), tudo = limpa(JSON.stringify({ texto, listas: r.listas }));
    const falhas: string[] = [], conferidos: string[] = [];
    const listas = r.listas ?? [];
    if (p.falta) {
      if (/\d/.test(texto) || listas.length) falhas.push("trouxe número ou lista sem ter ferramenta");
    } else {
      for (const x of p.tem) if (!(typeof x === "number" ? temNumero(texto, x) : tudo.includes(x))) falhas.push(`falta ${x}`);
      if (/sem acesso|não dá acesso|Não consegui consultar/.test(texto)) falhas.push("a ferramenta recusou");
      if (!listas.length) falhas.push("sem lista com link");
    }
    for (const x of p.nao ?? []) if (tudo.includes(x)) falhas.push(`não podia ter ${x}`);
    if (/SIGILOS|77\.?777|SIG1L00/.test(tudo)) falhas.push("dado de outra empresa");
    for (const l of listas) {
      if (!l.href.startsWith("/") || l.itens.some((i) => i.href && !i.href.startsWith("/"))) falhas.push(`link de fora em ${l.titulo}`);
      const url = new URL(l.href, "https://frivo.exemplo");
      const abrir = NA_TELA[url.pathname];
      if (!abrir) continue;
      const tela = await abrir(Object.fromEntries(url.searchParams), ctx, AGORA);
      if (l.quantidade !== tela.quantidade) falhas.push(`${l.titulo}: ${l.quantidade} na resposta, ${tela.quantidade} em ${l.href}`);
      if (typeof l.total === "number" && tela.total !== undefined && Math.round(l.total * 100) !== Math.round(tela.total * 100)) falhas.push(`${l.titulo}: ${l.total} na resposta, ${tela.total} em ${l.href}`);
      conferidos.push(url.pathname);
    }
    feitas.push({ p, texto, links: listas.map((l) => l.href), conferidos, falhas });
    expect(falhas).toEqual([]);
  });

  // As consultas novas que nenhuma das cem usa: o número feito à mão e o da tela
  it.each([
    ["comissoes_mes", { mes: "2026-12" }, ["Vera Lopes", 170]],
    ["estoque_baixo", {}, ["Correia A-42", "saldo 0 un · mínimo 3 un"]],
    ["preco_servico", { servico: "limpeza" }, ["Limpeza de split até 12.000 BTU", 180]],
  ] as [string, object, (string | number)[]][])("%s responde só lendo", async (nome, entrada, tem) => {
    const ctx = ctxDaPessoa("dono"), r: any = await executarFerramenta(nome, entrada, ctx);
    if (process.env.CEM_DUMP) console.log(nome, JSON.stringify(r));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    for (const y of tem) expect(JSON.stringify(r.dados)).toContain(String(y));
    expect(JSON.stringify(r)).not.toMatch(/SIGILOS/);
    for (const l of r.dados.listas ?? [r.dados]) {
      const u = new URL(l.href, "https://frivo.exemplo");
      if (NA_TELA[u.pathname]) expect((await NA_TELA[u.pathname](Object.fromEntries(u.searchParams), ctx, AGORA)).quantidade, l.href).toBe(l.quantidade);
    }
  });
});

function relatorio(fs: Feita[]) {
  const cel = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
  const comTela = fs.filter((f) => f.conferidos.length).length;
  return `# As cem perguntas do dia a dia

Gerado pelo teste \`tests/unit/frivo-ia-cem-perguntas-pg.test.ts\` (modelo simulado, banco de teste, dados fictícios).

- **${fs.filter((f) => !f.p.falta).length}** respondidas por ferramenta; **${fs.filter((f) => f.p.falta).length}** ainda sem ferramenta (a lista está no fim).
- Em **${comTela}**, o link da resposta foi aberto com a função da própria tela, e a quantidade e o total bateram no centavo. Nas outras, o link abre o registro (a OS, o cliente, o equipamento) e o texto foi conferido à mão contra a semente.
- O modelo simulado prova o número, o link e o limite do perfil. Não prova que o modelo de verdade escolhe a mesma ferramenta: isso é a prova com \`PROVA_MODELO_REAL=1\`.

| | Quem | Pergunta | Ferramenta | Tela do mesmo número | Conferido |
|---|---|---|---|---|---|
${fs.filter((f) => !f.p.falta).map((f) => `| ${f.p.id} | ${f.p.quem} | ${cel(f.p.pergunta)} | ${f.p.chamar.map((c) => `\`${c.ferramenta}\``).join(", ")} | ${cel(f.p.tela)} | ${cel(f.p.tem.join("; "))} |`).join("\n")}

## O que falta construir

| | Quem | Pergunta | Onde está hoje | Por que ficou de fora |
|---|---|---|---|---|
${fs.filter((f) => f.p.falta).map((f) => `| ${f.p.id} | ${f.p.quem} | ${cel(f.p.pergunta)} | ${cel(f.p.tela)} | ${cel(f.p.falta!)} |`).join("\n")}
`;
}
