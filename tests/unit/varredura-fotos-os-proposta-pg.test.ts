/**
 * VARREDURA DE PERMISSÃO — "Fotos da OS" na proposta: copiar pede o mesmo que ver (Orçamentos e Ordens de serviço).
 * A galeria já recusava quem não vê ordens; a gravação passa a recusar também. Com a rota de verdade e PostgreSQL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const a = (m: string) => daEmpresa("a", m);
const banco = bancoComDuasEmpresas("teste_varr_fotos_os");
const ROTA = "orcamentos/[id]/anexos/fotos-os";
const copiar = () => pedir(ROTA, "POST", { params: { id: a("Orcamento") }, corpo: { fotos: [{ origem: "ANEXO", id: a("OsAnexo") }] } });
const ver = () => pedir(ROTA, "GET", { params: { id: a("Orcamento") } });
const quantas = () => banco.prisma.orcamentoAnexo.count({ where: { orcamentoId: a("Orcamento") } });

describe.skipIf(!URL_PG)("varredura: fotos da OS na proposta", () => {
  beforeAll(async () => {
    await banco.subir();
    await banco.prisma.osAnexo.update({ where: { id: a("OsAnexo") }, data: { tipo: "image/png", conteudo: PNG, chaveArquivo: null, ordemServicoId: a("OrdemServico") } });
    await banco.prisma.orcamento.update({ where: { id: a("Orcamento") }, data: { status: "RASCUNHO", osOrigemId: a("OrdemServico") } });
  }, 180_000);
  afterAll(() => banco.descer());
  let antes = 0;
  beforeEach(async () => { antes = await quantas(); });

  it("quem edita orçamentos sem ver ordens não vê a galeria nem copia a foto", async () => {
    entrar(sessao, "a", "semNada", { orcamentos: { visualizar: true, editar: true } });
    expect((await ver()).status).toBe(403);
    expect((await copiar()).status).toBe(403);
    expect(await quantas()).toBe(antes);
  });
  it("quem só vê ordens e orçamentos não copia", async () => {
    entrar(sessao, "a", "semNada", { orcamentos: { visualizar: true }, ordens: { visualizar: true } });
    expect((await copiar()).status).toBe(403);
    expect(await quantas()).toBe(antes);
  });
  it("outra empresa recebe não encontrado", async () => {
    entrar(sessao, "b", "administrador");
    expect((await copiar()).status).toBe(404);
    expect(await quantas()).toBe(antes);
  });
  it("quem edita orçamentos e vê ordens copia", async () => {
    entrar(sessao, "a", "semNada", { orcamentos: { visualizar: true, editar: true }, ordens: { visualizar: true } });
    const r = await copiar();
    expect(r.status, r.texto).toBe(201);
    expect(await quantas()).toBe(antes + 1);
  });
});
