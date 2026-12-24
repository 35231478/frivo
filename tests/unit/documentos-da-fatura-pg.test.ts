/**
 * Documentos da fatura do contrato público — Prisma e PostgreSQL de verdade: o zip leva só o que está em dia; contrato
 * particular não tem; outra empresa não vê; cada parte pede a permissão da tela dela; o módulo desligado tira as certidões.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { PNG, dataUrl } from "./arquivos-exemplo";

vi.mock("server-only", () => ({}));
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_docs_fatura_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const pessoa = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => ({ id: "uA", name: "Ana", email: "ana@x.exemplo", empresaId, role, permissoes, tecnicoId: null }) as any;
const DIA = (s: string) => new Date(`${s}T00:00:00.000Z`);
const nomesNoZip = (b: Buffer) => [...b.toString("latin1").matchAll(/PK\x01\x02[\s\S]{42}([\s\S]*?\.(?:pdf|png|jpg))/g)].map((m) => Buffer.from(m[1], "latin1").toString("utf8"));

describe.skipIf(!URL_PG)("documentos da fatura (PostgreSQL real)", () => {
  let prisma: any, srv: typeof import("@/lib/faturamento/documentos-fatura-server");
  const baixar = async (id: string) => { const { GET } = await import("@/app/api/medicoes/[id]/documentos/route"); return (await GET(new NextRequest("http://x/api"), { params: Promise.resolve({ id }) })) as Response; };
  const futuro = (d: number) => new Date(Date.now() + d * 864e5);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma")); srv = await import("@/lib/faturamento/documentos-fatura-server");
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Clima ${id}`, cnpj: `1${i}.345.678/0001-90`, email: `${id}@x.exemplo` })) });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "documentosEmpresa", ativo: true } });
    await prisma.cliente.createMany({ data: [{ id: "cPub", empresaId: "e1", nome: "Prefeitura Fictícia", cpfCnpj: "1", orgaoPublico: true }, { id: "cPart", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "2" }] });
    const agora = new Date(), inicio = DIA(`${agora.getUTCFullYear() - 1}-01-05`);
    for (const [ct, cli] of [["ctPub", "cPub"], ["ctPart", "cPart"]]) {
      await prisma.contrato.create({ data: { id: ct, empresaId: "e1", clienteId: cli, numero: ct, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: inicio, valorMensal: 1000 } });
      await prisma.medicao.create({ data: { id: `m-${ct}`, empresaId: "e1", clienteId: cli, contratoId: ct, numero: `MED-${ct}`, tokenPublico: `tk-${ct}`, status: "PC_RECEBIDO", ano: agora.getUTCFullYear() - 1, mes: 3, valorTotal: 1000, valorLiquido: 1000 } });
    }
    const png = dataUrl("image/png", PNG);
    const d = (tipo: string, dias: number, arquivo = true) => ({ empresaId: "e1", tipo, nome: tipo, validoAte: futuro(dias), ...(arquivo ? { arquivoNome: `${tipo}.png`, arquivoTipo: "image/png", conteudo: png } : {}) });
    await prisma.documentoEmpresa.createMany({ data: [d("CND_FEDERAL", 90), d("CND_ESTADUAL", 5), d("CND_MUNICIPAL", -3), d("CRF_FGTS", 20, false)] });
    const art = await prisma.art.create({ data: { empresaId: "e1", clienteId: "cPub", numero: "ART 123/A", tipo: "INDIVIDUAL", termino: futuro(200), arquivoNome: "art.png", arquivoTipo: "image/png", conteudo: png } });
    await prisma.artItem.create({ data: { empresaId: "e1", artId: art.id, contratoId: "ctPub" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("lista tudo e o zip leva só o que está em dia", async () => {
    sessao.atual = { user: pessoa() };
    const docs = (await srv.documentosDaFatura(pessoa(), "m-ctPub"))!;
    expect(docs.map((d) => [d.chave, d.situacao])).toEqual([["RELATORIO", "PRONTO"], ["ART", "PRONTO"], ["CND_FEDERAL", "PRONTO"], ["CND_ESTADUAL", "VENCENDO"], ["CND_MUNICIPAL", "FALTA"], ["CRF_FGTS", "FALTA"], ["CNDT", "FALTA"]]);
    const r = await baixar("m-ctPub"); expect(r.status).toBe(200); expect(r.headers.get("content-disposition")).toContain("documentos.zip");
    const nomes = nomesNoZip(Buffer.from(await r.arrayBuffer()));
    expect(nomes).toHaveLength(4); expect(nomes[0]).toMatch(/^01 Relatório mensal 03-\d{4}\.pdf$/); expect(nomes[1]).toBe("02 ART 123-A.png"); expect(nomes[3]).toBe("04 Certidão estadual.png");
  });

  it("contrato particular não tem; outra empresa recebe 404; sem Medições, 403", async () => {
    expect(await srv.documentosDaFatura(pessoa(), "m-ctPart")).toBeNull();
    expect(await srv.documentosDaFatura(pessoa("e2"), "m-ctPub")).toBeNull();
    for (const [u, s] of [[pessoa("e2"), 404], [pessoa("e1", montarPermissoes({ documentosEmpresa: ["visualizar"] } as any), "OPERADOR"), 403]] as const) { sessao.atual = { user: u }; expect((await baixar("m-ctPub")).status).toBe(s); }
  });

  it("o contrato que nasceu de licitação ganha (Sistema S) também tem", async () => {
    await prisma.licitacao.create({ data: { empresaId: "e1", numero: "PE 1/2027", orgao: "Serviço Social Fictício", objeto: "Climatização", contratoId: "ctPart" } });
    expect((await srv.documentosDaFatura(pessoa(), "m-ctPart"))!.map((d) => d.chave)).toContain("CNDT");
  });

  it("quem não vê Documentos da empresa nem Clientes recebe só o relatório; com o módulo desligado, as certidões saem", async () => {
    const so = pessoa("e1", montarPermissoes({ financeiro: ["visualizar", "medicoes"] } as any), "OPERADOR");
    expect((await srv.documentosDaFatura(so, "m-ctPub"))!.map((d) => d.chave)).toEqual(["RELATORIO"]);
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
    expect((await srv.documentosDaFatura(pessoa("e1"), "m-ctPub"))!.map((d) => d.chave).filter((k) => k.startsWith("CND"))).toEqual([]);
  });
});
