/**
 * Fluxo e extrato, F3 (docs/fluxo-extrato/proposta.md, Parte 3): transferência entre contas.
 *  - cada transferência não excluída vira dois movimentos na data dela: a saída na origem e a entrada no destino;
 *  - mexe no saldo de cada conta (com as duas contas, se anula) e respeita a data do saldo inicial de cada uma;
 *  - não é receita nem despesa: fica fora do Realizado antigo do fluxo, dos totais e dos cards do extrato;
 *  - no extrato: duas linhas "Transferido", com a etiqueta "Transferência de Saída/Entrada" e a outra conta;
 *  - o formulário e a rota usam o mesmo esquema e as mesmas mensagens; a rota pede Fluxo de caixa e só a empresa.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  ehTransferencia, movimentosRealizados, saldosNoDia, type ContaParaSaldo, type PagamentoCaixa, type RecebimentoCaixa, type TransferenciaCaixa,
} from "@/lib/financeiro/movimentos";
import { montarFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import {
  cardDaLinha, contasEscolhidas, etiquetaDaLinha, linhaPassa, montarExtrato, pessoaDaLinha, tipoDaLinha, CONTA_EM_BRANCO, type ContaDoExtrato,
} from "@/lib/financeiro/extrato";
import {
  errosDasContas, transferenciaDaLinha, transferenciaSchema,
  MSG_CONTA_INATIVA, MSG_CONTA_NAO_ENCONTRADA, MSG_DATA, MSG_DESCRICAO, MSG_MESMA_CONTA, MSG_VALOR,
} from "@/lib/financeiro/transferencias";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const transf = (id: string, de: string, para: string, valor: number, data: string, extra: Partial<TransferenciaCaixa> = {}): TransferenciaCaixa => ({
  id, valor, data: dia(data), descricao: "Reserva do mês", excluidaEm: null, contaOrigemId: de, contaDestinoId: para,
  origemNome: de === "inter" ? "Inter PJ" : "Itaú", destinoNome: para === "inter" ? "Inter PJ" : "Itaú", ...extra,
});
const receb = (id: string, valor: number, data: string, banco: string): RecebimentoCaixa => ({
  id, valor, data: dia(data), estornadoEm: null, contaBancariaId: banco,
  conta: { id, numero: `CR-${id}`, descricao: "Manutenção", valor, status: "RECEBIDO", excluidaEm: null, nome: "Hospital" },
});
const pag = (id: string, valor: number, data: string): PagamentoCaixa => ({
  id, valor, dataPagamento: dia(data), estornadoEm: null,
  conta: { id, numero: `CP-${id}`, descricao: "Gás", valorTotal: valor, status: "PAGO_TOTAL", nome: "Polar" },
});
const contas: ContaDoExtrato[] = [
  { id: "inter", nome: "Inter PJ", ativo: true, saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
  { id: "itau", nome: "Itaú", ativo: true, saldoInicial: 500, saldoInicialEm: dia("2026-12-01") },
];
const saldoDe = (c: ContaParaSaldo[], ms: Parameters<typeof saldosNoDia>[1], d: string) => {
  const s = saldosNoDia(c, ms, d);
  return Object.fromEntries([...s.porConta].concat([["branco", s.emBranco]]));
};

describe("F3: a transferência nos movimentos e no saldo", () => {
  it("vira dois movimentos na data dela: a saída na origem e a entrada no destino, com a outra conta no nome", () => {
    const ms = movimentosRealizados({ recebimentos: [], antigas: [], pagamentos: [], transferencias: [transf("t1", "inter", "itau", 300, "2026-12-05")] });
    expect(ms.map((m) => [m.id, m.origem, m.tipo, m.dia, m.valor, m.contaBancariaId, m.nome, m.href, m.categoriaId])).toEqual([
      ["te-t1", "TRANSFERENCIA", "ENTRADA", "2026-12-05", 300, "itau", "Inter PJ", "", null],
      ["ts-t1", "TRANSFERENCIA", "SAIDA", "2026-12-05", 300, "inter", "Itaú", "", null],
    ]);
    expect(ms.every(ehTransferencia)).toBe(true);
  });

  it("a excluída fica fora; o período vale pela data dela; sem transferências (fontes antigas), nada muda", () => {
    const fontes = {
      recebimentos: [], antigas: [], pagamentos: [],
      transferencias: [transf("t1", "inter", "itau", 300, "2026-12-05", { excluidaEm: dia("2026-12-06") }), transf("t2", "inter", "itau", 50, "2026-11-28")],
    };
    expect(movimentosRealizados(fontes).map((m) => m.id)).toEqual(["te-t2", "ts-t2"]);
    expect(movimentosRealizados(fontes, { de: "2026-12-01", ate: "2026-12-31" })).toEqual([]);
    expect(movimentosRealizados({ recebimentos: [], antigas: [], pagamentos: [] })).toEqual([]);
  });

  it("o saldo: sai da origem e entra no destino; o total das contas não muda", () => {
    const ms = movimentosRealizados({ recebimentos: [receb("1", 200, "2026-12-02", "inter")], antigas: [], pagamentos: [], transferencias: [transf("t1", "inter", "itau", 300, "2026-12-05")] });
    expect(saldoDe(contas, ms, "2026-12-04")).toEqual({ inter: 1200, itau: 500, branco: 0 });
    expect(saldoDe(contas, ms, "2026-12-05")).toEqual({ inter: 900, itau: 800, branco: 0 });
  });

  it("respeita a data do saldo inicial de cada conta: antes dela, a transferência já está no saldo inicial daquela conta", () => {
    // Em 30/11 o Itaú ainda não tinha começado (saldo inicial em 01/12): só o Inter perde
    const ms = movimentosRealizados({ recebimentos: [], antigas: [], pagamentos: [], transferencias: [transf("t1", "inter", "itau", 100, "2026-11-30")] });
    expect(saldoDe(contas, ms, "2026-12-01")).toEqual({ inter: 900, itau: 500, branco: 0 });
  });

  it("no fluxo diário (F4), a transferência tem coluna própria, fora de recebimentos e pagamentos; com as duas contas, se anula", () => {
    const realizados = movimentosRealizados({ recebimentos: [receb("1", 200, "2026-12-02", "inter")], antigas: [], pagamentos: [pag("2", 80, "2026-12-03")], transferencias: [transf("t1", "inter", "itau", 300, "2026-12-05")] });
    const dias = { de: "2026-12-01", ate: "2026-12-31" };
    const todas = montarFluxoDiario(montarExtrato({ contas, realizados, abertos: [], dias, escolhidas: new Set(["inter", "itau", "branco"]) }), dias, "2026-12-10");
    expect(todas.totais).toEqual({ recebimentos: 200, pagamentos: 80, transferenciasEntrada: 300, transferenciasSaida: 300 });
    const dia5 = todas.dias.find((d) => d.dia === "2026-12-05")!;
    expect(dia5.saldoFinal).toBe(todas.dias.find((d) => d.dia === "2026-12-04")!.saldoFinal);
    const itau = montarFluxoDiario(montarExtrato({ contas, realizados, abertos: [], dias, escolhidas: new Set(["itau"]) }), dias, "2026-12-10");
    expect(itau.totais).toEqual({ recebimentos: 0, pagamentos: 0, transferenciasEntrada: 300, transferenciasSaida: 0 });
  });
});

describe("F3: a transferência no extrato", () => {
  const realizados = movimentosRealizados({
    recebimentos: [receb("1", 200, "2026-12-02", "inter")], antigas: [], pagamentos: [],
    transferencias: [transf("t1", "inter", "itau", 300, "2026-12-05")],
  });
  const extrato = (escolhidas: Set<string>) =>
    montarExtrato({ contas, realizados, abertos: [], dias: { de: "2026-12-01", ate: "2026-12-31" }, escolhidas });

  it("com todas as contas: as duas linhas Transferido, o saldo não muda, e os totais não contam", () => {
    const e = extrato(contasEscolhidas(undefined, contas));
    const t = e.linhas.filter((l) => l.origem === "TRANSFERENCIA");
    expect(t.map((l) => [l.id, l.situacao, l.tipo, l.valor])).toEqual([["te-t1", "TRANSFERIDO", "ENTRADA", 300], ["ts-t1", "TRANSFERIDO", "SAIDA", 300]]);
    // Saldo anterior 1000 (Inter); Itaú começa em 01/12 (saldo inicial na lista); +200; +300 e -300
    expect(e.linhas.map((l) => [l.id, l.saldo])).toEqual([["si-itau", 1500], ["r-1", 1700], ["te-t1", 2000], ["ts-t1", 1700]]);
    expect(e.saldoFinal).toBe(1700);
    expect(e.totais.receitasRealizadas).toEqual({ v: 200, q: 1 });
    expect(e.totais.despesasRealizadas).toEqual({ v: 0, q: 0 });
    expect(e.totais.total).toEqual({ v: 200, q: 1 });
  });

  it("com uma conta: só o lado dela, e o saldo dela muda", () => {
    const itau = extrato(new Set(["itau"]));
    expect(itau.linhas.map((l) => [l.id, l.saldo])).toEqual([["si-itau", 500], ["te-t1", 800]]);
    const inter = extrato(new Set(["inter"]));
    expect(inter.linhas.map((l) => [l.id, l.saldo])).toEqual([["r-1", 1200], ["ts-t1", 900]]);
    expect(extrato(new Set([CONTA_EM_BRANCO])).linhas).toEqual([]);
  });

  it("filtros: nenhum card mostra a transferência; o tipo Transferência só mostra ela; Cliente/Fornecedor a esconde", () => {
    const e = extrato(contasEscolhidas(undefined, contas));
    const ids = (f: Parameters<typeof linhaPassa>[1]) => e.linhas.filter((l) => linhaPassa(l, f)).map((l) => l.id);
    expect(ids({ card: "RECEITAS_REALIZADAS" })).toEqual(["r-1"]);
    expect(ids({ card: "DESPESAS_REALIZADAS" })).toEqual([]);
    expect(ids({ tipo: "TRANSFERENCIA" })).toEqual(["te-t1", "ts-t1"]);
    expect(ids({ tipo: "RECEITA" })).toEqual(["r-1"]);
    expect(ids({ tipo: "DESPESA" })).toEqual([]);
    expect(ids({ situacao: "TRANSFERIDO" })).toEqual(["te-t1", "ts-t1"]);
    expect(ids({ pessoa: "Itaú" })).toEqual([]);
    expect(ids({ busca: "reserva" })).toEqual(["te-t1", "ts-t1"]);
  });

  it("o resumo: a etiqueta do Conta Azul no lugar da categoria; a outra conta não é cliente nem fornecedor", () => {
    const e = extrato(contasEscolhidas(undefined, contas));
    const [ent, sai] = e.linhas.filter((l) => l.origem === "TRANSFERENCIA");
    expect([etiquetaDaLinha(sai), etiquetaDaLinha(ent)]).toEqual(["Transferência de Saída", "Transferência de Entrada"]);
    expect([pessoaDaLinha(sai), sai.nome]).toEqual(["", "Itaú"]);
    expect([tipoDaLinha(sai), cardDaLinha(sai)]).toEqual(["TRANSFERENCIA", null]);
    const r = e.linhas.find((l) => l.id === "r-1")!;
    expect([etiquetaDaLinha(r), pessoaDaLinha(r), tipoDaLinha(r), cardDaLinha(r)]).toEqual([null, "Hospital", "RECEITA", "RECEITAS_REALIZADAS"]);
    expect(transferenciaDaLinha("ts-t1")).toBe("t1");
    expect(transferenciaDaLinha("te-t1")).toBe("t1");
    expect(transferenciaDaLinha("r-1")).toBeNull();
  });
});

describe("F3: as regras do formulário e da rota", () => {
  const ok = { contaOrigemId: "inter", contaDestinoId: "itau", descricao: " Reserva ", data: "2026-12-05", valor: "1234.567" };
  const erro = (corpo: object) => {
    const r = transferenciaSchema.safeParse(corpo);
    return r.success ? null : Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
  };

  it("aceita e arruma: descrição aparada, valor em centavos", () => {
    const r = transferenciaSchema.parse(ok);
    expect([r.descricao, r.valor]).toEqual(["Reserva", 1234.57]);
  });

  it("cada campo com a mensagem dele", () => {
    expect(erro({ ...ok, contaDestinoId: "inter" })).toEqual({ contaDestinoId: MSG_MESMA_CONTA });
    expect(erro({ ...ok, descricao: "  " })).toEqual({ descricao: MSG_DESCRICAO });
    expect(erro({ ...ok, data: "05/12/2026" })).toEqual({ data: MSG_DATA });
    expect(erro({ ...ok, valor: 0 })).toEqual({ valor: MSG_VALOR });
    expect(erro({ ...ok, valor: -5 })).toEqual({ valor: MSG_VALOR });
    expect(erro({ ...ok, valor: 0.004 })).toEqual({ valor: MSG_VALOR });
    expect(erro({ ...ok, valor: "abc" })).toEqual({ valor: MSG_VALOR });
  });

  it("as contas: da empresa; a nova, ativa; ao editar, a que já estava pode continuar inativa", () => {
    const daEmpresa = [{ id: "inter", ativo: true }, { id: "velha", ativo: false }];
    expect(errosDasContas({ contaOrigemId: "inter", contaDestinoId: "de-outra" }, daEmpresa)).toEqual({ contaDestinoId: MSG_CONTA_NAO_ENCONTRADA });
    expect(errosDasContas({ contaOrigemId: "velha", contaDestinoId: "inter" }, daEmpresa)).toEqual({ contaOrigemId: MSG_CONTA_INATIVA });
    expect(errosDasContas({ contaOrigemId: "velha", contaDestinoId: "inter" }, daEmpresa, { contaOrigemId: "velha", contaDestinoId: "x" })).toEqual({});
    expect(errosDasContas({ contaOrigemId: "inter", contaDestinoId: "velha" }, daEmpresa, { contaOrigemId: "velha", contaDestinoId: "x" })).toEqual({ contaDestinoId: MSG_CONTA_INATIVA });
  });
});

describe("F3: a tela, a rota e o SQL", () => {
  const tela = ler("components/financeiro/extrato-view.tsx");
  const gaveta = ler("components/financeiro/transferencia-gaveta.tsx");
  const servidor = ler("lib/financeiro/transferencias-server.ts");

  it("Nova ▾ com Transferência (Alt+T), que abre a gaveta; a linha da transferência abre a mesma gaveta para editar", () => {
    // O Nova ▾ é o comum do extrato e do fluxo (F4)
    const nova = ler("components/financeiro/menu-novo-lancamento.tsx");
    expect(nova).toContain('id="nova-transferencia"');
    expect(nova).toContain("Alt+T");
    expect(nova).toContain('if (k === "t") { e.preventDefault(); onTransferencia(); }');
    expect(tela).toContain('const novaTransferencia = useCallback(() => setTransferencia("nova"), []);');
    expect(tela).toContain("<TransferenciaGaveta");
    expect(tela).toContain('id="editar-transferencia"');
    expect(tela).toContain('id="excluir-transferencia"');
    // Os campos do Conta Azul, na ordem dele
    const rotulos = [...gaveta.matchAll(/<FormField label="([^"]+)"/g)].map((m) => m[1]);
    expect(rotulos).toEqual(["Conta de origem", "Conta de destino", "Descrição", "Data da transferência", "Valor (R$)", "Anexo"]);
  });

  it("as rotas pedem Fluxo de caixa; o servidor só mexe na transferência e nas contas da empresa", () => {
    for (const f of ["app/api/financeiro/transferencias/route.ts", "app/api/financeiro/transferencias/[id]/route.ts"]) {
      const r = ler(f);
      expect(r.match(/exigirPermissao\("financeiro", "fluxoCaixa"\)/g)?.length).toBe(f.includes("[id]") ? 3 : 2); // D-15: o GET das contas com saldo
      expect(r).toContain("transferenciaSchema.safeParse");
    }
    expect(servidor).toContain("db.contaBancaria.findMany({\n    where: { empresaId, id: { in: [d.contaOrigemId, d.contaDestinoId] } }");
    expect(servidor).toContain("where: { id, empresaId, excluidaEm: null }");
    expect(servidor).toContain("updateMany({ where: { id, empresaId, excluidaEm: null }, data: { excluidaEm: agora, excluidaPorId: usuarioId } })");
    expect(ler("lib/financeiro/movimentos-server.ts")).toContain("where: { empresaId, excluidaEm: null, ...naFaixa(\"data\") }");
  });

  it("o SQL é só aditivo, idempotente e numa transação; o rascunho da fase 1 saiu de docs", () => {
    const fonte = ler("prisma/sql/2027-05-17_transferencias_contas.sql").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["transferencias_contas"]);
    expect(fonte.match(/CREATE INDEX IF NOT EXISTS/g)?.length).toBe(3);
    expect(fonte.match(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint/g)?.length).toBe(7);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|INSERT|ALTER COLUMN|ADD COLUMN)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
    expect(existsSync(path.resolve(__dirname, "../..", "docs/fluxo-extrato/sql/F3-transferencias.sql"))).toBe(false);
  });
});
