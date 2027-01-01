/**
 * O que as provas de frases do dia a dia têm em comum: o banco de teste num schema próprio, a frase pelo chat com o modelo
 * simulado, o Confirmar pela rota e a foto de todas as tabelas. Os `vi.mock` ficam no arquivo de teste (precisam subir).
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { expect, vi } from "vitest";
import { criptografar } from "@/lib/crypto";
import { permissoesTotais } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { modeloSimulado } from "./modelo-simulado";
import { AGORA } from "./semente";
import { semearDia } from "./semente-dia";

export const RAIZ = path.resolve(__dirname, "../../../..");
export const cru = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export interface FraseDoDia { jeito: string; fala: string; dito: Record<string, any>; certo: Record<string, any> }

export function bancoDeFrases(o: { schema: string; ferramenta: string; sessao: { atual: any } }) {
  const URL_PG = process.env.PG_TESTE_URL, segredoAntes = process.env.AUTH_SECRET;
  let prisma: any;
  const relogio = () => vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const entrar = (extra: Record<string, unknown> = {}) => { o.sessao.atual = { user: { id: "u-e1", name: "Gestão", email: "x@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), ...extra } }; };
  const preparar = async (entrada: Record<string, any>, fala: string) => {
    const r = await (await import("@/lib/ia/ferramentas")).executarFerramenta(o.ferramenta, { ...entrada }, { ...await contexto(), falas: [fala] }) as any;
    return r.dados ?? r;
  };
  return {
    get prisma() { return prisma; },
    async subir() {
      process.env.AUTH_SECRET = "segredo-de-teste";
      vi.stubEnv("NEXTAUTH_URL", "http://localhost");
      vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
      const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${o.schema}&connection_limit=10`;
      execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
      process.env.DATABASE_URL = url;
      (globalThis as any).prisma = undefined;
      prisma = (await import("@/lib/prisma")).prisma;
      relogio();
      await semearDia(prisma, { chaveEmail: criptografar("chave-ficticia") });
    },
    antesDeCada() {
      relogio();
      vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { throw new Error(`chamada para fora: ${String(u)}`); }));
      entrar();
    },
    async descer() {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
      await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${o.schema}" CASCADE`).catch(() => {});
      await prisma?.$disconnect();
    },
    entrar, preparar,
    async cartao(entrada: Record<string, any>, fala: string): Promise<PropostaIA> {
      const r = await preparar(entrada, fala);
      expect(r.proposta, JSON.stringify(r)).toBeTruthy();
      return r.proposta;
    },
    /** A frase pelo chat inteiro: o que a pessoa viu (o cartão) ou, sem cartão, o que a ferramenta respondeu */
    async falar(x: Pick<FraseDoDia, "fala" | "dito">): Promise<{ proposta?: PropostaIA; resposta: any; barrada: boolean }> {
      const { responderPergunta } = await import("@/lib/ia/assistente"), { acaoSemPedido } = await import("@/lib/ia/falhas");
      const { cliente, pedidos } = modeloSimulado([{ ferramenta: o.ferramenta, entrada: { ...x.dito } }]);
      const r = await responderPergunta({ pergunta: x.fala, ctx: await contexto(), cliente, historico: [] });
      const paraOModelo = JSON.stringify(pedidos), proposta = r.propostas?.[0];
      expect(paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
      if (proposta) expect(paraOModelo).not.toContain(proposta.token);
      return { proposta, resposta: proposta ? null : await preparar(x.dito, x.fala), barrada: !proposta && /não pediu esta ação/.test(acaoSemPedido(o.ferramenta, x.dito, [x.fala]) ?? "") };
    },
    async confirmar(token: string, extra: Record<string, unknown> = {}) {
      const { POST } = await import("@/app/api/ia/acoes/route");
      const res = await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...extra }), headers: { "content-type": "application/json" } }));
      return { status: res.status, json: await res.json().catch(() => null) as any };
    },
    /** A foto de cada tabela: preparar o cartão não muda nenhuma */
    async foto(): Promise<Record<string, string>> {
      const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = '${o.schema}' AND table_type = 'BASE TABLE' ORDER BY 1`);
      const partes = tabelas.map(({ t }) => `SELECT '${t}' AS t, count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM "${o.schema}"."${t}" x`);
      const l: { t: string; h: string }[] = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
      return Object.fromEntries(l.map((x) => [x.t, x.h]));
    },
  };
}

export const linhaDe = (p: PropostaIA, campo: string) => p.linhas.find((l) => l.startsWith(`${campo}: `))?.slice(campo.length + 2);
/** O que o chat respondeu sem cartão, numa linha */
export function perguntaDe(r: any): string {
  if (r?.escolher) return `Pergunta qual ${r.escolher}: ${r.opcoes.join("; ")}`;
  if (r?.faltando) return `Pergunta ${r.faltando}`;
  return `Avisa: ${r?.erro ?? "sem resposta"}`;
}

/** A medida das levas: acerto por jeito, as erradas e a tabela do documento */
export async function medirLevas(levas: readonly (readonly FraseDoDia[])[], medir: (x: FraseDoDia) => Promise<{ certa: boolean; texto: string }>) {
  const porJeito = new Map<string, { certas: number; total: number }>(), porLeva: number[] = [], erradas: string[] = [], linhas: string[] = [];
  for (const leva of levas) {
    let certas = 0;
    for (const x of leva) {
      const m = await medir(x), j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      if (m.certa) { j.certas++; certas++; } else erradas.push(`${x.fala}\n    dito ${JSON.stringify(x.dito)}\n    veio ${m.texto}\n   certo ${JSON.stringify(x.certo)}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${m.certa ? m.texto.replaceAll("|", "·") : "Errou"} |`);
    }
    porLeva.push(certas);
  }
  const certas = porLeva.reduce((s, n) => s + n, 0), total = linhas.length;
  const tabela = [
    "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
    "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
  ];
  return { certas, total, porLeva, erradas, tabela };
}

/**
 * O documento guarda a medida de quando foi escrito. Outro trabalho pode ensinar uma palavra nova e acertar mais uma frase:
 * isso não é erro. O que o teste cobra é que o documento tenha as mesmas frases e não diga mais acertos do que há hoje.
 */
export function conferirDocumento(atual: string, medido: string) {
  const frases = (d: string) => [...d.matchAll(/^\| (\d+) \| ([^|]+) \| ([^|]+) \|/gm)].map((m) => m.slice(1, 4).join(" · "));
  const certas = (d: string) => Number(/\| Todas \| (\d+) de/.exec(d)?.[1]), alarmes = (d: string) => Number(/Alarme falso: (\d+) de/.exec(d)?.[1]);
  expect(frases(atual)).toEqual(frases(medido));
  expect(certas(atual), "acertos no documento").toBeLessThanOrEqual(certas(medido));
  expect(alarmes(atual), "alarmes falsos no documento").toBeGreaterThanOrEqual(alarmes(medido));
}
