/**
 * A17 (segunda rodada, item 1): MATERIAIS NO ESCRITÓRIO, as regras puras.
 *  - material do serviço Por OS / Por equipamento (prévia, previsto da OS, cadastro);
 *  - "Materiais ao concluir" do tipo de OS: um campo só (o do app, lib/tecnico/materiais-concluir);
 *  - destaques da fila "Conferir materiais" (sem material, fora do previsto, estoque negativo; tolerância da empresa);
 *  - "Produto usado" da higienização pelos materiais com registro (o padrão da Impressão da OS vira plano B);
 *  - saldo do veículo (base da contagem + carregados − usados);
 *  - a lista pronta do app ao concluir ignora as linhas Por OS.
 */
import { describe, expect, it } from "vitest";
import {
  ROTULO_POR, desvioPct, destaquesDaOs, porDaLinha, previaMaterial, previstoDaOs,
  toleranciaValida, TOLERANCIA_PADRAO_PCT, type RegraPrevista,
} from "@/lib/materiais/regras";
import { higienizacaoDoRelatorio, produtoUsadoDosMateriais } from "@/lib/relatorio-os/modelos";
import { saldoDoVeiculoPuro } from "@/lib/estoque/veiculo";
import { sugestaoDeMaterial } from "@/lib/tecnico/material-padrao";
import { CADASTROS } from "@/lib/cadastros/registro";

const regra = (o: Partial<RegraPrevista>): RegraPrevista => ({ produtoId: "p", nome: "Produto", unidade: "un", por: "EQUIPAMENTO", quantidade: 1, capacidadeMin: null, capacidadeMax: null, ...o });

describe("Por OS / Por equipamento", () => {
  it("vazio ou desconhecido = por equipamento (as linhas de antes)", () => {
    expect(porDaLinha(null)).toBe("EQUIPAMENTO");
    expect(porDaLinha("xyz")).toBe("EQUIPAMENTO");
    expect(porDaLinha("OS")).toBe("OS");
    expect(ROTULO_POR).toEqual({ EQUIPAMENTO: "Por equipamento", OS: "Por OS" });
  });

  it("prévia: 10 equipamentos com a capacidade do exemplo (dentro da faixa); por OS, a quantidade fixa", () => {
    expect(previaMaterial({ por: "EQUIPAMENTO", quantidade: 0.5, unidade: "L", capacidadeMin: 18000, capacidadeMax: 30000 })).toBe("Para 10 equipamentos de 30.000 BTU/h: 5 L");
    expect(previaMaterial({ por: "EQUIPAMENTO", quantidade: 0.25, unidade: "kg", capacidadeMin: 9000, capacidadeMax: null })).toBe("Para 10 equipamentos de 9.000 BTU/h: 2,5 kg");
    expect(previaMaterial({ por: "EQUIPAMENTO", quantidade: 1, unidade: "", capacidadeMin: null, capacidadeMax: null })).toBe("Para 10 equipamentos: 10 un");
    expect(previaMaterial({ por: "OS", quantidade: 2, unidade: "un", capacidadeMin: null, capacidadeMax: null })).toBe("Por OS: 2 un, com qualquer número de equipamentos");
    expect(previaMaterial({ por: "OS", quantidade: 0, unidade: "un", capacidadeMin: null, capacidadeMax: null })).toBeNull();
    expect(previaMaterial({ por: "EQUIPAMENTO", quantidade: Number.NaN, unidade: "un", capacidadeMin: null, capacidadeMax: null })).toBeNull();
  });

  it("previsto da OS: por OS entra uma vez; por equipamento, cada um que cabe na faixa; somado por produto", () => {
    const regras = [
      regra({ produtoId: "pBac", nome: "Bactericida", unidade: "L", quantidade: 0.5 }),
      regra({ produtoId: "pGas", nome: "Gás", unidade: "kg", quantidade: 0.5, capacidadeMin: 9000, capacidadeMax: 12000 }),
      regra({ produtoId: "pGas", nome: "Gás", unidade: "kg", quantidade: 1, capacidadeMin: 18000, capacidadeMax: 30000 }),
      regra({ produtoId: "pFita", nome: "Fita", por: "OS", quantidade: 2 }),
      regra({ produtoId: "pZero", nome: "Zero", quantidade: 0 }),
    ];
    expect(previstoDaOs(regras, [9000, 24000, null])).toEqual([
      { produtoId: "pBac", nome: "Bactericida", unidade: "L", quantidade: 1.5 },
      { produtoId: "pGas", nome: "Gás", unidade: "kg", quantidade: 1.5 },
      { produtoId: "pFita", nome: "Fita", unidade: "un", quantidade: 2 },
    ]);
    // sem equipamento: só o por OS
    expect(previstoDaOs(regras, [])).toEqual([{ produtoId: "pFita", nome: "Fita", unidade: "un", quantidade: 2 }]);
  });

  it("a lista pronta do app ao concluir (por equipamento) ignora as linhas Por OS", () => {
    const mp = { regras: [
      { servicoId: "s", produtoId: "pBac", nome: "Bactericida", unidade: "L", quantidade: 0.5, capacidadeMin: null, capacidadeMax: null },
      { servicoId: "s", produtoId: "pFita", nome: "Fita", unidade: "un", quantidade: 2, capacidadeMin: null, capacidadeMax: null, por: "OS" as const },
    ], capacidades: { e1: 9000 } };
    expect(sugestaoDeMaterial(mp, [{ id: "e1", titulo: "Split" }]).map((l) => l.produtoId)).toEqual(["pBac"]);
  });

  it("cadastro do serviço: por (vazio = por equipamento); Por OS não aceita faixa", () => {
    const criar = (m: unknown) => CADASTROS.servicos.schemaCriar.safeParse({ nome: "Higienização", materiaisEquipamento: m });
    const os = criar([{ produtoId: "p1", quantidade: "2", por: "OS" }]);
    expect(os.success && (os.data as any).materiaisEquipamento).toEqual([{ produtoId: "p1", quantidade: 2, por: "OS", capacidadeMin: null, capacidadeMax: null }]);
    const vazio = criar([{ produtoId: "p1", quantidade: "1", por: "" }]);
    expect(vazio.success && (vazio.data as any).materiaisEquipamento[0].por).toBe("EQUIPAMENTO");
    expect(criar([{ produtoId: "p1", quantidade: 1, por: "OS", capacidadeMin: 9000 }]).success).toBe(false);
    expect(criar([{ produtoId: "p1", quantidade: 1, por: "DIA" }]).success).toBe(false);
  });
});

describe("Materiais ao concluir (tipo de OS)", () => {
  it("um campo só no cadastro do tipo; vazio vira null (o padrão pela aba Materiais, gravado ao salvar)", () => {
    const def = CADASTROS["tipos-os"];
    const campos = def.campos.filter((c) => c.key === "materiaisAoConcluir");
    expect(campos).toHaveLength(1);
    expect(campos[0]).toMatchObject({ label: "Materiais ao concluir", tipo: "select" });
    const criar = (v: unknown) => def.schemaCriar.safeParse({ nome: "Preventiva", materiaisAoConcluir: v });
    for (const [v, esperado] of [["", null], ["OPCIONAL", "OPCIONAL"], ["OBRIGATORIO", "OBRIGATORIO"], ["NAO_USA", "NAO_USA"]] as const) {
      const r = criar(v);
      expect(r.success && (r.data as any).materiaisAoConcluir, String(v)).toBe(esperado);
    }
    expect(criar("TALVEZ").success).toBe(false);
    expect((def.schemaCriar.parse({ nome: "Sem campo" }) as any).materiaisAoConcluir).toBeNull();
  });
});

describe("Produto: Fabricante e Registro (Anvisa/MAPA) opcionais", () => {
  it("o cadastro aceita os dois vazios e grava o texto quando há", () => {
    const def = CADASTROS.produtos;
    expect(def.campos.find((c) => c.key === "fabricante")?.label).toBe("Fabricante");
    expect(def.campos.find((c) => c.key === "registro")?.label).toBe("Registro (Anvisa/MAPA)");
    const sem = def.schemaCriar.parse({ nome: "Bactericida" }) as any;
    expect([sem.fabricante, sem.registro]).toEqual([null, null]);
    const com = def.schemaCriar.parse({ nome: "Bactericida", fabricante: " Fabricante X ", registro: "3.0000.0000.000-0" }) as any;
    expect([com.fabricante, com.registro]).toEqual(["Fabricante X", "3.0000.0000.000-0"]);
  });
});

describe("Fila Conferir materiais: destaques", () => {
  const base = { tipoUsa: true, lancados: [], previstos: [], saldos: new Map<string, number>(), toleranciaPct: 50 };
  it("Não usei material: nada lançado num tipo que usa; num tipo que não usa, nada", () => {
    expect(destaquesDaOs(base).map((d) => d.tipo)).toEqual(["SEM_MATERIAL"]);
    expect(destaquesDaOs({ ...base, tipoUsa: false })).toEqual([]);
  });
  it("fora do previsto: além da tolerância, para mais ou para menos; dentro, nada", () => {
    const previstos = [{ produtoId: "p", nome: "Bactericida", unidade: "L", quantidade: 4 }];
    const lancou = (q: number, tol = 50) => destaquesDaOs({ ...base, toleranciaPct: tol, previstos, lancados: [{ produtoId: "p", nome: "Bactericida", unidade: "L", quantidade: q }] });
    expect(lancou(5.9)).toEqual([]);
    // parte 5c: o destaque diz o produto (a linha dele no painel Conferir)
    expect(lancou(6.5)).toEqual([{ tipo: "FORA_DO_PREVISTO", texto: "Bactericida: lançado 6,5 L, previsto 4 L", produtoId: "p" }]);
    expect(lancou(1).map((d) => d.tipo)).toEqual(["FORA_DO_PREVISTO"]);
    expect(lancou(6.5, 100)).toEqual([]);
  });
  it("baixa repetida: o mesmo produto baixado pelo escritório e lançado em campo; o do escritório conta no previsto", () => {
    const placa = { produtoId: "p", nome: "Placa", unidade: "un", quantidade: 1 };
    const doEscritorio = new Map([["p", 1]]);
    expect(destaquesDaOs({ ...base, doEscritorio, lancados: [placa] })).toEqual([{ tipo: "BAIXA_REPETIDA", texto: "Placa: 1 un pelo escritório e 1 un em campo", produtoId: "p" }]);
    expect(destaquesDaOs({ ...base, doEscritorio, lancados: [{ ...placa, produtoId: "outro" }], previstos: [placa] })).toEqual([]);
    expect(destaquesDaOs({ ...base, doEscritorio })).toEqual([]); // tudo baixado pelo escritório: não é "sem material"
  });
  it("estoque negativo primeiro (um por produto), depois fora do previsto", () => {
    const d = destaquesDaOs({
      ...base, saldos: new Map([["p", -2]]),
      previstos: [{ produtoId: "p", nome: "Gás", unidade: "kg", quantidade: 1 }],
      lancados: [{ produtoId: "p", nome: "Gás", unidade: "kg", quantidade: 2 }, { produtoId: "p", nome: "Gás", unidade: "kg", quantidade: 1 }],
    });
    expect(d).toEqual([
      { tipo: "ESTOQUE_NEGATIVO", texto: "Gás: saldo -2 kg", produtoId: "p" },
      { tipo: "FORA_DO_PREVISTO", texto: "Gás: lançado 3 kg, previsto 1 kg", produtoId: "p" },
    ]);
  });
  it("desvio e tolerância", () => {
    expect(desvioPct(6, 4)).toBe(50);
    expect(desvioPct(1, 0)).toBeNull();
    expect(TOLERANCIA_PADRAO_PCT).toBe(50);
    expect([toleranciaValida(30), toleranciaValida(0), toleranciaValida(1.5), toleranciaValida("30")]).toEqual([30, 50, 50, 50]);
  });
});

describe("Higienização: o Produto usado vem dos materiais lançados com registro", () => {
  const padrao = { produto: "Padrão da empresa", fabricante: "Fab padrão", registro: "REG-P", metodo: "Pulverização" };
  it("só os com registro, sem repetir, juntos por ';'", () => {
    expect(produtoUsadoDosMateriais([{ nome: "Fita" }, { nome: "Bactericida", fabricante: "Fab A", registro: "R1" }, { nome: "Bactericida", fabricante: "Fab A", registro: "R1" }, { nome: "Limpa", registro: "R2" }]))
      .toEqual({ produto: "Bactericida; Limpa", fabricante: "Fab A", registro: "R1; R2" });
    expect(produtoUsadoDosMateriais([{ nome: "Fita" }])).toBeNull();
  });
  it("prioridade: o da atividade; senão os materiais; senão o padrão (plano B). O método segue a atividade ou o padrão", () => {
    const mats = [{ nome: "Bactericida", fabricante: "Fab A", registro: "R1" }];
    expect(higienizacaoDoRelatorio({ produto: "Informado" }, padrao, mats)).toEqual({ produto: "Informado", fabricante: "Fab padrão", registro: "REG-P", metodo: "Pulverização" });
    expect(higienizacaoDoRelatorio({}, padrao, mats)).toEqual({ produto: "Bactericida", fabricante: "Fab A", registro: "R1", metodo: "Pulverização" });
    expect(higienizacaoDoRelatorio({}, padrao, [{ nome: "Fita" }])).toEqual(padrao);
    expect(higienizacaoDoRelatorio({}, null, [])).toBeNull();
  });
});

describe("Saldo do veículo", () => {
  it("base da última contagem + carregados − usados", () => {
    expect(saldoDoVeiculoPuro(5, [2, 0.5], [1.25])).toBe(6.25);
    expect(saldoDoVeiculoPuro(0, [], [1])).toBe(-1);
  });
});
