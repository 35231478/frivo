/**
 * "Fechar a OS falando": o banco de frases, no PostgreSQL real. Cada frase passa pelo chat com o modelo simulado, que
 * manda os nomes como foram ditos, com o erro junto. O cartão inteiro é conferido (a OS, os passos marcados, o material, o
 * vencimento e o que falta), o acerto é medido por jeito de falar e nenhuma tabela do banco muda sem o Confirmar.
 * O documento docs/frivo-ia/fechar-os-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-fechar-os-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { criptografar } from "@/lib/crypto";
import { permissoesTotais } from "@/lib/permissoes";
import { TITULO_PASSO, type FormularioFechar, type PassoFechar } from "@/lib/ia/fechar-os";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { AGORA } from "./helpers/prova-ia/semente-fechar-os";
import { FRASES_FECHAR, semearFrasesFechar, type CartaoCerto, type Dito, type Frase } from "./helpers/prova-ia/frases-fechar-os";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_fechar_frases_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** A meta do roteiro: 98% dos cartões certos */
const META = 0.98;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
const inter = vi.hoisted(() => ({ falha: null as string | null, emitidos: [] as any[] }));
vi.mock("@/lib/inter-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/inter-api")>()),
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async (_e: string, d: any) => {
    if (inter.falha) throw new Error(inter.falha);
    inter.emitidos.push(d);
    const n = inter.emitidos.length;
    return { codigoSolicitacao: `cs-${n}`, nossoNumero: `nn-${n}`, codigoBarras: `0779${n}`, linhaDigitavel: `0779 ${n}` };
  }),
  consultarBoletoInter: vi.fn(async () => ({})),
  baixarPdfBoletoInter: vi.fn(async () => Buffer.from("%PDF-1.4 boleto").toString("base64")),
}));
const correio = vi.hoisted(() => ({ enviados: [] as any[], falha: null as string | null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (correio.falha) return { error: { message: correio.falha } }; correio.enviados.push(m); return { data: { id: "1" } }; } }; } }));

/** Sem acento, maiúscula nem pontuação: o trecho do modelo tem de estar na fala, com o erro junto */
const cru = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const trechos = (d: Dito) => [d.os, d.cliente, d.qual, ...(d.materiais ?? []).flatMap((m) => [m.nome, m.unidade])].filter((x): x is string => !!x);
const qtd = (n: number | null | undefined) => (n == null ? "?" : String(n).replace(".", ","));

function lido(f: FormularioFechar): CartaoCerto {
  const falta = Object.fromEntries(f.passos.filter((p) => p.situacao === "falta").map((p) => [p.passo, p.falta[0] ?? ""]));
  const marcados = f.passos.filter((p) => p.situacao === "pronto" && p.marcado).map((p) => p.passo as string);
  const aviso = f.passos.find((p) => p.passo === "faturar")?.avisos?.[0];
  return {
    os: f.os.numero, marcados,
    ...(f.materiais.length && { materiais: f.materiais.map((m) => `${qtd(m.quantidade)} ${m.unidade} de ${m.nome}`) }),
    ...(marcados.includes("faturar") && { vencimento: f.vencimento }),
    ...(f.parcelas > 1 && { parcelas: f.parcelas }), ...(f.cobranca?.formaPagamento && { forma: f.cobranca.formaPagamento }), ...(aviso && { aviso }),
    ...(Object.keys(falta).length && { falta }),
  };
}
/** Tudo igual; no que falta, o motivo começa como o gabarito */
function confere(veio: CartaoCerto, certo: CartaoCerto): boolean {
  const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const fv = veio.falta ?? {}, fc = certo.falta ?? {};
  return veio.os === certo.os && igual(veio.marcados, certo.marcados) && igual(veio.materiais, certo.materiais) && igual(veio.vencimento, certo.vencimento)
    && igual(veio.parcelas, certo.parcelas) && igual(veio.forma, certo.forma) && !!veio.aviso === !!certo.aviso && (veio.aviso ?? "").startsWith(certo.aviso ?? "")
    && igual(Object.keys(fv).sort(), Object.keys(fc).sort()) && Object.entries(fc).every(([p, m]) => fv[p].startsWith(m));
}
function resultadoDe(c: Frase["certo"], veio: unknown): string {
  if ("escolher" in c) return `Pergunta qual ${c.escolher}: ${c.opcoes.join("; ")}`;
  if ("erro" in c) return `Avisa: ${(veio as { erro?: string }).erro ?? ""}`;
  const x = veio as CartaoCerto;
  return [
    x.os, x.marcados.length ? x.marcados.map((p) => TITULO_PASSO[p as PassoFechar]).join(", ") : "nenhum passo marcado", x.materiais?.join(", "),
    x.vencimento && `${x.parcelas ? `${x.parcelas}x, 1º vencimento` : "vence"} ${x.vencimento.slice(8)}/${x.vencimento.slice(5, 7)}`, x.forma && LABELS_FORMA_PAGAMENTO[x.forma], x.aviso, ...Object.entries(x.falta ?? {}).map(([p, m]) => `falta em ${TITULO_PASSO[p as PassoFechar]}: ${m}`),
  ].filter(Boolean).join(" · ");
}

const ABERTURA = [
  "# Fechar a OS falando: as frases de teste", "",
  "Gerado pelo teste `tests/unit/frivo-ia-fechar-os-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e materiais são fictícios.", "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a OS e o material, converte a unidade, marca os passos e, na dúvida, pergunta. O cartão conta como certo quando tudo bate: OS, passos marcados, material, vencimento e o que falta.", "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.", "",
  "**Nas frases de pagamento,** quem lê o parcelamento, o prazo em dias e a forma é a regra do Frivo, nas palavras da pessoa. O modelo não os manda, então a leitura foi medida de verdade.", "",
  "Com o gabarito conferido, a primeira medição deu 54 de 62. As 8 erradas eram abreviação, erro de digitação, \"gás\" e hífen no nome do produto, e foram corrigidas no código. As mesmas frases serviram para medir e para corrigir: frase nova pode errar.", "",
  "As 24 de pagamento entraram depois, com o gabarito escrito antes da medição: a primeira deu 23 de 24. Outras 46 frases, fora deste banco, acharam 2 leituras erradas e 4 em branco, também corrigidas.", "",
];

describe.skipIf(!URL_PG)("Frivo IA: Fechar a OS falando, o banco de frases (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const preparar = async (entrada: Dito) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta("preparar_fechamento_os", { ...entrada }, await contexto()) as any).dados;
  async function falar(fala: string, entrada: Dito) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_fechamento_os", entrada: { ...entrada } }]);
    const r = await responderPergunta({ pergunta: fala, ctx: await contexto(), cliente, historico: [] });
    return { ...r, paraOModelo: JSON.stringify(pedidos) };
  }
  /** O conteúdo de todas as tabelas do banco: um dígito diferente em qualquer uma aparece */
  async function banco(): Promise<Record<string, string>> {
    const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = '${SCHEMA}' AND table_type = 'BASE TABLE' ORDER BY 1`);
    const partes = tabelas.map(({ t }) => `SELECT '${t}' AS t, count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM "${SCHEMA}"."${t}" x`);
    const l: { t: string; h: string }[] = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
    return Object.fromEntries(l.map((x) => [x.t, x.h]));
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    vi.stubEnv("PLUGNOTAS_API_TOKEN", "token-de-teste");
    vi.stubEnv("PLUGNOTAS_API_URL", "");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearFrasesFechar(prisma, { chaveEmail: criptografar("chave-ficticia") });
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { if (String(u).startsWith("https://viacep.com.br/")) return new Response(JSON.stringify({ ibge: "5220454", localidade: "Senador Canedo", uf: "GO" })); throw new Error(`chamada para fora: ${String(u)}`); }));
    sessao.atual = { user: { id: "u-e1", name: "Gestão", email: "x@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("as frases: cada trecho está na fala como foi dito, e são pelo menos 60 diferentes", () => {
    expect(new Set(FRASES_FECHAR.map((x) => x.fala)).size).toBeGreaterThanOrEqual(60);
    for (const x of FRASES_FECHAR) for (const t of trechos(x.dito)) if (!/^\d+$/.test(t) || !/duzentos/.test(x.fala)) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(cru(t));
  });

  it("o acerto do cartão em cada frase: a meta é 98%, e nenhuma tabela muda", async () => {
    const antes = await banco();
    const porJeito = new Map<string, { certas: number; total: number }>();
    const erradas: string[] = [], linhas: string[] = [];
    for (const x of FRASES_FECHAR) {
      const r = await falar(x.fala, x.dito);
      expect(r.paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
      const f = r.propostas?.[0]?.fechamento;
      if (r.propostas?.[0]) expect(r.paraOModelo).not.toContain(r.propostas[0].token);
      const veio: any = f ? lido(f) : await preparar(x.dito);
      const c = x.certo;
      const certa = "escolher" in c ? !f && String(veio.escolher ?? "").startsWith(c.escolher) && veio.opcoes.length === c.opcoes.length && c.opcoes.every((o, i) => veio.opcoes[i].startsWith(o) || veio.opcoes.some((v: string) => v.startsWith(o)))
        : "erro" in c ? !f && cru(String(veio.erro ?? "")).includes(cru(c.erro)) : !!f && confere(veio, c);
      const j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      if (certa) j.certas++;
      else erradas.push(`${x.fala}\n     veio ${JSON.stringify(veio)}\n    certo ${JSON.stringify(c)}\n    texto ${r.resposta}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${certa ? resultadoDe(c, veio) : "Errou"} |`);
    }
    // Nenhuma tabela mudou, nem a de uso da IA: preparar só lê. E nada saiu para banco, prefeitura ou e-mail
    expect(await banco()).toEqual(antes);
    expect([inter.emitidos, correio.enviados]).toEqual([[], []]);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0), total = FRASES_FECHAR.length;
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${total}`, ...[...porJeito].map(([j, n]) => `${j}: ${n.certas} de ${n.total}`), ...erradas].join("\n"));
    expect(certas / total, erradas.join("\n")).toBeGreaterThanOrEqual(META);
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/fechar-os-frases.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);
});
