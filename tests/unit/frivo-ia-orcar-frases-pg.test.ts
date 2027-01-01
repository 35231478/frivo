/**
 * "Orçamento pela conversa": o banco de frases, no PostgreSQL real. Cada frase passa pelo chat com o modelo simulado, que
 * manda os nomes como foram ditos, com o erro junto. O cartão inteiro é conferido (cliente, itens, quantidade, metros,
 * preço e de onde ele veio, prazo e garantia), o acerto é medido por jeito de falar e nenhuma tabela muda sem o Confirmar.
 * O documento docs/frivo-ia/orcar-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-orcar-frases-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FormularioOrcar } from "@/lib/ia/orcar";
import { AGORA, ctxDe, semear } from "./helpers/prova-ia/semente";
import { FRASES_ORCAR, linhaCerta, semearFrasesOrcar, type CartaoOrcar, type DitoOrcar } from "./helpers/prova-ia/frases-orcar";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_orcar_frases_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** A meta do roteiro: 98% dos cartões certos */
const META = 0.98;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

/** Sem acento nem maiúscula: as palavras do modelo têm de estar na fala, com o erro junto */
const cru = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavras = (s: string) => cru(s).split(/[^\p{L}\p{N}.]+/u).filter(Boolean);

function lido(f: FormularioOrcar, dito: DitoOrcar): CartaoOrcar {
  return {
    cliente: f.cliente.nome,
    itens: f.itens.map((i) => linhaCerta(i.quantidade ?? 0, i.nome, i.preco, `${i.origem}${i.catalogoId ? "" : i.opcoes.length ? " escolha" : " fora"}`, i.metros?.linha)),
    ...(f.prazo && { prazo: f.prazo }), ...(dito.garantia && { garantia: f.garantiaServico }),
  };
}
const ORIGEM: Record<string, string> = { DITO: "dito", TABELA: "tabela do cliente", ORCAMENTO: "orçamento anterior", CADASTRO: "cadastro" };
const itemEscrito = (l: string) => {
  const [nome, preco, origem, metros] = l.split(" | "), [de, resto] = origem.split(" ");
  return `${nome}${metros ? `, ${metros} de linha` : ""}: ${preco === "em branco" ? "preço em branco" : `R$ ${preco} (${ORIGEM[de]})`}${resto === "escolha" ? ", item a escolher" : resto === "fora" ? ", fora do cadastro" : ""}`;
};

const ABERTURA = [
  "# Orçamento pela conversa: as frases de teste", "",
  "Gerado pelo teste `tests/unit/frivo-ia-orcar-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, serviços e preços são fictícios.", "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha o cliente e o item, separa a capacidade do preço e diz de onde o preço veio.", "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.", "",
  "**Antes dos ajustes:** a primeira medição, com 66 frases, deu 15 certas. Corrigidas as regras, outras 24 frases foram escritas e medidas uma vez: 19 certas. Nas 5 erradas o preço ficou em branco ou o cliente não foi achado. Quatro foram corrigidas depois, e a tabela abaixo é a medição de agora.", "",
];

describe.skipIf(!URL_PG)("Frivo IA: orçamento pela conversa, o banco de frases (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  async function banco(): Promise<Record<string, string>> {
    const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = '${SCHEMA}' AND table_type = 'BASE TABLE' ORDER BY 1`);
    const partes = tabelas.map(({ t }) => `SELECT '${t}' AS t, count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM "${SCHEMA}"."${t}" x`);
    const l: { t: string; h: string }[] = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
    return Object.fromEntries(l.map((x) => [x.t, x.h]));
  }
  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semear(prisma);
    await semearFrasesOrcar(prisma);
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("as frases: cada palavra do modelo está na fala como foi dita, e são pelo menos 60 diferentes", () => {
    expect(new Set(FRASES_ORCAR.map((x) => x.fala)).size).toBeGreaterThanOrEqual(60);
    for (const x of FRASES_ORCAR) {
      if ("nada" in x.certo) continue;
      const fala = palavras(x.fala);
      for (const t of [x.dito.cliente, x.dito.local, x.dito.prazo, x.dito.garantia, ...x.dito.itens.map((i) => i.descricao)]) for (const p of palavras(t ?? "")) expect(fala, `${x.fala} -> ${t}`).toContain(p);
    }
  });

  it("o acerto do cartão em cada frase: a meta é 98%, e nenhuma tabela muda", async () => {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const antes = await banco();
    const porJeito = new Map<string, { certas: number; total: number }>(), erradas: string[] = [], linhas: string[] = [];
    for (const x of FRASES_ORCAR) {
      const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_orcamento", entrada: { ...x.dito } }]);
      const r = await responderPergunta({ pergunta: x.fala, ctx: ctxDe("dono"), cliente, historico: [] });
      const visto = JSON.stringify(pedidos) + JSON.stringify(r), c = x.certo;
      expect(visto).not.toContain("SIGILOSO");
      const orcar = r.propostas?.[0]?.orcar;
      let veio: unknown, certa: boolean, escrito: string;
      if (orcar) { veio = lido(orcar, x.dito); certa = JSON.stringify(veio) === JSON.stringify(c); }
      else if ("nada" in c) { veio = r.resposta; certa = true; }
      else if ("erro" in c && c.erro.startsWith("O preço")) { veio = r.resposta; certa = visto.includes(c.erro); }
      else {
        const d = (await executarFerramenta("preparar_orcamento", { ...x.dito }, ctxDe("dono")) as any).dados;
        veio = d;
        certa = "escolher" in c ? d?.opcoes?.length === c.escolher.length && c.escolher.every((n) => d.opcoes.some((o: string) => o.startsWith(n))) : "erro" in c && cru(String(d?.erro ?? "")).includes(cru(c.erro));
      }
      if ("nada" in c) escrito = "Nenhum cartão";
      else if ("escolher" in c) escrito = `Pergunta qual cliente: ${c.escolher.join("; ")}`;
      else if ("erro" in c) escrito = c.erro.startsWith("O preço") ? "Recusa o preço que a pessoa não disse" : `Avisa: ${(veio as { erro?: string })?.erro ?? ""}`;
      else escrito = [c.cliente, ...c.itens.map(itemEscrito), c.prazo && `prazo ${c.prazo}`, c.garantia && `garantia ${c.garantia}`].filter(Boolean).join(" · ");
      const j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      if (certa) j.certas++; else erradas.push(`${x.fala}\n     veio ${JSON.stringify(veio)}\n    certo ${JSON.stringify(c)}${orcar ? "" : `\n    texto ${r.resposta}`}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${certa ? escrito : "Errou"} |`);
    }
    // Nenhuma tabela mudou: preparar só lê
    expect(await banco()).toEqual(antes);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0), total = FRASES_ORCAR.length;
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${total}`, ...[...porJeito].map(([j, n]) => `${j}: ${n.certas} de ${n.total}`), ...erradas].join("\n"));
    expect(certas / total, erradas.join("\n")).toBeGreaterThanOrEqual(META);
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/orcar-frases.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);
});
