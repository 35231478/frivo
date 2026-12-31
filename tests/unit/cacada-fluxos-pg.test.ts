/**
 * Caçada de fluxos: as passagens entre módulos e o caminho de volta. Rotas reais, PostgreSQL real.
 *  - FX-01/02/03: cancelar a fatura com boleto vivo, NFS-e viva ou já paga; tudo desfeito numa transação;
 *  - FX-07: boleto cancelado no banco devolve a fatura a "NF emitida"; o estorno respeita o boleto ainda vivo;
 *  - FX-08: cancelar a fatura de contrato cancelado não devolve previsão (reativado, ela volta); do encerrado, a do mês
 *    corrente volta (a parcela atual ainda é cobrada);
 *  - FX-04: orçamento aprovado cuja OS foi cancelada gera outra OS, e a antiga não reabre;
 *  - FX-05: a OS cujo orçamento de origem já foi faturado não é inativada;
 *  - FX-09: cancelar o orçamento da vistoria devolve a OS à fila "Orçamento a fazer"; reativar fecha de novo;
 *  - FX-10: a OS cancelada que devolveu o material e reabriu volta a separar;
 *  - FX-06: o orçamento cancelado e reativado volta ao começo do ciclo.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cacada-fluxos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { numeroFatura } from "@/lib/faturamento/fatura";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fluxos_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const banco = vi.hoisted(() => ({ nome: "Inter", cancelar: vi.fn(async () => {}) }));
vi.mock("@/lib/bancos", async (orig) => ({ ...(await orig<object>()), adaptadorDoBoleto: () => banco }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const cancelar = (id: string, extra: Record<string, unknown> = {}) => chamar("medicoes/[id]/acao", "POST", { id }, { acao: "CANCELAR", ...extra });

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Caçada de fluxos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const seq = () => String(++n).padStart(4, "0");

  const orcamento = (dados: Record<string, unknown> = {}) => prisma.orcamento.create({ data: {
    empresaId: "e1", codigo: `ORC-2026-${seq()}`, nome: "Limpeza de split", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tipo: "COMUM",
    totalGeral: 850, totalServicos: 850, tokenPublico: `tok-${n}`,
    servicos: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorUnitario: 850, valorTotal: 850, ordem: 0 }] }, ...dados,
  } });
  /** A fatura avulsa do orçamento, com a conta a receber dela */
  const faturada = async (orcamentoId: string | null = null, med: Record<string, unknown> = {}, conta: Record<string, unknown> = {}) => {
    const m = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: `MED-2026-${seq()}`, tipo: "ADICIONAL", status: "NF_EMITIDA", avulsa: true,
      valorTotal: 850, valorLiquido: 850, tokenPublico: `tm-${n}`,
      itens: { create: [{ tipo: "SERVICO", descricao: "Limpeza de split", quantidade: 1, valorUnitario: 850, valorTotal: 850, orcamentoId }] }, ...med,
    } });
    const c = await prisma.contaReceber.create({ data: {
      empresaId: "e1", numero: `CR-${seq()}`, descricao: "Limpeza de split", clienteId: "c1", medicaoId: m.id, orcamentoId, valor: 850,
      status: "A_RECEBER", dataVencimento: new Date("2026-12-30T00:00:00Z"), ...conta,
    } });
    return { m, c };
  };
  const situacao = async (x: { m: { id: string }; c: { id: string } }) => [
    (await prisma.medicao.findUnique({ where: { id: x.m.id } })).status, (await prisma.contaReceber.findUnique({ where: { id: x.c.id } })).status,
  ];
  const nota = (medicaoId: string, status: string) => prisma.notaFiscal.create({ data: {
    empresaId: "e1", medicaoId, clienteId: "c1", origem: "MEDICAO", ambiente: "PRODUCAO", status, numero: status === "CONCLUIDO" ? "9001" : null, grupo: "g",
    valorServicos: 850, discriminacao: "Limpeza", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hospital",
  } });
  const gerarOs = async (orcamentoId: string) => {
    const { gerarOsDoOrcamento } = await import("@/lib/orcamentos/gerar-os-server");
    const { prepararExecucao } = await import("@/lib/os/abertura");
    const prep: any = await prepararExecucao("e1", { titulo: "Atendimento", tecnicoIds: ["t1"] });
    if (prep.erro) throw new Error(prep.erro);
    return gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uA", orcamentoId, execucao: prep.execucao }) as Promise<any>;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql/2026-11-14_faturamento_travas_retencoes.sql")], {
      env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Exemplo" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael", cpf: "12345678909", telefone: "11999990000" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── cancelar a fatura ───────── */

  it("FX-01: com boleto emitido na conta direta, recusa e nada muda; com o boleto cancelado, cancela", async () => {
    const x = await faturada(null, {}, { boletoStatus: "EMITIDO", boletoId: "b1" });
    const r = await cancelar(x.m.id);
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain(x.c.numero);
    expect(await situacao(x)).toEqual(["NF_EMITIDA", "A_RECEBER"]);
    await prisma.contaReceber.update({ where: { id: x.c.id }, data: { boletoStatus: "CANCELADO" } });
    expect((await cancelar(x.m.id)).status).toBe(200);
    expect(await situacao(x)).toEqual(["CANCELADA", "CANCELADO"]);
  });

  it("FX-02: NFS-e em processamento espera; autorizada pede a confirmação e registra na nota; rejeitada não trava", async () => {
    const x = await faturada();
    const nf = await nota(x.m.id, "PROCESSANDO");
    let r = await cancelar(x.m.id, { notaCancelada: true });
    expect([r.status, r.json.codigo]).toEqual([409, undefined]);
    await prisma.notaFiscal.update({ where: { id: nf.id }, data: { status: "CONCLUIDO", numero: "9001" } });
    r = await cancelar(x.m.id);
    expect([r.status, r.json.codigo]).toEqual([409, "NOTA_AUTORIZADA"]);
    expect(r.json.erro).toContain("9001");
    expect(await situacao(x)).toEqual(["NF_EMITIDA", "A_RECEBER"]);
    expect((await cancelar(x.m.id, { notaCancelada: true })).status).toBe(200);
    expect(await situacao(x)).toEqual(["CANCELADA", "CANCELADO"]);
    expect((await prisma.notaFiscalEvento.findFirst({ where: { notaId: nf.id } })).tipo).toBe("FATURA_CANCELADA");

    const y = await faturada();
    await nota(y.m.id, "REJEITADO");
    expect((await cancelar(y.m.id)).status).toBe(200);
  });

  it("FX-03: fatura paga não cancela; cancelada de novo recusa", async () => {
    const x = await faturada(null, { status: "PAGO" }, { status: "RECEBIDO", valorRecebido: 850 });
    expect((await cancelar(x.m.id)).status).toBe(409);
    expect(await situacao(x)).toEqual(["PAGO", "RECEBIDO"]);
    const y = await faturada();
    const rs = await Promise.all([cancelar(y.m.id), cancelar(y.m.id), cancelar(y.m.id)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it("FX-03: receber e cancelar ao mesmo tempo: um dos dois vale, nunca fatura cancelada com dinheiro", async () => {
    for (let i = 0; i < 4; i++) {
      const x = await faturada();
      const [a, b] = await Promise.all([cancelar(x.m.id), chamar("medicoes/[id]/acao", "POST", { id: x.m.id }, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-12-20", contaBancariaId: "cb1" })]);
      expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
      expect(await situacao(x)).toEqual(a.status === 200 ? ["CANCELADA", "CANCELADO"] : ["PAGO", "RECEBIDO"]);
    }
  });

  it("cancelar com previsão absorvida e outra conta viva do orçamento: a transação não cai", async () => {
    const o = await orcamento();
    const x = await faturada();
    await prisma.contaReceber.create({ data: { empresaId: "e1", numero: `CR-${seq()}`, descricao: "Previsão", clienteId: "c1", orcamentoId: o.id, valor: 850, status: "CANCELADO", motivoCancelamento: `Faturada na medição ${x.m.numero}`, dataVencimento: new Date() } });
    await prisma.contaReceber.create({ data: { empresaId: "e1", numero: `CR-${seq()}`, descricao: "Outra", clienteId: "c1", orcamentoId: o.id, valor: 850, status: "PREVISTO", dataVencimento: new Date() } });
    expect((await cancelar(x.m.id)).status).toBe(200);
    expect(await prisma.contaReceber.count({ where: { orcamentoId: o.id, status: { not: "CANCELADO" } } })).toBe(1);
  });

  /* ───────── boleto e estorno ───────── */

  it("FX-07: cancelar o boleto devolve a fatura ao passo de emitir outro; com parcela ainda com boleto, fica", async () => {
    const x = await faturada(null, { status: "BOLETO_GERADO", nfNumero: "77" }, { boletoStatus: "EMITIDO", boletoId: "b1" });
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id: x.c.id })).status).toBe(200);
    expect(await situacao(x)).toEqual(["NF_EMITIDA", "A_RECEBER"]);

    const y = await faturada(null, { status: "BOLETO_GERADO", nfNumero: "78" }, { status: "PARCELADO" });
    const parcela = (k: number) => prisma.contaReceber.create({ data: { empresaId: "e1", numero: `${y.c.numero}/${k}`, descricao: "Parcela", clienteId: "c1", lancamentoId: y.c.id, parcelaNumero: k, valor: 425, status: "A_RECEBER", dataVencimento: new Date("2026-12-30T00:00:00Z"), boletoStatus: "EMITIDO", boletoId: `p${k}` } });
    const [p1, p2] = [await parcela(1), await parcela(2)];
    await chamar("contas-receber/[id]/boleto", "DELETE", { id: p1.id });
    expect((await situacao(y))[0]).toBe("BOLETO_GERADO");
    await chamar("contas-receber/[id]/boleto", "DELETE", { id: p2.id });
    expect((await situacao(y))[0]).toBe("NF_EMITIDA");

    // o boleto registrado à mão (com link) não é do banco: a fatura não volta
    const z = await faturada(null, { status: "BOLETO_GERADO", nfNumero: "79", boletoUrl: "https://exemplo.com/b" }, { boletoStatus: "EMITIDO", boletoId: "b3" });
    await chamar("contas-receber/[id]/boleto", "DELETE", { id: z.c.id });
    expect((await situacao(z))[0]).toBe("BOLETO_GERADO");
  });

  it("FX-07: estornar com o boleto ainda vivo volta a Boleto gerado, e não a NF emitida", async () => {
    const x = await faturada(null, { status: "BOLETO_GERADO", nfNumero: "80" }, { boletoStatus: "EMITIDO", boletoId: "b4" });
    expect((await chamar("medicoes/[id]/acao", "POST", { id: x.m.id }, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: "2026-12-20", contaBancariaId: "cb1" })).status).toBe(200);
    expect(await situacao(x)).toEqual(["PAGO", "RECEBIDO"]);
    const rec = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: x.c.id } });
    const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
    await prisma.$transaction((tx: any) => estornarRecebimento(tx, { empresaId: "e1", contaId: x.c.id, recebimentoId: rec.id, motivo: "lançado errado", usuarioId: "uA" }));
    expect(await situacao(x)).toEqual(["BOLETO_GERADO", "A_RECEBER"]);
  });

  /* ───────── contrato ───────── */

  it("FX-08: fatura cancelada com o contrato fora de Ativo: a previsão fica cancelada e volta com a reativação", async () => {
    const { mudarStatusContrato } = await import("@/lib/acoes-massa/regras");
    const { gerarPrevisaoContratoContasReceber } = await import("@/lib/financeiro-server");
    const ctx = { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana" } as any;
    const { inicioMesDiaCivil } = await import("@/lib/fuso");
    const novo = async (numero: string) => {
      const ct = await prisma.contrato.create({ data: { empresaId: "e1", clienteId: "c1", numero, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: inicioMesDiaCivil() /* o mês de Brasília: das 21h à meia-noite o do UTC já é o seguinte */, valorMensal: 1200, diaVencimento: 28 } });
      await gerarPrevisaoContratoContasReceber(ct.id, "uA");
      const c = await prisma.contaReceber.findFirst({ where: { contratoId: ct.id }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
      const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", contratoId: ct.id, numero: `MED-2026-${seq()}`, tipo: "MENSAL_FIXO", status: "NF_EMITIDA", mes: c.refMes, ano: c.refAno, valorTotal: 1200, valorLiquido: 1200, tokenPublico: `tc-${n}` } });
      await prisma.contaReceber.update({ where: { id: c.id }, data: { medicaoId: m.id, status: "A_RECEBER" } });
      return { ct, c, m };
    };
    const previstas = (contratoId: string) => prisma.contaReceber.count({ where: { contratoId, status: "PREVISTO" } });

    const x = await novo("CT-901");
    expect((await mudarStatusContrato(x.ct.id, "CANCELADO", ctx)).ok).toBe(true);
    expect(await previstas(x.ct.id)).toBe(0);
    expect((await cancelar(x.m.id)).status).toBe(200);
    expect(await previstas(x.ct.id)).toBe(0);
    expect((await prisma.contaReceber.findUnique({ where: { id: x.c.id } })).motivoCancelamento).toContain(numeroFatura(x.m.numero));
    expect((await mudarStatusContrato(x.ct.id, "ATIVO", ctx)).ok).toBe(true);
    expect((await prisma.contaReceber.findUnique({ where: { id: x.c.id } })).status).toBe("PREVISTO");

    // Encerrado (ou suspenso): o mês corrente ainda é cobrado (a parcela atual fica, como no Conta Azul), então a
    // fatura cancelada desse mês volta a ser a previsão, para o Faturar o mês cobrar de novo; as seguintes já saíram
    const w = await novo("CT-903");
    expect((await mudarStatusContrato(w.ct.id, "ENCERRADO", ctx)).ok).toBe(true);
    expect(await previstas(w.ct.id)).toBe(0);
    expect((await cancelar(w.m.id)).status).toBe(200);
    expect(await prisma.contaReceber.findUnique({ where: { id: w.c.id } })).toMatchObject({ status: "PREVISTO", medicaoId: null });
    expect(await previstas(w.ct.id)).toBe(1);

    // contrato ativo: como sempre, volta a ser a previsão da competência
    const y = await novo("CT-902");
    expect((await cancelar(y.m.id)).status).toBe(200);
    expect(await prisma.contaReceber.findUnique({ where: { id: y.c.id } })).toMatchObject({ status: "PREVISTO", medicaoId: null });
  });

  /* ───────── orçamento e OS ───────── */

  it("FX-04: a OS cancelada não prende o orçamento: gera outra, e a antiga fica substituída e não reabre", async () => {
    const o = await orcamento();
    const a = await gerarOs(o.id);
    expect(a.tipo).toBe("criada");
    expect((await gerarOs(o.id)).tipo).toBe("existente");
    expect((await chamar("ordens/[id]", "DELETE", { id: a.os.id }, { motivo: "refazer" })).status).toBe(200);
    const b = await gerarOs(o.id);
    expect(b.tipo).toBe("criada");
    expect(b.os.id).not.toBe(a.os.id);
    expect(await prisma.orcamentoOs.findMany({ where: { orcamentoId: o.id } })).toEqual([expect.objectContaining({ ordemServicoId: b.os.id })]);
    const r = await chamar("ordens/[id]", "PUT", { id: a.os.id }, { status: "ABERTA" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain(b.os.numero);
    // dois cliques no mesmo instante: uma OS só
    expect((await chamar("ordens/[id]", "DELETE", { id: b.os.id }, {})).status).toBe(200);
    const rs = await Promise.all([gerarOs(o.id), gerarOs(o.id), gerarOs(o.id)]);
    expect(rs.filter((x) => x.tipo === "criada")).toHaveLength(1);
    expect(await prisma.ordemServico.count({ where: { orcamentoOrigemId: o.id } })).toBe(1);
  });

  it("FX-04: a OS cancelada que ninguém substituiu continua reabrindo", async () => {
    const a = await gerarOs((await orcamento()).id);
    await chamar("ordens/[id]", "DELETE", { id: a.os.id }, {});
    expect((await chamar("ordens/[id]", "PUT", { id: a.os.id }, { status: "ABERTA" })).status).toBe(200);
  });

  it("FX-04: OS cancelada ainda numa fatura viva (dado antigo) não gera outra", async () => {
    const o = await orcamento();
    const a = await gerarOs(o.id);
    const x = await faturada();
    await prisma.medicaoItem.updateMany({ where: { medicaoId: x.m.id }, data: { ordemServicoId: a.os.id } });
    await prisma.ordemServico.update({ where: { id: a.os.id }, data: { status: "CANCELADA" } });
    const r = await gerarOs(o.id);
    expect(r.tipo).toBe("bloqueado");
    expect(r.erro).toContain("Cancele a fatura");
  });

  it("FX-05: a OS com o orçamento de origem faturado não é inativada; cancelada a fatura, é", async () => {
    const o = await orcamento();
    const a = await gerarOs(o.id);
    const x = await faturada(o.id);
    const r = await chamar("ordens/[id]", "DELETE", { id: a.os.id }, {});
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("Cancele a fatura");
    expect((await chamar("ordens/[id]/impacto", "GET", { id: a.os.id })).json.bloqueio).toBe(r.json.erro);
    expect((await cancelar(x.m.id)).status).toBe(200);
    expect((await chamar("ordens/[id]", "DELETE", { id: a.os.id }, {})).status).toBe(200);
  });

  it("FX-06: reativar o orçamento recomeça o ciclo e religa os lembretes; a prova do aceite antigo fica", async () => {
    const d = new Date("2026-12-01T12:00:00Z");
    const o = await orcamento({ enviadoEm: d, visualizadoEm: d, visualizacoes: 3, assinadoEm: d, assinadoPor: "Paulo", assinadoCpf: "12345678909", respostaVistaEm: d });
    expect((await chamar("orcamentos/[id]", "DELETE", { id: o.id }, {})).status).toBe(200);
    expect((await chamar("orcamentos/[id]", "PATCH", { id: o.id }, { ativo: true })).status).toBe(200);
    expect(await prisma.orcamento.findUnique({ where: { id: o.id } })).toMatchObject({
      status: "RASCUNHO", lembretesAtivos: true, enviadoEm: null, visualizadoEm: null, visualizacoes: 0, assinadoEm: null, respostaVistaEm: null, assinadoCpf: "12345678909",
    });
  });

  it("FX-09: a vistoria volta à fila quando o orçamento dela é cancelado, e sai quando ele é reativado", async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-V${seq()}`, clienteId: "c1", criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL", descricao: "Vistoria" } });
    const passado = new Date("2026-11-01T12:00:00Z");
    const novo = () => orcamento({ status: "RASCUNHO", osOrigemId: os.id });
    const o = await novo();
    await prisma.osPendenciaOrcamento.create({ data: { empresaId: "e1", ordemServicoId: os.id, origem: "TECNICO", prazoEm: passado, situacao: "ORCADA", orcamentoId: o.id, resolvidaEm: passado } });
    const pend = async () => { const p = await prisma.osPendenciaOrcamento.findUnique({ where: { ordemServicoId: os.id } }); return [p.situacao, p.orcamentoId, p.prazoEm > new Date()]; };
    const cancela = (id: string) => chamar("orcamentos/[id]", "DELETE", { id }, {});

    // há outro orçamento da mesma OS: a pendência passa para ele
    const outro = await novo();
    expect((await cancela(o.id)).status).toBe(200);
    expect((await pend()).slice(0, 2)).toEqual(["ORCADA", outro.id]);
    // sem nenhum: volta à fila, com prazo novo
    expect((await cancela(outro.id)).status).toBe(200);
    expect(await pend()).toEqual(["ABERTA", null, true]);
    expect((await chamar("orcamentos/[id]", "PATCH", { id: outro.id }, { ativo: true })).status).toBe(200);
    expect((await pend()).slice(0, 2)).toEqual(["ORCADA", outro.id]);
  });

  it("FX-10: material devolvido da OS cancelada volta a ser separado quando ela reabre; o saldo fecha", async () => {
    const p = await prisma.produto.create({ data: { empresaId: "e1", nome: "Capacitor 35 µF", unidade: "un", saldo: 10 } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-M${seq()}`, clienteId: "c1", criadoPorId: "uA", status: "ABERTA", origem: "MANUAL", descricao: "Troca de capacitor" } });
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Troca", quantidade: 1, valorUnitario: 300, valorTotal: 300 } });
    const base = { ordemServicoId: os.id, osItemId: item.id, produtoId: p.id, descricao: "Capacitor 35 µF", unidade: "un", comportamento: "INCLUSO_NO_SERVICO", quantidade: 2, quantidadePadrao: 2, valorVendaUnit: 60 };
    const m = await prisma.osMaterial.create({ data: base });
    const sobra = await prisma.osMaterial.create({ data: base });
    const saldo = async () => Number((await prisma.produto.findUnique({ where: { id: p.id } })).saldo);
    const separar = (id: string) => chamar("ordens/[id]/separacao", "POST", { id: os.id }, { materiais: [{ id, quantidade: 2 }] });
    const devolver = (id: string) => chamar("ordens/[id]/devolucao", "POST", { id: os.id }, { materiais: [id] });

    expect((await separar(m.id)).status).toBe(200);
    expect((await separar(sobra.id)).status).toBe(200);
    expect((await chamar("ordens/[id]/consumo", "POST", { id: os.id }, { materiais: [{ id: sobra.id, quantidade: 1 }] })).status).toBe(200);
    expect((await devolver(sobra.id)).status).toBe(200);
    expect((await chamar("ordens/[id]", "DELETE", { id: os.id }, {})).status).toBe(200);
    expect((await devolver(m.id)).status).toBe(200);
    expect(await saldo()).toBe(9);
    expect((await chamar("ordens/[id]", "PUT", { id: os.id }, { status: "ABERTA" })).status).toBe(200);
    expect(await saldo()).toBe(9);
    expect((await separar(m.id)).status).toBe(200);
    expect(await saldo()).toBe(7);
    // a sobra do que já foi usado não volta à fila
    expect(await prisma.osMaterial.findUnique({ where: { id: sobra.id } })).toMatchObject({ estadoSeparacao: "DEVOLVIDO" });
  });
});
