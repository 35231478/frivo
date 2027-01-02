/**
 * Projetos / obras (O-6, PR A) — os aditivos do contrato, com rotas reais, Prisma real e PostgreSQL real. Contas feitas à
 * mão nos comentários. Dados fictícios.
 *
 * A obra: valor fechado R$ 100.000,00, plano Por medição, prazo final 30/04/2027. A planilha do contrato:
 *   1 Dutos:        A duto galvanizado 120 m × 250,00 = 30.000,00 · B grelha 3 un × 33,3333 = r2(99,9999) = 100,00
 *   2 Equipamentos: C split 10 un × 6.990,00 = 69.900,00                                    total 100.000,00
 * A medição 1 (aprovada): A 48 m = 12.000,00 e C 5 un = 34.950,00 → 46.950,00.
 *
 * O Aditivo 1 (escopo, valor e prazo; prazo final 30/04/2027 → 30/06/2027):
 *   NOVO  "Damper corta-fogo" no capítulo Dutos: 4 un × 1.234,56 = 4.938,24 (custo 800,00 → 3.200,00 na planilha de custo)
 *   NOVO  "Exaustor do depósito" no capítulo novo "Aditivo 1": 1 un × 3.333,33 = 3.333,33
 *   ALT   A +30 m: r2(250 × 150) − r2(250 × 120) = 37.500,00 − 30.000,00 = +7.500,00
 *   ALT   B −1 un: r2(33,3333 × 2) − r2(33,3333 × 3) = 66,67 − 100,00 = −33,33
 *   ALT   C −6 un: 10 − 6 = 4 < 5 já medidos → RECUSADO ("abaixo do já medido"); C −2 un: r2(6.990 × 8) − 69.900 = 55.920 − 69.900 = −13.980,00
 *   Valor do aditivo: 4.938,24 + 3.333,33 + 7.500,00 − 33,33 − 13.980,00 = 1.758,24 → valor vigente 101.758,24
 *   A planilha depois: 37.500,00 + 66,67 + 4.938,24 + 55.920,00 + 3.333,33 = 101.758,24 (= o vigente)
 *
 * A medição 2 (rascunho criado ANTES da aprovação, acompanha a planilha depois dela): os limites de 100% passam a ser
 * A 150 − 48 = 102 m, B 2 un, damper 4 un, C 8 − 5 = 3 un (4 é recusado), exaustor 1 un. Medindo tudo:
 *   A r2(250 × 150) − r2(250 × 48) = 37.500,00 − 12.000,00 = 25.500,00 · B 66,67 · damper 4.938,24 · C 55.920,00 − 34.950,00 = 20.970,00
 *   · exaustor 3.333,33 → 54.808,24. Medição 1 + medição 2 = 46.950,00 + 54.808,24 = 101.758,24 = o vigente (100% medido).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-aditivos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_aditivos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", plano: "projetos/[id]/plano-recebimento", medicoes: "projetos/[id]/medicoes", medicao: "projetos/[id]/medicoes/[medicaoId]",
  planilha: "projetos/[id]/planilhas/[planilha]", recebimento: "projetos/[id]/plano-recebimento",
  aditivos: "projetos/[id]/aditivos", aditivo: "projetos/[id]/aditivos/[aditivoId]", enviar: "projetos/[id]/aditivos/[aditivoId]/enviar",
  aprovar: "projetos/[id]/aditivos/[aditivoId]/aprovar", recusar: "projetos/[id]/aditivos/[aditivoId]/recusar", reabrir: "projetos/[id]/aditivos/[aditivoId]/reabrir",
  cancelar: "projetos/[id]/aditivos/[aditivoId]/cancelar", pdf: "projetos/[id]/aditivos/[aditivoId]/pdf",
  linkAprovar: "publico/obras/aditivos/[token]/aprovar", linkRecusar: "publico/obras/aditivos/[token]/recusar",
} as const;
type Op = { id?: string; aditivoId?: string; medicaoId?: string; token?: string; planilha?: string; corpo?: unknown; form?: FormData };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = op.form ? { method: metodo, body: op.form } : { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", init as never), {
    params: Promise.resolve({ id: op.id ?? "", aditivoId: op.aditivoId ?? "", medicaoId: op.medicaoId ?? "", token: op.token ?? "", planilha: op.planilha ?? "" }),
  });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json().catch(() => null) : null, res };
}
const PDF = () => new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n"));
const formAprovacao = (nome: string) => {
  const f = new FormData();
  f.append("nome", nome);
  f.append("arquivo", new File([PDF() as unknown as BlobPart], "aditivo-assinado.pdf", { type: "application/pdf" }));
  return f;
};
const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe.skipIf(!URL_PG)("Projetos O-6 — os aditivos do contrato (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, A: string, B: string, C: string, E1: string, med1: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.BLOB_READ_WRITE_TOKEN;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: "2027-01-01", dataFim: "2027-04-30", valorFechado: 100000 } })).json.id;
    expect((await chamar("plano", "PUT", { id: obra, corpo: { plano: "MEDICAO", faturamento: "SERVICO", linhas: [] } })).status).toBe(200);
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Dutos" } })).id;
    const cap1 = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CONTRATO", ordem: 1, codigo: "1", nome: "Dutos" } });
    const cap2 = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CONTRATO", ordem: 2, codigo: "2", nome: "Equipamentos" } });
    const item = (capituloId: string, ordem: number, descricao: string, unidade: string, quantidade: number, valorUnitario: number) =>
      prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId, planilha: "CONTRATO", ordem, descricao, unidade, quantidade, valorUnitario } });
    A = (await item(cap1.id, 1, "Duto galvanizado", "m", 120, 250)).id;
    B = (await item(cap1.id, 2, "Grelha de insuflamento", "un", 3, 33.3333)).id;
    C = (await item(cap2.id, 1, "Split 36.000 BTU/h", "un", 10, 6990)).id;
    // A medição 1: A 48 m e C 5 un (aprovada)
    med1 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-01-01", periodoFim: "2027-01-31" } })).json.id;
    await salvarMedicao(med1, { [A]: 48, [C]: 5 });
    await prisma.projetoMedicao.update({ where: { id: med1 }, data: { situacao: "APROVADA" } });
  });

  async function salvarMedicao(medicaoId: string, q: Record<string, number>) {
    const m = (await chamar("medicao", "GET", { id: obra, medicaoId })).json;
    return chamar("medicao", "PUT", {
      id: obra, medicaoId,
      corpo: { periodoInicio: m.periodoInicio, periodoFim: m.periodoFim, observacao: null, linhas: m.linhas.map((l: any) => ({ id: l.id, quantidadePeriodo: q[l.itemId] ?? 0 })) },
    });
  }
  const ADITIVO_1 = (cDelta: number) => ({
    data: "2027-02-10", motivo: "Inclusão do depósito e ajuste do projeto de dutos (fictício)", tipos: ["ESCOPO", "VALOR", "PRAZO"], prazoNovo: "2027-06-30", observacao: null,
    linhas: [
      { tipo: "NOVO", capitulo: "Dutos", codigo: "1.3", descricao: "Damper corta-fogo", unidade: "un", quantidade: "4", valorUnitario: "1.234,56", custoUnitario: "800", etapaId: E1 },
      { tipo: "NOVO", capitulo: "Aditivo 1", descricao: "Exaustor do depósito", unidade: "un", quantidade: 1, valorUnitario: 3333.33 },
      { tipo: "ALTERACAO", itemId: A, quantidade: "30" },
      { tipo: "ALTERACAO", itemId: B, quantidade: "-1" },
      { tipo: "ALTERACAO", itemId: C, quantidade: String(cDelta) },
    ],
  });
  const criar = async (corpo: unknown) => {
    const r = await chamar("aditivos", "POST", { id: obra, corpo });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const tokenDe = async (id: string) => (await prisma.projetoAditivo.findUnique({ where: { id }, select: { tokenPublico: true } })).tokenPublico as string;
  const aprovarPeloLink = async (id: string) => {
    expect((await chamar("enviar", "POST", { id: obra, aditivoId: id, corpo: { canal: "LINK" } })).status).toBe(200);
    const r = await chamar("linkAprovar", "POST", { token: await tokenDe(id), corpo: { nome: "Marta Lins (fictícia)", documento: "Síndica", assinaturaUrl: ASSINATURA } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  };
  const planilha = async () => (await chamar("planilha", "GET", { id: obra, planilha: "contrato" })).json;
  const qtd = async (id: string) => Number((await prisma.projetoItem.findUnique({ where: { id } })).quantidade);

  it("a supressão nunca fica abaixo do já medido; o valor do aditivo e o vigente saem das contas à mão", async () => {
    const r = await chamar("aditivos", "POST", { id: obra, corpo: ADITIVO_1(-6) });
    expect(r.status).toBe(400);
    expect(r.json.campos["linhas.4.quantidade"]).toBe("A supressão deixa o item abaixo do já medido (5 un).");
    const id = await criar(ADITIVO_1(-2));
    const a = (await chamar("aditivo", "GET", { id: obra, aditivoId: id })).json;
    expect(a.linhas.map((l: any) => l.valor)).toEqual([4938.24, 3333.33, 7500, -33.33, -13980]);
    expect(a.valor).toBe(1758.24);
    expect(a.titulo).toBe("Aditivo 1");
    // Antes da aprovação, nada muda na obra
    expect((await planilha()).total).toBe(100000);
    expect(await qtd(A)).toBe(120);
    const lista = (await chamar("aditivos", "GET", { id: obra })).json;
    expect(lista.resumo).toMatchObject({ valorOriginal: 100000, aditivos: 0, valorVigente: 100000, prazoOriginal: "2027-04-30", prazoVigente: "2027-04-30" });
  });

  it("só o aprovado entra: planilha, valor vigente, prazo, custo, receita e a medição em rascunho com os novos limites", async () => {
    const id = await criar(ADITIVO_1(-2));
    // Outro aditivo em rascunho (B +1 = +33,33) não entra no vigente
    await criar({ data: "2027-02-11", motivo: "Mais uma grelha (fictício)", tipos: ["VALOR"], linhas: [{ tipo: "ALTERACAO", itemId: B, quantidade: 1 }] });
    // A medição 2 em rascunho ANTES da aprovação: vê só os 3 itens do contrato
    const med2 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.id;
    expect((await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json.linhas).toHaveLength(3);
    // O link pede a assinatura
    expect((await chamar("enviar", "POST", { id: obra, aditivoId: id, corpo: { canal: "LINK" } })).status).toBe(200);
    const sem = await chamar("linkAprovar", "POST", { token: await tokenDe(id), corpo: { nome: "Marta Lins (fictícia)", assinaturaUrl: null } });
    expect(sem.status).toBe(400);
    expect(sem.json.campos.assinaturaUrl).toBeTruthy();
    const r = await chamar("linkAprovar", "POST", { token: await tokenDe(id), corpo: { nome: "Marta Lins (fictícia)", documento: "Síndica", assinaturaUrl: ASSINATURA } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    // Dois cliques: o segundo não aprova de novo
    expect((await chamar("linkAprovar", "POST", { token: await tokenDe(id), corpo: { nome: "Marta Lins (fictícia)", assinaturaUrl: ASSINATURA } })).status).toBe(409);

    // A planilha do contrato: os itens novos (origem Aditivo 1) e as quantidades novas; o total é o vigente
    const p = await planilha();
    expect(p.total).toBe(101758.24);
    expect(p.capitulos.map((c: any) => [c.nome, c.itens.map((i: any) => [i.descricao, i.quantidade, i.origem])])).toEqual([
      ["Dutos", [["Duto galvanizado", 150, "CONTRATO"], ["Grelha de insuflamento", 2, "CONTRATO"], ["Damper corta-fogo", 4, "ADITIVO"]]],
      ["Equipamentos", [["Split 36.000 BTU/h", 8, "CONTRATO"]]],
      ["Aditivo 1", [["Exaustor do depósito", 1, "ADITIVO"]]],
    ]);
    const damper = p.capitulos[0].itens[2].id;
    expect(p.aditivos.origem[damper]).toBe("Aditivo 1");
    expect(p.aditivos.alterados[A]).toBe("Aditivo 1");
    // O valor original e o vigente; o prazo
    const lista = (await chamar("aditivos", "GET", { id: obra })).json;
    expect(lista.resumo).toMatchObject({ valorOriginal: 100000, aditivos: 1758.24, valorVigente: 101758.24, prazoOriginal: "2027-04-30", prazoVigente: "2027-06-30" });
    const { carregarProjeto } = await import("@/lib/projetos/servidor");
    expect((await carregarProjeto("e1", obra))!.aditivos).toEqual({ total: 2, aprovados: 1, valor: 1758.24, valorVigente: 101758.24, prazoOriginal: "2027-04-30" });
    const trilha = await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "ADITIVO", detalhes: { startsWith: "Aditivo 1 aprovado" } } });
    expect(trilha.detalhes).toBe("Aditivo 1 aprovado pelo cliente no link (Marta Lins (fictícia)): +R$ 1.758,24 (valor vigente R$ 101.758,24); prazo final 30/04/2027 → 30/06/2027.");
    // O custo do aditivo na planilha de custo ("Aditivo 1": 4 × 800 = 3.200) e a receita do lucro previsto
    const custo = (await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json;
    expect(custo.capitulos.map((c: any) => [c.nome, c.grupo, c.subtotal])).toEqual([["Aditivo 1", "MATERIAL", 3200]]);
    const { resultadoDaObra } = await import("@/lib/projetos/custo-server");
    const res = await resultadoDaObra("e1", obra);
    expect(res.receita).toBe(101758.24);
    // O plano de recebimento confere contra o vigente
    const plano = (await chamar("recebimento", "GET", { id: obra })).json;
    expect(plano.pelasMedicoes).toBe(101758.24);
    expect(plano.aditivos).toEqual({ valor: 1758.24, vigente: 101758.24 });

    // A medição 2 acompanhou a planilha: 5 linhas e os novos limites (C passa de 100% com 4: o saldo é 3)
    const m2 = (await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json;
    expect(m2.linhas.map((l: any) => [l.descricao, l.quantidadeContratada, l.quantidadeAnterior, l.limite])).toEqual([
      ["Duto galvanizado", 150, 48, 102], ["Grelha de insuflamento", 2, 0, 2], ["Split 36.000 BTU/h", 8, 5, 3], ["Damper corta-fogo", 4, 0, 4], ["Exaustor do depósito", 1, 0, 1],
    ]);
    const exaustor = m2.linhas[4].itemId;
    const passa = await salvarMedicao(med2, { [C]: 4 });
    expect(passa.status).toBe(400);
    const ok = await salvarMedicao(med2, { [A]: 102, [B]: 2, [C]: 3, [damper]: 4, [exaustor]: 1 });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    const m2b = (await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json;
    expect(m2b.linhas.map((l: any) => l.valorPeriodo)).toEqual([25500, 66.67, 20970, 4938.24, 3333.33]);
    expect(m2b.valores.valorBruto).toBe(54808.24);
    // Medição 1 + medição 2 = o vigente: 100% medido
    const meds = (await chamar("medicoes", "GET", { id: obra })).json;
    expect(meds.resumo).toMatchObject({ contratado: 101758.24, medido: 101758.24, saldo: 0 });

    // Cancelar o aprovado já medido: recusa (nada muda)
    const c = await chamar("cancelar", "POST", { id: obra, aditivoId: id, corpo: { motivo: "Cliente desistiu (fictício)" } });
    expect(c.status).toBe(409);
    expect(c.json.erro).toBe('O item "Damper corta-fogo" já foi medido (4).');
    expect((await planilha()).total).toBe(101758.24);
  });

  it("a obra de um orçamento com entrada, com aditivo aprovado: a entrada combinada, o valor vigente e o custo do aditivo juntos", async () => {
    // O orçamento de 100.000,00: entrada de 30.000,00 e saldo de 70.000,00. O aditivo soma 1.758,24 e custa 3.200,00
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", clienteId: "c1", criadoPorId: "uA", codigo: "ORC-BQ", tokenPublico: "tbq", nome: "Sede (fictícia)", status: "APROVADO", totalGeral: 100000,
      parcelasPlano: [{ vencimento: "2027-01-05", valor: 30000, entrada: { tipo: "PERCENTUAL", valor: 30 } }, { vencimento: "2027-03-05", valor: 70000 }],
    } });
    await prisma.projeto.update({ where: { id: obra }, data: { orcamentoId: orc.id } });
    const id = await criar(ADITIVO_1(-2));
    expect((await chamar("aditivo", "GET", { id: obra, aditivoId: id })).json.linhas.map((l: any) => l.custoUnitario)).toEqual([800, null, null, null, null]);
    await aprovarPeloLink(id);
    const plano = (await chamar("recebimento", "GET", { id: obra })).json;
    expect(plano.aditivos).toEqual({ valor: 1758.24, vigente: 101758.24 });
    expect(plano.doOrcamento).toEqual([{ vencimento: "2027-01-05", valor: 30000 }, { vencimento: "2027-03-05", valor: 70000 }]);
    const salvar = async (corpo: object) => {
      const r = await chamar("recebimento", "PUT", { id: obra, corpo: { faturamento: "SERVICO", ...corpo } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      return r.json;
    };
    // Entrada + parcelas como o orçamento combinou: o aviso diz o que o aditivo deixou por planejar
    const [e, s] = plano.doOrcamento;
    const r = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [{ tipo: "ENTRADA", ...e }, { tipo: "PARCELA", ...s }] });
    expect(r.aviso.replace(/\u00a0/g, " ")).toBe("O plano soma R$ 100.000,00: R$ 1.758,24 abaixo do valor vigente (contrato + aditivos).");
    // No Misto, a entrada do orçamento e o resto do vigente pelas medições: 101.758,24 − 30.000,00
    expect(await salvar({ plano: "MISTO", linhas: [{ tipo: "ENTRADA", ...e }] })).toMatchObject({ pelasMedicoes: 71758.24, total: 30000, aviso: null });
    // O custo do aditivo entra no orçado da obra, sem mexer na receita
    expect((await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json.capitulos.map((c: any) => [c.nome, c.subtotal])).toEqual([["Aditivo 1", 3200]]);
    const { resultadoDaObra } = await import("@/lib/projetos/custo-server");
    expect((await resultadoDaObra("e1", obra)).receita).toBe(101758.24);
  });

  it("a grade não muda a quantidade nem o preço do item definido pelo aditivo, e não o exclui", async () => {
    const id = await criar(ADITIVO_1(-2));
    expect((await chamar("aprovar", "POST", { id: obra, aditivoId: id, form: formAprovacao("Marta Lins (fictícia)") })).status).toBe(200);
    const doc = await prisma.projetoDocumento.findFirst({ where: { projetoId: obra, tipo: "ADITIVO" } });
    expect(doc.descricao).toBe("Aprovação do aditivo 1");
    const p = await planilha();
    const grade = (mudar: (c: any[]) => any[]) => ({ base: p.versao, capitulos: mudar(p.capitulos.map((c: any) => ({ ...c, itens: c.itens.map((i: any) => ({ ...i })) }))) });
    const muda = await chamar("planilha", "PUT", { id: obra, planilha: "contrato", corpo: grade((cs) => { cs[0].itens[0].quantidade = 160; return cs; }) });
    expect(muda.status).toBe(409);
    expect(muda.json.campos["capitulos.0.itens.0.quantidade"]).toBe("Definido pelo Aditivo 1. Altere por um novo aditivo.");
    const sai = await chamar("planilha", "PUT", { id: obra, planilha: "contrato", corpo: grade((cs) => { cs[2].itens = []; return cs; }) });
    expect(sai.status).toBe(409);
    expect(sai.json.erro).toContain('"Exaustor do depósito" foi definido pelo Aditivo 1');
    // A descrição e a etapa continuam editáveis
    const desc = await chamar("planilha", "PUT", { id: obra, planilha: "contrato", corpo: grade((cs) => { cs[0].itens[2].descricao = "Damper corta-fogo 30×30"; return cs; }) });
    expect(desc.status, JSON.stringify(desc.json)).toBe(200);
  });

  it("cancelar o aprovado não medido desfaz tudo: itens, quantidades, custo, prazo e a linha da medição em rascunho", async () => {
    const id = await criar(ADITIVO_1(-2));
    const med2 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.id;
    await aprovarPeloLink(id);
    expect((await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json.linhas).toHaveLength(5);
    const c = await chamar("cancelar", "POST", { id: obra, aditivoId: id, corpo: { motivo: "Escopo retirado (fictício)" } });
    expect(c.status, JSON.stringify(c.json)).toBe(200);
    const p = await planilha();
    expect(p.total).toBe(100000);
    expect(p.capitulos.map((c: any) => c.nome)).toEqual(["Dutos", "Equipamentos"]);
    expect([await qtd(A), await qtd(B), await qtd(C)]).toEqual([120, 3, 10]);
    expect(p.aditivos).toBeNull();
    expect((await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json.capitulos).toEqual([]);
    const o = await prisma.projeto.findUnique({ where: { id: obra } });
    expect(o.dataFim.toISOString().slice(0, 10)).toBe("2027-04-30");
    const m2 = (await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json;
    expect(m2.linhas.map((l: any) => [l.descricao, l.quantidadeContratada])).toEqual([["Duto galvanizado", 120], ["Grelha de insuflamento", 3], ["Split 36.000 BTU/h", 10]]);
    const lista = (await chamar("aditivos", "GET", { id: obra })).json;
    expect(lista.resumo).toMatchObject({ aditivos: 0, valorVigente: 100000, prazoVigente: "2027-04-30" });
    expect(lista.aditivos[0].situacao).toBe("CANCELADO");
    // O link do cancelado não abre mais
    const { carregarDocumentoAditivo } = await import("@/lib/projetos/aditivo-server");
    expect(await carregarDocumentoAditivo({ token: await tokenDe(id) })).toBeNull();
  });

  it("cancelar: recusa com o acréscimo medido e com aditivo aprovado depois no mesmo item", async () => {
    const id1 = await criar({ data: "2027-02-10", motivo: "Mais dutos (fictício)", tipos: ["VALOR"], linhas: [{ tipo: "ALTERACAO", itemId: A, quantidade: 30 }] });
    await aprovarPeloLink(id1);
    // Mede 80 m de A (48 + 80 = 128 > 120 do contrato original): o acréscimo foi medido
    const med2 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.id;
    expect((await salvarMedicao(med2, { [A]: 80 })).status).toBe(200);
    const c = await chamar("cancelar", "POST", { id: obra, aditivoId: id1, corpo: { motivo: "Teste (fictício)" } });
    expect(c.status).toBe(409);
    expect(c.json.erro).toBe('O acréscimo do item "Duto galvanizado" já foi medido.');
    // Medindo só 70 m (48 + 70 = 118 ≤ 120), cancelaria — mas o Aditivo 2, aprovado depois, mexe no mesmo item
    expect((await salvarMedicao(med2, { [A]: 70 })).status).toBe(200);
    const id2 = await criar({ data: "2027-02-20", motivo: "Mais 10 m (fictício)", tipos: ["VALOR"], linhas: [{ tipo: "ALTERACAO", itemId: A, quantidade: 10 }] });
    expect((await chamar("aprovar", "POST", { id: obra, aditivoId: id2, form: formAprovacao("Marta Lins (fictícia)") })).status).toBe(200);
    expect(await qtd(A)).toBe(160);
    const c2 = await chamar("cancelar", "POST", { id: obra, aditivoId: id1, corpo: { motivo: "Teste (fictício)" } });
    expect(c2.status).toBe(409);
    expect(c2.json.erro).toBe("Cancele antes o Aditivo 2, aprovado depois e que altera os mesmos itens.");
    // Cancelando o 2 e depois o 1: volta a 120 m e ao valor original
    expect((await chamar("cancelar", "POST", { id: obra, aditivoId: id2, corpo: { motivo: "Teste (fictício)" } })).status).toBe(200);
    expect((await chamar("cancelar", "POST", { id: obra, aditivoId: id1, corpo: { motivo: "Teste (fictício)" } })).status).toBe(200);
    expect(await qtd(A)).toBe(120);
    expect((await chamar("aditivos", "GET", { id: obra })).json.resumo.valorVigente).toBe(100000);
    // A medição em rascunho voltou ao limite original (120 − 48 = 72; os 70 medidos cabem)
    expect((await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json.linhas[0]).toMatchObject({ quantidadeContratada: 120, limite: 72 });
  });

  it("o Aditivo 2 aprovado antes do 1: o cancelamento, o prazo original e o contrato antes seguem a ordem da aprovação", async () => {
    const id1 = await criar({ data: "2027-02-10", motivo: "Prazo e dutos (fictício)", tipos: ["VALOR", "PRAZO"], prazoNovo: "2027-07-31", linhas: [{ tipo: "ALTERACAO", itemId: A, quantidade: 10 }] });
    const id2 = await criar({ data: "2027-02-12", motivo: "Prazo e splits (fictício)", tipos: ["VALOR", "PRAZO"], prazoNovo: "2027-05-31", linhas: [{ tipo: "ALTERACAO", itemId: C, quantidade: 1 }] });
    await aprovarPeloLink(id2);
    const { carregarDocumentoAditivo } = await import("@/lib/projetos/aditivo-server");
    const doc = async (aditivoId: string) => (await carregarDocumentoAditivo({ empresaId: "e1", projetoId: obra, aditivoId }))!.valores;
    // O cliente lê o Aditivo 1 com o 2 já aprovado: o contrato de hoje é 100.000 + 6.990
    expect(await doc(id1)).toMatchObject({ contratoAntes: 106990, aditivo: 2500, contratoDepois: 109490 });
    await aprovarPeloLink(id1);
    expect(await doc(id1)).toMatchObject({ contratoAntes: 106990, contratoDepois: 109490 });
    expect(await doc(id2)).toMatchObject({ contratoAntes: 100000, contratoDepois: 106990 });
    expect((await chamar("aditivos", "GET", { id: obra })).json.resumo).toMatchObject({ prazoOriginal: "2027-04-30", prazoVigente: "2027-07-31" });
    // Cancelar o 2 levaria junto o prazo que o 1 mudou depois; o 1, o último aprovado, cancela
    const c2 = await chamar("cancelar", "POST", { id: obra, aditivoId: id2, corpo: { motivo: "Teste (fictício)" } });
    expect([c2.status, c2.json.erro]).toEqual([409, "Cancele antes o Aditivo 1, aprovado depois e que altera o prazo."]);
    expect((await chamar("cancelar", "POST", { id: obra, aditivoId: id1, corpo: { motivo: "Teste (fictício)" } })).status).toBe(200);
    expect((await chamar("aditivos", "GET", { id: obra })).json.resumo).toMatchObject({ prazoOriginal: "2027-04-30", prazoVigente: "2027-05-31", valorVigente: 106990 });
  });

  it("quem salva sem Ver custo: o custo segue a linha, e não a posição", async () => {
    const novo = (descricao: string, custoUnitario?: number) => ({ tipo: "NOVO", capitulo: "Dutos", descricao, unidade: "un", quantidade: 1, valorUnitario: 100, ...(custoUnitario === undefined ? {} : { custoUnitario }) });
    const base = { data: "2027-02-10", motivo: "Três itens (fictício)", tipos: ["ESCOPO"], observacao: null };
    const id = await criar({ ...base, linhas: [novo("Damper", 80), novo("Exaustor", 50), novo("Veneziana", 20)] });
    const custos = async () => (await prisma.projetoAditivoItem.findMany({ where: { aditivoId: id }, orderBy: { ordem: "asc" } })).map((l: any) => [l.descricao, l.custoUnitario === null ? null : Number(l.custoUnitario)]);
    const semCusto = async (linhas: unknown[]) => {
      so({ projetos: ["visualizar", "editar"] });
      const r = await chamar("aditivo", "PUT", { id: obra, aditivoId: id, corpo: { ...base, linhas } });
      como();
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    };
    await semCusto([novo("Exaustor"), novo("Veneziana")]);
    expect(await custos()).toEqual([["Exaustor", 50], ["Veneziana", 20]]);
    await semCusto([novo("Exaustor axial"), novo("Veneziana")]);
    expect(await custos()).toEqual([["Exaustor axial", 50], ["Veneziana", 20]]);
    await semCusto([novo("Exaustor axial"), novo("Veneziana"), novo("Tela")]);
    expect(await custos()).toEqual([["Exaustor axial", 50], ["Veneziana", 20], ["Tela", null]]);
  });

  it("a supressão é conferida de novo na aprovação, contra o medido de agora", async () => {
    // C −4 (10 → 6) com 5 medidos: aceito no rascunho
    const id = await criar({ data: "2027-02-10", motivo: "Menos splits (fictício)", tipos: ["VALOR"], linhas: [{ tipo: "ALTERACAO", itemId: C, quantidade: -4 }] });
    // Mais 2 un medidas depois (5 + 2 = 7 > 6)
    const med2 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.id;
    expect((await salvarMedicao(med2, { [C]: 2 })).status).toBe(200);
    const r = await chamar("aprovar", "POST", { id: obra, aditivoId: id, form: formAprovacao("Marta Lins (fictícia)") });
    expect(r.status).toBe(400);
    expect(r.json.campos["linhas.0.quantidade"]).toBe("A supressão deixa o item abaixo do já medido (7 un).");
    expect(await qtd(C)).toBe(10);
    expect((await prisma.projetoAditivo.findUnique({ where: { id } })).situacao).toBe("RASCUNHO");
  });

  it("situações: recusa pelo link, volta a rascunho, prazo sem itens, excluir só rascunho", async () => {
    const id = await criar({ data: "2027-02-10", motivo: "Chuvas de fevereiro (fictício)", tipos: ["PRAZO"], prazoNovo: "2027-05-31", linhas: [] });
    // Prazo igual ao atual: erro no campo
    const igual = await chamar("aditivo", "PUT", { id: obra, aditivoId: id, corpo: { data: "2027-02-10", motivo: "Chuvas (fictício)", tipos: ["PRAZO"], prazoNovo: "2027-04-30", linhas: [] } });
    expect(igual.status).toBe(400);
    expect(igual.json.campos.prazoNovo).toBe("O novo prazo é igual ao prazo atual.");
    // Itens sem Escopo ou Valor: erro no tipo
    const semTipo = await chamar("aditivo", "PUT", { id: obra, aditivoId: id, corpo: { data: "2027-02-10", motivo: "Chuvas (fictício)", tipos: ["PRAZO"], prazoNovo: "2027-05-31", linhas: [{ tipo: "ALTERACAO", itemId: A, quantidade: 1 }] } });
    expect(semTipo.json.campos.tipos).toBe("Marque Escopo ou Valor para lançar itens.");
    expect((await chamar("enviar", "POST", { id: obra, aditivoId: id, corpo: { canal: "LINK" } })).status).toBe(200);
    expect((await chamar("aditivo", "DELETE", { id: obra, aditivoId: id })).status).toBe(409);
    const rec = await chamar("linkRecusar", "POST", { token: await tokenDe(id), corpo: { nome: "Marta Lins (fictícia)", motivo: "Prazo longo demais (fictício)" } });
    expect(rec.status).toBe(200);
    expect((await prisma.projetoAditivo.findUnique({ where: { id } })).situacao).toBe("RECUSADO");
    expect((await chamar("reabrir", "POST", { id: obra, aditivoId: id })).status).toBe(200);
    const salvo = await chamar("aditivo", "PUT", { id: obra, aditivoId: id, corpo: { data: "2027-02-10", motivo: "Chuvas (fictício)", tipos: ["PRAZO"], prazoNovo: "2027-05-15", linhas: [] } });
    expect(salvo.status, JSON.stringify(salvo.json)).toBe(200);
    expect((await chamar("aprovar", "POST", { id: obra, aditivoId: id, form: formAprovacao("Marta Lins (fictícia)") })).status).toBe(200);
    const o = await prisma.projeto.findUnique({ where: { id: obra } });
    expect(o.dataFim.toISOString().slice(0, 10)).toBe("2027-05-15");
    expect((await chamar("aditivos", "GET", { id: obra })).json.resumo).toMatchObject({ aditivos: 0, valorVigente: 100000, prazoOriginal: "2027-04-30", prazoVigente: "2027-05-15" });
    // O PDF sai
    const pdf = await chamar("pdf", "GET", { id: obra, aditivoId: id });
    expect(pdf.status).toBe(200);
    expect(pdf.res.headers.get("content-type")).toContain("application/pdf");
    // Rascunho: excluir
    const id2 = await criar({ data: "2027-02-11", motivo: "Rascunho (fictício)", tipos: ["VALOR"], linhas: [{ tipo: "ALTERACAO", itemId: B, quantidade: 1 }] });
    expect((await chamar("aditivo", "DELETE", { id: obra, aditivoId: id2 })).status).toBe(200);
    const hist = await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "ADITIVO" }, orderBy: { criadoEm: "asc" } });
    expect(hist.map((h: any) => h.detalhes)).toContain("Aditivo 1 aprovado (documento do cliente: aditivo-assinado.pdf): prazo final 30/04/2027 → 15/05/2027.");
  });

  it("plano Misto: o desconto da entrada se espalha sobre o valor vigente (contas à mão)", async () => {
    // Entrada de 30.000,00; a medição 1 (46.950,00) não descontou nada (a obra era Por medição)
    await prisma.projeto.update({ where: { id: obra }, data: { planoRecebimento: "MISTO" } });
    await prisma.projetoParcela.create({ data: { empresaId: "e1", projetoId: obra, tipo: "ENTRADA", ordem: 1, vencimento: new Date("2027-01-05T00:00:00Z"), valor: 30000 } });
    const id = await criar({ data: "2027-02-10", motivo: "Cortina de ar (fictício)", tipos: ["ESCOPO"], linhas: [{ tipo: "NOVO", capitulo: "Equipamentos", descricao: "Cortina de ar", unidade: "un", quantidade: 1, valorUnitario: 10000 }] });
    expect((await chamar("aprovar", "POST", { id: obra, aditivoId: id, form: formAprovacao("Marta Lins (fictícia)") })).status).toBe(200);
    const med2 = (await chamar("medicoes", "POST", { id: obra, corpo: { periodoInicio: "2027-02-01", periodoFim: "2027-02-28" } })).json.id;
    const cortina = (await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json.linhas.find((l: any) => l.descricao === "Cortina de ar").itemId;
    expect((await salvarMedicao(med2, { [A]: 72, [cortina]: 1 })).status).toBe(200);
    // Bruto: A 72 m = 18.000,00 + cortina 10.000,00 = 28.000,00. Vigente 110.000,00; acumulado 46.950,00 + 28.000,00 = 74.950,00.
    // Alvo: 30.000 × 74.950 ÷ 110.000 = 20.440,909… → 20.440,91 (pelo valor fechado de 100.000 seria 22.485,00); já descontado 0.
    const v = (await chamar("medicao", "GET", { id: obra, medicaoId: med2 })).json.valores;
    expect(v).toMatchObject({ valorBruto: 28000, descontoEntrada: 20440.91, valorLiquido: 7559.09 });
    // O que ficou gravado (é o que vira conta a receber) é o mesmo
    const gravada = await prisma.projetoMedicao.findUnique({ where: { id: med2 } });
    expect([Number(gravada.valorBruto), Number(gravada.descontoEntrada), Number(gravada.valorLiquido)]).toEqual([28000, 20440.91, 7559.09]);
  });

  it("permissão, obra que mede por etapas, outra empresa", async () => {
    so({ projetos: ["visualizar"] });
    expect((await chamar("aditivos", "POST", { id: obra, corpo: ADITIVO_1(-2) })).status).toBe(403);
    expect((await chamar("aditivos", "GET", { id: obra })).status).toBe(200);
    como(permissoesTotais(), "e2");
    expect((await chamar("aditivos", "GET", { id: obra })).status).toBe(404);
    como();
    // Obra sem planilha que mede pelas etapas com valor: itens não entram (só prazo)
    const o2 = (await chamar("projetos", "POST", { corpo: { titulo: "Loja (fictícia)", clienteId: "c1", dataInicio: "2027-01-01", dataFim: "2027-04-30", valorFechado: 50000 } })).json.id;
    await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: o2, ordem: 1, nome: "Instalação", valor: 50000 } });
    const r = await chamar("aditivos", "POST", { id: o2, corpo: { data: "2027-02-10", motivo: "Mais (fictício)", tipos: ["ESCOPO"], linhas: [{ tipo: "NOVO", capitulo: "Aditivo 1", descricao: "Cortina de ar", quantidade: 1, valorUnitario: 2000 }] } });
    expect(r.status).toBe(400);
    expect(r.json.campos.linhas).toBe("A obra mede pelas etapas com valor. Cadastre a planilha do contrato para lançar itens no aditivo.");
  });
});
