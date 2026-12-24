/**
 * Contas a receber, PR 9 — Importar ▾ › Por planilha manualmente, com as rotas reais e o Prisma real num PostgreSQL
 * real (schema descartável via `prisma db push`):
 *  - a prévia não grava nada; a confirmação cria pelo MESMO caminho da Nova receita (número CR- da mesma sequência,
 *    evento "Criada", categoria, conta padrão, competência = vencimento quando vazia) e registra o lote;
 *  - a 2ª rodada da mesma planilha não duplica (erro na prévia e na gravação); duas rodadas AO MESMO TEMPO também não;
 *  - cliente, categoria, centro e conta de OUTRA empresa = erro na linha;
 *  - a linha com data do recebimento entra recebida como o "Informar recebimento" da linha (sem e-mail ao cliente);
 *  - desfazer o lote exclui (lógico) a receita sem movimento, estornando o recebimento da própria importação; a que
 *    teve movimento fica com o motivo; desfeita, dá para importar de novo;
 *  - sem Financeiro › Contas a receber › Criar = 403.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/importar-receitas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { corrigindoErros } from "../util/importacao-corrigida";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_importar_receitas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const email = vi.hoisted(() => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));
vi.mock("@/lib/email", () => email);
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Zé", email: "ze@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const fmt = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const CNPJ_A = "11222333000181", CNPJ_B = "11444777000161", CNPJ_X = "45723174000110";

type Planilha = (string | number | null)[][];
const csv = (linhas: Planilha, nome = "receitas.csv") => new File([gerarCsv(linhas.map((l) => l.map((c) => (c == null ? "" : String(c)))))], nome, { type: "text/csv" });
const CAB = ["cnpj_cpf", "descricao", "valor", "vencimento", "data_de_competencia", "categoria", "centro_de_custo", "conta_de_recebimento", "forma_de_pagamento", "codigo_de_referencia", "observacao", "data_do_recebimento"];
/** Uma linha da planilha: o mínimo + o que mudar */
const L = (o: Partial<Record<(typeof CAB)[number], string>> = {}) => {
  const b: Record<string, string> = { cnpj_cpf: fmt(CNPJ_A), descricao: "Manutenção preventiva de janeiro", valor: "1.250,00", vencimento: "10/01/2027", categoria: "Receitas de Serviços", ...o };
  return CAB.map((k) => b[k] ?? "");
};

async function enviarPlanilha(arquivo: File, etapa: "previa" | "confirmar" = "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/importacao/receitas", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "receitas" }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const importar = corrigindoErros(enviarPlanilha);
async function previaDesfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/route");
  const res: Response = await mod.GET(new Request(`http://localhost/api/importacao/lotes/${id}`), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function desfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  const res: Response = await mod.POST(new Request(`http://localhost/api/importacao/lotes/${id}/desfazer`, { method: "POST" }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
/** A Nova receita (o formulário) e o "Informar recebimento" da linha, pelas rotas reais */
async function novaReceita(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/contas-receber/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/contas-receber", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function informarRecebimento(id: string, corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/contas-receber/[id]/recebimentos/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/contas-receber/${id}/recebimentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const motivosDe = (p: any, rotulo: RegExp) => p.ficam.find((f: any) => rotulo.test(f.rotulo))?.motivos.join(" | ");
/** Erros por linha: da prévia (analise.linhas) ou do resultado da gravação (erros) */
const errosDe = (r: any) => Object.fromEntries((r.json.analise ? r.json.analise.linhas.filter((l: any) => l.status === "erro") : r.json.erros ?? []).map((e: any) => [e.linha, e.erros.join(" | ")]));
const foraDe = (r: any) => Object.fromEntries((r.json.analise ? r.json.analise.linhas.filter((l: any) => l.status === "fora") : r.json.fora ?? []).map((e: any) => [e.linha, e.erros.join(" | ")]));
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe.skipIf(!URL_PG)("Contas a receber, PR 9 — importar receitas por planilha (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  const contas = () => prisma.contaReceber.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all([
      import("@/app/api/importacao/[entidade]/route"), import("@/app/api/importacao/lotes/[id]/route"), import("@/app/api/importacao/lotes/[id]/desfazer/route"),
      import("@/app/api/contas-receber/route"), import("@/app/api/contas-receber/[id]/recebimentos/route"),
    ]);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "contaReceberRecebimento", "contaReceberEvento", "contaReceber", "numeracao", "contaBancaria", "centroCusto", "categoriaFinanceira", "cliente", "empresaModulo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    esquecerModulos();
    email.enviarConfirmacaoPagamento.mockClear();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Ana", email: "ana@x.com", senha: "x" }] });
    // Dados fictícios: dois clientes da empresa e um da OUTRA empresa (o CNPJ_X só existe lá)
    await prisma.cliente.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Clínica Alfa (fictícia)", cpfCnpj: fmt(CNPJ_A), tipoPessoa: "JURIDICA" },
      { id: "cB", empresaId: "e1", nome: "Mercado Beta (fictício)", cpfCnpj: fmt(CNPJ_B), tipoPessoa: "JURIDICA" },
      { id: "cX", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: fmt(CNPJ_X), tipoPessoa: "JURIDICA" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catS", empresaId: "e1", nome: "Receitas de Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
      { id: "catX", empresaId: "e2", nome: "Receita da outra", tipo: "RECEITA" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "cc1", empresaId: "e1", nome: "Obras" }, { id: "ccX", empresaId: "e2", nome: "Centro da outra" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbP", empresaId: "e1", nome: "Banco Fictício", padrao: true },
      { id: "cbC", empresaId: "e1", nome: "Caixa" },
      { id: "cbX", empresaId: "e2", nome: "Conta da outra" },
    ] });
    logar();
  });

  it("prévia não grava; a confirmação cria como a Nova receita (número da mesma sequência, evento, categoria, conta padrão) e registra o lote", async () => {
    // Uma Nova receita pelo formulário, para comparar
    const nova = await novaReceita({ clienteId: "cA", descricao: "Visita avulsa", valor: 300, dataVencimento: "2027-01-05", dataCompetencia: "2027-01-05", categoriaId: "catS", contaBancariaId: "cbP" });
    expect(nova.status).toBe(201);

    const planilha = csv([CAB, L({ forma_de_pagamento: "pix", codigo_de_referencia: "PED-4521", observacao: "Contrato antigo" }), L({ cnpj_cpf: CNPJ_B, descricao: "Instalação", valor: "800", vencimento: "2027-02-15", data_de_competencia: "01/01/2027", centro_de_custo: "obras", conta_de_recebimento: "Caixa" })]);
    const pv = await importar(planilha, "previa");
    expect(pv.status).toBe(200);
    expect(pv.json.analise.resumo).toMatchObject({ total: 2, criar: 2, atualizar: 0, erros: 0 });
    expect(await prisma.contaReceber.count()).toBe(1);
    expect(await prisma.importacaoLote.count()).toBe(0);

    const r = await importar(planilha);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ criados: 2, atualizados: 0, comErro: 0 });
    const [n, a, b] = await contas();
    const seq = (x: any) => Number(x.numero.replace(/\D/g, "").slice(-4));
    expect(n.numero.replace(/\d+$/, "")).toBe(a.numero.replace(/\d+$/, "")); // o mesmo formato CR-…
    expect([seq(a), seq(b)]).toEqual([seq(n) + 1, seq(n) + 2]); // a mesma sequência da Nova receita
    expect(a).toMatchObject({
      clienteId: "cA", clienteCnpj: fmt(CNPJ_A), descricao: "Manutenção preventiva de janeiro", status: "A_RECEBER", categoriaId: "catS", categoria: "Receitas de Serviços",
      contaBancariaId: "cbP", banco: "Banco Fictício", formaPagamento: "PIX", codigoReferencia: "PED-4521", observacao: "Contrato antigo", centroCustoId: null, excluidaEm: null,
    });
    expect(Number(a.valor)).toBe(1250);
    expect([dia(a.dataVencimento), dia(a.dataCompetencia)]).toEqual(["2027-01-10", "2027-01-10"]); // competência vazia = vencimento
    expect(b).toMatchObject({ clienteId: "cB", centroCustoId: "cc1", contaBancariaId: "cbC", banco: "Caixa" });
    expect([dia(b.dataVencimento), dia(b.dataCompetencia)]).toEqual(["2027-02-15", "2027-01-01"]);
    // Os mesmos campos que a Nova receita grava (nada a mais, nada a menos)
    const campos = (x: any) => Object.keys(x).filter((k) => x[k] !== null).sort();
    expect(campos(a).filter((k) => !["formaPagamento", "codigoReferencia", "observacao"].includes(k))).toEqual(campos(n));

    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: a.id } });
    expect(ev).toMatchObject([{ tipo: "CRIADA", detalhe: "Importada por planilha (receitas.csv, linha 2)", usuarioId: "u1" }]);
    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "receitas" }, include: { itens: true } });
    expect(lote).toMatchObject({ arquivo: "receitas.csv", criados: 2 });
    expect(lote.itens.map((i: any) => `${i.entidade}:${i.acao}`)).toEqual(["receitas:CRIADO", "receitas:CRIADO"]);
  });

  it("a 2ª rodada da mesma planilha não duplica; a receita que já existia (Nova receita) também barra", async () => {
    await novaReceita({ clienteId: "cB", descricao: "Visita técnica", valor: 300, dataVencimento: "2027-03-05", categoriaId: "catS" });
    const planilha = csv([CAB, L({ codigo_de_referencia: "PED-1" }), L({ descricao: "Outra receita", valor: "99,90" }), L({ cnpj_cpf: CNPJ_B, descricao: "VISITA TÉCNICA", valor: "300", vencimento: "05/03/2027" })]);
    const r1 = await importar(planilha);
    // A que já existia fica de fora (não é erro, nem vai para a planilha de erros)
    expect(r1.json).toMatchObject({ criados: 2, comErro: 0 });
    expect(foraDe(r1)[4]).toMatch(/^Já lançada: CR-.* \(mesmo cliente, descrição, vencimento e valor\)/);

    const pv = await importar(planilha, "previa");
    expect(pv.json.analise.resumo).toMatchObject({ criar: 0, atualizar: 0, erros: 0, fora: 3 });
    expect(foraDe(pv)[2]).toMatch(/^Já lançada: CR-.* \(mesmo cliente, código de referência e vencimento\)/);
    const r2 = await importar(planilha);
    expect(r2.status).toBeGreaterThanOrEqual(400);
    expect(r2.json.erro).toBe("Nada para importar: tudo já está no Frivo."); // tudo já lançado: não é "corrija a planilha"
    expect(await prisma.contaReceber.count()).toBe(3);
    // O mesmo código com outro vencimento (outra parcela do pedido) entra
    expect((await importar(csv([CAB, L({ codigo_de_referencia: "ped-1", vencimento: "10/02/2027" })]))).json.criados).toBe(1);
  });

  it("duas rodadas AO MESMO TEMPO da mesma planilha não duplicam (e os números não se repetem)", async () => {
    const linhas = [CAB, ...Array.from({ length: 6 }, (_, i) => L({ descricao: `Parcela ${i + 1}`, cnpj_cpf: i % 2 ? CNPJ_B : CNPJ_A }))];
    const [r1, r2] = await Promise.all([importar(csv(linhas)), importar(csv(linhas))]);
    // Uma grava tudo; a outra é recusada inteira (não entra pela metade)
    const [ok, nao] = r1.status === 200 ? [r1, r2] : [r2, r1];
    expect(ok.json.criados).toBe(6);
    expect(nao.status).toBeGreaterThanOrEqual(400);
    expect(nao.json.erro).toMatch(/Já lançada: CR-.* Nada foi gravado\.$|Nenhuma linha para gravar/);
    const cs = await contas();
    expect(cs.length).toBe(6);
    expect(new Set(cs.map((c: any) => c.numero)).size).toBe(6);
    expect(new Set(cs.map((c: any) => `${c.clienteId}|${c.descricao}`)).size).toBe(6);
  });

  it("cliente, categoria, centro e conta de OUTRA empresa = erro na linha (nada é gravado dela)", async () => {
    const r = await importar(csv([
      CAB,
      L({ cnpj_cpf: CNPJ_X }),
      L({ categoria: "Receita da outra" }),
      L({ centro_de_custo: "Centro da outra" }),
      L({ conta_de_recebimento: "Conta da outra" }),
      L({ categoria: "Aluguel" }),
      L({ descricao: "Esta entra" }),
    ]));
    expect(r.json).toMatchObject({ criados: 1, comErro: 5 });
    const e = errosDe(r);
    expect(e[2]).toBe("cnpj_cpf: nenhum cliente com o CNPJ 45.723.174/0001-10 nesta empresa. Cadastre o cliente antes.");
    expect(e[3]).toMatch(/^categoria “Receita da outra” não existe/);
    expect(e[4]).toMatch(/^centro_de_custo “Centro da outra” não existe/);
    expect(e[5]).toMatch(/^conta_de_recebimento “Conta da outra” não existe/);
    expect(e[6]).toBe("categoria: “Aluguel” é uma categoria de despesa.");
    expect((await contas()).map((c: any) => c.descricao)).toEqual(["Esta entra"]);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e2" } })).toBe(0);

    // A outra empresa importa a sua com os seus cadastros (e não vê os da e1)
    logar(permissoesTotais(), "e2", "u2");
    const r2 = await importar(csv([CAB, L({ cnpj_cpf: CNPJ_X, categoria: "Receita da outra", conta_de_recebimento: "Conta da outra" }), L()]));
    expect(r2.json).toMatchObject({ criados: 1, comErro: 1 });
    expect(errosDe(r2)[3]).toMatch(/^cnpj_cpf: nenhum cliente com o CNPJ 11\.222\.333\/0001-81 nesta empresa/);
  });

  it("recebida pela planilha = o mesmo que o 'Informar recebimento' da linha (sem e-mail ao cliente)", async () => {
    // A linha: Nova receita + Informar recebimento (total), pelas rotas reais
    const nova = await novaReceita({ clienteId: "cB", descricao: "Comparação", valor: 1250, dataVencimento: "2027-01-10", categoriaId: "catS", contaBancariaId: "cbP" });
    expect((await informarRecebimento(nova.json.id, { data: "2026-12-05", formaPagamento: "PIX" })).status).toBe(201);
    email.enviarConfirmacaoPagamento.mockClear();

    const r = await importar(csv([CAB, L({ data_do_recebimento: "05/12/2026", forma_de_pagamento: "PIX" })]));
    expect(r.json).toMatchObject({ criados: 1, comErro: 0 });
    expect(r.json.observacoes.join(" ")).toMatch(/1 receita.* entr.* recebida/);
    const linha = await prisma.contaReceber.findUnique({ where: { id: nova.json.id }, include: { recebimentos: true } });
    const imp = await prisma.contaReceber.findFirst({ where: { clienteId: "cA" }, include: { recebimentos: true } });
    const resumo = (c: any) => ({
      status: c.status, valorRecebido: Number(c.valorRecebido), dataRecebimento: dia(c.dataRecebimento), contaBancariaId: c.contaBancariaId, formaPagamento: c.formaPagamento,
      recebimentos: c.recebimentos.map((x: any) => ({ valor: Number(x.valor), data: dia(x.data), origem: x.origem, contaBancariaId: x.contaBancariaId, formaPagamento: x.formaPagamento, usuarioId: x.usuarioId })),
    });
    expect(resumo(imp)).toEqual(resumo(linha));
    expect(resumo(imp)).toMatchObject({ status: "RECEBIDO", valorRecebido: 1250, dataRecebimento: "2026-12-05", contaBancariaId: "cbP" });
    expect(imp.recebimentos[0].observacao).toBe("Recebimento importado por planilha");
    expect(email.enviarConfirmacaoPagamento).not.toHaveBeenCalled();

    // Sem conta padrão e sem a coluna: erro na linha (a recebida precisa da conta)
    await prisma.contaBancaria.updateMany({ where: { id: "cbP" }, data: { padrao: false } });
    const r2 = await importar(csv([CAB, L({ descricao: "Sem conta", data_do_recebimento: "05/12/2026" })]), "previa");
    expect(errosDe(r2)[2]).toMatch(/^conta_de_recebimento: a receita já recebida precisa da conta/);
  });

  it("desfazer: exclui (lógico) a sem movimento, estornando o recebimento da importação; a com movimento fica com o motivo", async () => {
    const r = await importar(csv([
      CAB,
      L({ descricao: "Parada" }),
      L({ descricao: "Recebida na planilha", data_do_recebimento: "05/12/2026" }),
      L({ descricao: "Recebida depois", cnpj_cpf: CNPJ_B }),
      L({ descricao: "Com boleto", cnpj_cpf: CNPJ_B }),
    ]));
    expect(r.json.criados).toBe(4);
    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "receitas" } });
    const por = async (d: string) => prisma.contaReceber.findFirst({ where: { descricao: d }, include: { recebimentos: true } });
    // Movimento depois da importação: um recebimento pela linha; um boleto emitido
    expect((await informarRecebimento((await por("Recebida depois")).id, { data: "2026-12-15", valor: 100 })).status).toBe(201);
    await prisma.contaReceber.updateMany({ where: { descricao: "Com boleto" }, data: { boletoStatus: "EMITIDO", boletoId: "bol-ficticio" } });

    const p = (await previaDesfazer(lote.id)).json;
    expect(p.apagar.map((x: any) => x.rotulo).sort()).toEqual([
      expect.stringMatching(/^CR-.* — Parada — Clínica Alfa \(fictícia\)$/), expect.stringMatching(/^CR-.* — Recebida na planilha — Clínica Alfa \(fictícia\)$/),
    ].sort());
    expect(motivosDe(p, /Recebida depois/)).toMatch(/recebimentos depois da importação: 1/);
    expect(motivosDe(p, /Com boleto/)).toMatch(/boleto emitido/);
    expect(p.nota).toMatch(/Conta lançada não se apaga/);

    expect((await desfazer(lote.id)).json).toMatchObject({ apagados: 2 });
    // Conta lançada não se apaga: as duas continuam no banco, excluídas, com o histórico
    const parada = await por("Parada");
    expect(parada).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Excluída" });
    expect(parada.excluidaEm).not.toBeNull();
    const recebida = await por("Recebida na planilha");
    expect(recebida.excluidaEm).not.toBeNull();
    expect(recebida.recebimentos).toMatchObject([{ motivoEstorno: "Importação desfeita (Implantação › Importações)" }]);
    expect(recebida.recebimentos[0].estornadoEm).not.toBeNull();
    const tipos = (await prisma.contaReceberEvento.findMany({ where: { contaReceberId: recebida.id }, orderBy: { criadoEm: "asc" } })).map((e: any) => e.tipo);
    expect(tipos[0]).toBe("CRIADA");
    expect(tipos.at(-1)).toBe("EXCLUIDA");
    // As com movimento ficaram como estavam
    expect((await por("Recebida depois")).excluidaEm).toBeNull();
    expect((await por("Com boleto")).excluidaEm).toBeNull();
    expect(await prisma.contaReceber.count()).toBe(4);

    // Desfeita, a mesma receita pode ser importada de novo
    const pv = await importar(csv([CAB, L({ descricao: "Parada" })]), "previa");
    expect(pv.json.analise.resumo).toMatchObject({ criar: 1, erros: 0 });
  });

  it("a receita importada em atraso, que só foi marcada como vencida, continua podendo ser desfeita; a editada na tela fica", async () => {
    const r = await importar(csv([CAB, L({ descricao: "Vencida", vencimento: "10/11/2026" }), L({ descricao: "Cobrada", vencimento: "10/11/2026" }), L({ descricao: "Editada", vencimento: "10/11/2026" })]));
    expect(r.json.criados).toBe(3);
    // A importação foi ontem: o que a tela gravar agora é depois dela
    await prisma.$executeRaw`UPDATE contas_receber SET atualizado_em = atualizado_em - interval '1 day', criado_em = criado_em - interval '1 day'`;
    await prisma.$executeRaw`UPDATE conta_receber_eventos SET criado_em = criado_em - interval '1 day'`;
    await prisma.$executeRaw`UPDATE importacao_lotes SET criado_em = criado_em - interval '1 day'`;
    // Abrir Contas a receber (ou o Painel) marca as vencidas
    const { marcarContasReceberVencidas } = await import("@/lib/financeiro-server");
    expect((await marcarContasReceberVencidas("e1")).count).toBe(3);
    const por = (d: string) => prisma.contaReceber.findFirst({ where: { descricao: d } });
    await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: (await por("Cobrada")).id, tipo: "COBRANCA_ENVIADA" } });
    await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: (await por("Editada")).id, tipo: "EDITADA", detalhe: "Descrição: Vencida → Editada", usuarioId: "u1" } });

    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "receitas" } });
    const p = (await previaDesfazer(lote.id)).json;
    expect(p.apagar).toHaveLength(2);
    expect(p.ficam.map((f: any) => f.rotulo)).toEqual([expect.stringMatching(/Editada/)]);
    expect(motivosDe(p, /Editada/)).toMatch(/alterado depois desta importação/);
    expect((await desfazer(lote.id)).json).toMatchObject({ apagados: 2 });
    expect((await por("Vencida")).excluidaEm).not.toBeNull();
    expect((await por("Editada")).excluidaEm).toBeNull();
  });

  it("permissão: sem Financeiro › Contas a receber = 403 (prévia e confirmação); módulo Financeiro desligado não importa", async () => {
    logar(montarPermissoes({ financeiro: ["visualizar"], clientes: ["criar", "editar"] }));
    const planilha = csv([CAB, L()]);
    expect((await importar(planilha, "previa")).status).toBe(403);
    expect((await importar(planilha)).status).toBe(403);
    expect(await prisma.contaReceber.count()).toBe(0);

    logar();
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "financeiro", ativo: false } });
    esquecerModulos();
    expect((await importar(planilha)).status).toBe(403);
    expect(await prisma.contaReceber.count()).toBe(0);
  });
});
