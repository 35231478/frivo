/**
 * QA-49 (Crítico) e QA-50 (Alto), rodada 4 da QA. Rotas reais, Prisma real, PostgreSQL real (schema descartável).
 *
 * QA-49: a medição Adicional ligada a um contrato, aprovada, não criava conta a receber. A conta nascia com o mês do
 * contrato (refMes/refAno), batia no índice único da conta da mensalidade, o erro era engolido e a medição seguia
 * aprovada e depois "paga" sem dinheiro no caixa. Prova:
 *  - a Adicional aprovada ganha a SUA conta (valor dela, ligada ao contrato, sem o mês); a mensalidade fica como está;
 *  - com a previsão da mensalidade ainda prevista, a Adicional não a adota (antes trocava 1.500 por 380);
 *  - "Informar recebimento" baixa a conta da Adicional (o dinheiro entra);
 *  - medição sem conta nenhuma não fica paga.
 *
 * QA-50: a Nova medição Mensal fixo de um mês já cobrado só avisava, e deixava criar e aprovar. Prova:
 *  - criar é recusado (409) com o motivo, e nada nasce; salvar a edição para esse mês também;
 *  - a Adicional do mesmo mês passa;
 *  - a medição que já existia nesse estado (criada antes da correção) não é aprovada: o erro sobe com o motivo, a
 *    medição continua aguardando aprovação e nenhuma conta nasce.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/qa49-qa50-medicao-contrato-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { comContaDaBaixa } from "../util/conta-da-baixa";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa4950_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  corpo = await comContaDaBaixa(rota, metodo, corpo, sessao.atual?.user?.empresaId, params); // pergunta 7: baixa sempre com conta
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("QA-49 e QA-50: a medição com contrato sempre tem a sua conta, e o mês já cobrado não é cobrado de novo (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;

  const criarContrato = async (clienteId: string) => {
    const numero = `CT-${44 + ++seq}`;
    const r = await chamar("contratos", "POST", {}, {
      numero, clienteId, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1500, dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5,
    });
    expect(r.status).toBe(201);
    return { id: r.json.id as string, numero };
  };
  const mensalidade = (contratoId: string, ano: number, mes: number) => prisma.contaReceber.findFirst({ where: { contratoId, refAno: ano, refMes: mes } });
  const novaMedicao = (corpo: Record<string, unknown>) => chamar("medicoes", "POST", {}, {
    itens: [{ tipo: "SERVICO", descricao: "Troca de capacitor", quantidade: 1, valorUnitario: 380 }], ...corpo,
  });
  const acao = (id: string, corpo: Record<string, unknown>) => chamar("medicoes/[id]/acao", "POST", { id }, corpo);
  const enviarEAprovar = async (id: string) => {
    expect((await acao(id, { acao: "ENVIAR" })).status).toBe(200);
    return acao(id, { acao: "APROVAR_MANUAL" });
  };
  const contasDaMedicao = (medicaoId: string) => prisma.contaReceber.findMany({ where: { medicaoId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Exemplo" } });
    await prisma.cliente.createMany({ data: Array.from({ length: 4 }, (_, i) => ({
      id: `c${i + 1}`, empresaId: "e1", nome: `Cliente ${i + 1}`, cpfCnpj: `${String(i + 10).padStart(2, "0")}.111.111/0001-11`, diaFaturamento: 1,
    })) });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T15:00:00.000Z"));
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("QA-49: Adicional com contrato, num mês que já tem conta: a aprovação cria a conta dela, e o recebimento entra no caixa", async () => {
    const ct = await criarContrato("c1");
    // Março já cobrado (como a CT-45/202703 do QA): a mensalidade lançada, em aberto
    const marco = await mensalidade(ct.id, 2027, 3);
    await prisma.contaReceber.update({ where: { id: marco.id }, data: { status: "A_RECEBER" } });

    const criada = await novaMedicao({ clienteId: "c1", contratoId: ct.id, tipo: "ADICIONAL", mes: 3, ano: 2027 });
    expect(criada.status).toBe(201);
    const aprovada = await enviarEAprovar(criada.json.id);
    expect(aprovada.status).toBe(200);

    // A conta da Adicional: o valor dela, ligada ao contrato e à medição, sem ocupar o mês da mensalidade
    const contas = await contasDaMedicao(criada.json.id);
    expect(contas.map((c: any) => [Number(c.valor), c.contratoId, c.refAno, c.refMes, c.status])).toEqual([[380, ct.id, null, null, "PREVISTO"]]);
    // A mensalidade de março continua a mesma
    const marcoDepois = await prisma.contaReceber.findUnique({ where: { id: marco.id } });
    expect([marcoDepois.status, Number(marcoDepois.valor), marcoDepois.medicaoId]).toEqual(["A_RECEBER", 1500, null]);

    // "Informar recebimento": a conta da Adicional fica recebida (o dinheiro entra)
    expect((await acao(criada.json.id, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-12-08", contaBancariaId: "cb1" })).status).toBe(200);
    const [recebida] = await contasDaMedicao(criada.json.id);
    expect([recebida.status, Number(recebida.valorRecebido ?? recebida.valor)]).toEqual(["RECEBIDO", 380]);
  });

  it("QA-49: com a previsão da mensalidade ainda prevista, a Adicional não a adota (a mensalidade continua 1.500, prevista)", async () => {
    const ct = await criarContrato("c2");
    const abril = await mensalidade(ct.id, 2027, 4);
    expect(abril.status).toBe("PREVISTO");

    const criada = await novaMedicao({ clienteId: "c2", contratoId: ct.id, tipo: "ADICIONAL", mes: 4, ano: 2027 });
    expect((await enviarEAprovar(criada.json.id)).status).toBe(200);

    expect((await contasDaMedicao(criada.json.id)).map((c: any) => [c.id === abril.id, Number(c.valor), c.refMes])).toEqual([[false, 380, null]]);
    const abrilDepois = await prisma.contaReceber.findUnique({ where: { id: abril.id } });
    expect([abrilDepois.status, Number(abrilDepois.valor), abrilDepois.medicaoId]).toEqual(["PREVISTO", 1500, null]);
  });

  it("QA-50: Mensal fixo de um mês já cobrado não é criado nem salvo nesse mês; a Adicional do mesmo mês passa", async () => {
    const ct = await criarContrato("c3");
    // Fevereiro recebido direto na previsão (como a CT-45/202702 do QA)
    const fev = await mensalidade(ct.id, 2027, 2);
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { id: fev.id }, { data: "2026-12-08" })).status).toBe(201);

    const antes = await prisma.medicao.count({ where: { clienteId: "c3" } });
    const r = await novaMedicao({ clienteId: "c3", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 2, ano: 2027 });
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(`A competência 02/2027 do contrato ${ct.numero} já foi cobrada na conta ${fev.numero}. Para cobrar um serviço a mais neste mês, use o tipo Adicional.`);
    expect(await prisma.medicao.count({ where: { clienteId: "c3" } })).toBe(antes);

    // A edição também não leva um Mensal fixo de outro mês para fevereiro
    const maio = await novaMedicao({ clienteId: "c3", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 5, ano: 2027 });
    expect(maio.status).toBe(201);
    const editar = await chamar("medicoes/[id]", "PUT", { id: maio.json.id }, {
      clienteId: "c3", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 2, ano: 2027,
      itens: [{ tipo: "SERVICO", descricao: "Mensalidade", quantidade: 1, valorUnitario: 1500 }],
    });
    expect(editar.status).toBe(409);
    expect((await prisma.medicao.findUnique({ where: { id: maio.json.id } })).mes).toBe(5);
    // Salvar a própria medição de maio (o mês dela) continua valendo
    const salvarMaio = await chamar("medicoes/[id]", "PUT", { id: maio.json.id }, {
      clienteId: "c3", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 5, ano: 2027,
      itens: [{ tipo: "SERVICO", descricao: "Mensalidade", quantidade: 1, valorUnitario: 1500 }],
    });
    expect(salvarMaio.status).toBe(200);

    // Um serviço a mais em fevereiro: a Adicional passa
    expect((await novaMedicao({ clienteId: "c3", contratoId: ct.id, tipo: "ADICIONAL", mes: 2, ano: 2027 })).status).toBe(201);
  });

  it("QA-50: a medição Mensal fixo que já existia num mês cobrado não é aprovada; o motivo volta, nada muda e não fica paga", async () => {
    const ct = await criarContrato("c4");
    const jun = await mensalidade(ct.id, 2027, 6);
    await prisma.contaReceber.update({ where: { id: jun.id }, data: { status: "A_RECEBER" } });
    // Criada antes da correção (como a MED-31 do QA): gravada direto, aguardando aprovação
    const med = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c4", contratoId: ct.id, numero: "MED-31", tipo: "MENSAL_FIXO", mes: 6, ano: 2027, status: "AGUARDANDO_APROVACAO",
      valorTotal: 1500, valorLiquido: 1500, tokenPublico: "tok-med-31",
      itens: { create: [{ tipo: "SERVICO", descricao: `Contrato ${ct.numero} — junho/2027`, quantidade: 1, valorUnitario: 1500, valorTotal: 1500, ordem: 0 }] },
    } });

    const r = await acao(med.id, { acao: "APROVAR_MANUAL" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(`A competência 06/2027 do contrato ${ct.numero} já foi cobrada na conta ${jun.numero}. Nada foi aprovado: cancele esta fatura ou, para cobrar um serviço a mais, faça uma fatura do tipo Adicional.`);
    const depois = await prisma.medicao.findUnique({ where: { id: med.id } });
    expect([depois.status, depois.dataAprovacao]).toEqual(["AGUARDANDO_APROVACAO", null]);
    expect(await contasDaMedicao(med.id)).toHaveLength(0);

    // O link público do cliente também não aprova (sem dizer o motivo interno)
    const pub = await chamar("publico/medicoes/[token]/aprovar", "POST", { token: "tok-med-31" }, {
      nome: "Carlos Souza", cpf: "529.982.247-25", assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg",
    });
    expect(pub.status).toBe(409);
    expect(pub.json.erro).toBe("Esta fatura precisa de um ajuste da empresa antes da aprovação. Fale com quem a enviou.");
    expect((await prisma.medicao.findUnique({ where: { id: med.id } })).status).toBe("AGUARDANDO_APROVACAO");
  });

  it("medição aprovada sem conta nenhuma (dado antigo) não fica paga: o recebimento não teria onde entrar", async () => {
    const med = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c4", numero: "MED-26", tipo: "ADICIONAL", status: "PC_RECEBIDO", dataAprovacao: new Date(),
      valorTotal: 380, valorLiquido: 380, tokenPublico: "tok-med-26",
    } });
    const r = await acao(med.id, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-12-08", contaBancariaId: "cb1" });
    expect(r.status).toBe(409);
    expect((await prisma.medicao.findUnique({ where: { id: med.id } })).status).toBe("PC_RECEBIDO");
  });

  it("contrato de outra empresa na medição: recusado, sem dizer nada dele", async () => {
    await prisma.cliente.create({ data: { id: "cx", empresaId: "e2", nome: "Cliente X", cpfCnpj: "77.111.111/0001-11", diaFaturamento: 1 } });
    const alheio = await prisma.contrato.create({ data: {
      empresaId: "e2", clienteId: "cx", numero: "CT-OUTRA", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900,
      dataInicio: new Date("2026-11-01T00:00:00Z"), dataFim: new Date("2027-10-31T00:00:00Z"),
    } });
    const r = await novaMedicao({ clienteId: "c1", contratoId: alheio.id, tipo: "MENSAL_FIXO", mes: 2, ano: 2027 });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("Contrato inválido: escolha um contrato deste cliente.");
  });

  it("caçada FA-4: três Mensal fixo do mesmo mês ao mesmo tempo: só uma fatura nasce, as outras = 409", async () => {
    const ct = await criarContrato("c2");
    const rs = await Promise.all([1, 2, 3].map(() => novaMedicao({ clienteId: "c2", contratoId: ct.id, tipo: "MENSAL_FIXO", mes: 4, ano: 2027 })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await prisma.medicao.count({ where: { contratoId: ct.id, mes: 4, ano: 2027, status: { not: "CANCELADA" } } })).toBe(1);
  });

  it("caçada FA-9: GET /api/medicoes com status ou tipo inválido ignora o filtro (antes, 500 do Prisma)", async () => {
    const { GET } = await import("@/app/api/medicoes/route");
    for (const qs of ["status=XYZ", "tipo=QUALQUER", "status=PAGO"]) {
      const res = await GET(new NextRequest(`http://localhost/api/medicoes?${qs}`));
      expect([qs, res.status]).toEqual([qs, 200]);
    }
  });

  it("caçada FA-5: contrato de OUTRO cliente da mesma empresa: recusado, na criação e na edição; o mês do outro fica livre", async () => {
    const doC4 = await criarContrato("c4");
    const r = await novaMedicao({ clienteId: "c3", contratoId: doC4.id, tipo: "MENSAL_FIXO", mes: 3, ano: 2027 });
    expect([r.status, r.json.erro]).toEqual([400, "Contrato inválido: escolha um contrato deste cliente."]);
    expect(await prisma.medicao.count({ where: { contratoId: doC4.id } })).toBe(0);
    const avulsa = await novaMedicao({ clienteId: "c3", tipo: "ADICIONAL" });
    expect(avulsa.status).toBe(201);
    const editar = await chamar("medicoes/[id]", "PUT", { id: avulsa.json.id }, {
      clienteId: "c3", contratoId: doC4.id, tipo: "MENSAL_FIXO", mes: 3, ano: 2027,
      itens: [{ tipo: "SERVICO", descricao: "Troca de capacitor", quantidade: 1, valorUnitario: 380 }],
    });
    expect(editar.status).toBe(400);
    expect((await prisma.medicao.findUnique({ where: { id: avulsa.json.id } })).contratoId).toBeNull();
  });
});
