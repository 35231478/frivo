/**
 * SEGURANÇA ANTES DE VENDER (24/12), arquivos: o que se grava como foto ou anexo é conferido pelo conteúdo, não pelo
 * tipo que veio escrito. Vale na foto do checklist de veículo (escritório e app), no comprovante do pagamento e no
 * anexo da manutenção. No app, o arquivo que não é foto não derruba o checklist feito sem sinal.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const a = (m: string) => daEmpresa("a", m);
const banco = bancoComDuasEmpresas("teste_seg_arquivos");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n%%EOF").toString("base64")}`;
const b64 = (tipo: string, t: string) => `data:${tipo};base64,${Buffer.from(t).toString("base64")}`;
const RUINS = [
  b64("image/png", "<html><body>oi</body></html>"), b64("image/svg+xml", "<svg xmlns='http://www.w3.org/2000/svg'/>"),
  "https://exemplo.invalid/a.png", `data:image/png;base64,${"A".repeat(7_500_000)}`,
];

describe.skipIf(!URL_PG)("segurança: arquivo gravado é conferido pelo conteúdo", () => {
  beforeAll(async () => {
    await banco.subir();
    await banco.prisma.checklistTemplate.update({ where: { id: a("ChecklistTemplate") }, data: { ativo: true } });
    await banco.prisma.checklistItemTemplate.update({ where: { id: a("ChecklistItemTemplate") }, data: { tipo: "FOTO", obrigatorio: false } });
    await banco.prisma.veiculo.update({ where: { id: a("Veiculo") }, data: { status: "ATIVO" } });
    // Os formulários no modelo de hoje: a cópia para o modelo novo tem provas próprias
    await banco.prisma.formularioVinculo.deleteMany({});
    await banco.prisma.formularioTemplate.updateMany({ data: { origemLegado: null } });
    await banco.prisma.formularioPreenchimento.updateMany({ data: { origemLegado: null } });
  }, 180_000);
  beforeEach(() => entrar(sessao, "a", "administrador"));
  afterAll(() => banco.descer());

  const itens = (foto: string) => [{ itemTemplateId: a("ChecklistItemTemplate"), foto }];
  const novo = (foto: string) => pedir("checklists", "POST", { corpo: { veiculoId: a("Veiculo"), templateId: a("ChecklistTemplate"), itens: itens(foto) } });
  const fotoDe = async (checklistId: string) => (await banco.prisma.checklistItemPreenchido.findFirst({ where: { checklistId } })).foto;

  it("checklist do escritório: só imagem de verdade, ao criar e ao corrigir; a foto antiga não trava a correção", async () => {
    const antes = await banco.prisma.checklistPreenchido.count();
    for (const f of RUINS) { const r = await novo(f); expect(r.status, r.texto).toBe(400); expect(r.json.erro).toBeTruthy(); }
    expect(await banco.prisma.checklistPreenchido.count()).toBe(antes);
    const ok = await novo(PNG);
    expect(ok.status, ok.texto).toBe(201);
    expect(await fotoDe(ok.json.id)).toBe(PNG);

    const corrigir = (foto: string) => pedir("checklists/[id]", "PUT", { params: { id: ok.json.id }, corpo: { itens: itens(foto) } });
    for (const f of RUINS) expect((await corrigir(f)).status).toBe(400);
    expect(await fotoDe(ok.json.id)).toBe(PNG);
    await banco.prisma.checklistItemPreenchido.updateMany({ where: { checklistId: ok.json.id }, data: { foto: "foto-antiga" } });
    expect((await corrigir("foto-antiga")).status).toBe(200);
  }, 60_000);

  it("app: o arquivo que não é foto sai e o checklist entra; a foto de verdade fica", async () => {
    entrar(sessao, "a", "tecnico");
    const { hojeBR } = await import("@/lib/checklist-diario/regras");
    const enviar = async (foto: string) => {
      await banco.prisma.checklistDiario.deleteMany({ where: { tecnicoId: a("Tecnico") } });
      const r = await pedir("tecnico/checklist-diario", "POST", { corpo: {
        clientId: randomUUID(), dia: hojeBR(), feitoEm: new Date().toISOString(), veiculoId: a("Veiculo"), situacao: "FEITO", templateId: a("ChecklistTemplate"),
        itens: itens(foto), hodometro: { km: 100, foto },
      } });
      expect(r.status, r.texto).toBe(200);
      const { checklistId } = await banco.prisma.checklistDiario.findFirst({ where: { tecnicoId: a("Tecnico") } });
      return [await fotoDe(checklistId), (await banco.prisma.veiculoHodometro.findUnique({ where: { checklistId } })).foto];
    };
    for (const f of RUINS.slice(0, 3)) expect(await enviar(f)).toEqual([null, null]);
    expect(await enviar(PNG)).toEqual([PNG, PNG]);
  }, 60_000);

  it("comprovante do pagamento: PDF ou imagem de verdade, até 3 MB", async () => {
    const id = a("ContaPagar");
    await banco.prisma.contaPagar.update({ where: { id }, data: { status: "PENDENTE", valorTotal: 100, valorPago: 0, saldoRestante: 100, contaBancariaId: a("ContaBancaria") } });
    await banco.prisma.pagamentoContaPagar.deleteMany({ where: { contaPagarId: id } });
    await banco.prisma.contaBancaria.update({ where: { id: a("ContaBancaria") }, data: { ativo: true } });
    const pagar = (comprovante?: string) => pedir("contas-pagar/[id]/pagamentos", "POST", { params: { id }, corpo: { valor: 10, dataPagamento: "2026-01-05", comprovante } });
    for (const f of RUINS) { const r = await pagar(f); expect(r.status).toBe(400); expect(r.json.campos.comprovante).toBeTruthy(); }
    expect(await banco.prisma.pagamentoContaPagar.count({ where: { contaPagarId: id } })).toBe(0);
    const ok = await pagar(PDF);
    expect(ok.status, ok.texto).toBe(201);
    expect((await banco.prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: id } })).comprovante).toBe(PDF);
  }, 60_000);

  it("anexo da manutenção do veículo: só os tipos de documento aceitos", async () => {
    const corpo = (anexoUrl?: string) => ({ descricao: "Troca de óleo", dataRealizacao: "2026-01-05", anexoUrl });
    const params = { id: a("Veiculo") };
    for (const f of RUINS.slice(0, 3)) expect((await pedir("veiculos/[id]/manutencoes", "POST", { params, corpo: corpo(f) })).status).toBe(400);
    const ok = await pedir("veiculos/[id]/manutencoes", "POST", { params, corpo: corpo(PDF) });
    expect(ok.status, ok.texto).toBeLessThan(300);
    const busca = `?manutencaoId=${ok.json.id}`;
    expect((await pedir("veiculos/[id]/manutencoes", "PUT", { params, busca, corpo: corpo(RUINS[0]) })).status).toBe(400);
    expect((await pedir("veiculos/[id]/manutencoes", "PUT", { params, busca, corpo: corpo() })).status).toBe(200);
    expect((await banco.prisma.veiculoManutencao.findUnique({ where: { id: ok.json.id } })).anexoUrl).toBe(PDF);
  }, 60_000);
});
