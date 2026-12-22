/**
 * Situação da emissão de NFS-e na central de notas (lacunas do Conta Azul, 22/12, linha 127):
 *  - regra pura: tudo certo = uma linha curta; emissão desconfigurada ou recusada e certificado ausente ou vencido
 *    travam; certificado vencendo e aviso recusado só avisam; aviso desligado não aparece; links levam a Dados fiscais;
 *  - componente: a linha curta e a lista do que falta, com o botão de cada item;
 *  - PostgreSQL real: cada empresa vê só a própria situação; a página passa a situação para a tela.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nfse-situacao-emissao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes } from "@/lib/permissoes";
import { blocosDasNotas, type EntradaBlocos } from "@/lib/nfse/cidade";
import { situacaoDaEmissao } from "@/lib/nfse/situacao-emissao";
import { SituacaoEmissao } from "@/components/fiscal/situacao-emissao";

const BASE = "/configuracoes/dados-fiscais";
const ok: EntradaBlocos = {
  emitente: { status: "ATIVO", pendencias: [] },
  certificado: { validoAte: "2027-05-10T00:00:00.000Z", dias: 139, vencido: false, vencendo: false },
  aviso: { ativo: false, registradoEm: null, erro: null, desatualizado: false },
  nfe: { inscricaoEstadual: false, naturezas: 0, regras: 0, produtosSemNcm: 3 },
  hrefNfe: "/configuracoes/nfe-produto",
};
const sit = (e: Partial<EntradaBlocos>) => situacaoDaEmissao(blocosDasNotas({ ...ok, ...e }), BASE);

describe("situação da emissão: regra", () => {
  it("tudo certo: liberada, sem pendência; aviso desligado e NF-e incompleta não entram", () => {
    expect(sit({})).toEqual({ nivel: "liberada", titulo: "Emissão de NFS-e configurada", pendencias: [], certificadoAte: "Válido até 10/05/2027." });
  });

  it("emissão desconfigurada e sem certificado: trava, com o que falta e o link para a seção de Dados fiscais", () => {
    const s = sit({ emitente: { status: "NAO_CONFIGURADO", pendencias: ["regime tributário", "município"] }, certificado: null });
    expect(s.nivel).toBe("travada");
    expect(s.titulo).toBe("Emissão de NFS-e não liberada");
    expect(s.pendencias.map((p) => [p.id, p.estado, p.detalhe, p.acao, p.href, p.trava])).toEqual([
      ["emissao-nfse", "DESCONFIGURADO", "Falta: regime tributário; município.", "Configurar", `${BASE}#emitente-nfse`, true],
      ["certificado", "DESCONFIGURADO", "Nenhum certificado enviado.", "Enviar certificado", `${BASE}#certificado-a1`, true],
    ]);
  });

  it("emissor recusou e certificado vencido travam; vencendo e aviso recusado só avisam", () => {
    const r = sit({ emitente: { status: "ERRO", pendencias: [], ultimoErro: "CNPJ não habilitado" }, certificado: { validoAte: "2026-12-01T00:00:00.000Z", dias: -21, vencido: true, vencendo: false } });
    expect(r.nivel).toBe("travada");
    expect(r.pendencias.map((p) => [p.estado, p.detalhe])).toEqual([["RECUSADO", "CNPJ não habilitado"], ["VENCIDO", "Venceu em 01/12/2026."]]);
    const a = sit({ certificado: { validoAte: "2027-01-10T00:00:00.000Z", dias: 19, vencido: false, vencendo: true }, aviso: { ativo: true, registradoEm: null, erro: "URL recusada", desatualizado: false } });
    expect(a.nivel).toBe("avisos");
    expect(a.titulo).toBe("Emissão de NFS-e configurada, com avisos");
    expect(a.pendencias.map((p) => [p.id, p.estado, p.trava])).toEqual([["certificado", "VENCENDO", false], ["aviso", "RECUSADO", false]]);
  });

  it("componente: a linha curta quando está tudo certo; a lista com o botão de cada item quando falta algo", () => {
    const liberada = renderToStaticMarkup(createElement(SituacaoEmissao, { s: { ...sit({}), ambiente: "Produção", hrefConfig: BASE } }));
    expect(liberada).toContain('data-situacao-emissao="liberada"');
    expect(liberada).toContain("Certificado A1: válido até 10/05/2027");
    expect(liberada).toContain(`href="${BASE}"`);
    const travada = renderToStaticMarkup(createElement(SituacaoEmissao, { s: { ...sit({ certificado: null }), ambiente: null, hrefConfig: BASE } }));
    expect(travada).toContain('data-situacao-emissao="travada"');
    expect(travada).toContain('role="alert"');
    expect(travada).toContain(`href="${BASE}#certificado-a1"`);
    expect(travada).toContain("Enviar certificado");
  });
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_situacao_emissao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); } }));

describe.skipIf(!URL_PG)("situação da emissão (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "e2@x.test" },
    ] });
    // e1 sem certificado e emitente pendente; e2 com tudo certo em produção
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", status: "PENDENTE" } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e2", status: "ATIVO", certificadoId: "cert", certificadoValidoAte: new Date("2030-01-01"),
      emitenteCnpj: "98765432000110", emitenteAmbiente: "PRODUCAO" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cada empresa vê a própria situação", async () => {
    const { situacaoEmissaoDaEmpresa } = await import("@/lib/nfse/situacao-emissao-server");
    const e1 = await situacaoEmissaoDaEmpresa("e1");
    expect([e1.nivel, e1.pendencias.map((p) => p.id), e1.ambiente]).toEqual(["travada", ["emissao-nfse", "certificado"], null]);
    const e2 = await situacaoEmissaoDaEmpresa("e2");
    expect([e2.nivel, e2.ambiente, e2.certificadoAte]).toEqual(["liberada", "Produção", "Válido até 01/01/2030."]);
  });

  it("a página da central passa a situação da empresa da sessão para a tela", async () => {
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] }) } };
    const m = await import("@/app/(dashboard)/financeiro/notas-fiscais/page");
    const pagina: any = await m.default({ searchParams: Promise.resolve({}) });
    // A central fica abaixo das abas NFS-e / NF-e
    const el: any = [pagina, ...[pagina.props.children].flat()].find((c: any) => c?.props?.emissao);
    expect(el.props.emissao.nivel).toBe("travada");
    const { hrefSecaoConfig } = await import("@/lib/navegacao/configuracoes");
    expect(el.props.emissao.hrefConfig).toBe(hrefSecaoConfig("dados-fiscais"));
    expect(el.props.emissao.pendencias[1].href).toBe(`${hrefSecaoConfig("dados-fiscais")}#certificado-a1`);
  });
});
