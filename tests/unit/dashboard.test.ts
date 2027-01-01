/**
 * Painel (Visão geral, 18/12): fuso de Brasília, seções por permissão e módulo, preferência do usuário, largura na
 * grade e consultas (sempre filtradas pela empresa; só as seções pedidas são consultadas; seção com erro não derruba as outras).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chaveDiaBR, inicioHojeBR, inicioMesBR } from "@/lib/fuso";
import { montarPermissoes, PRESETS, permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import {
  aplicarPreferencia, BLOCOS, blocosDoPainel, blocosPermitidos, COOKIE_PAINEL, diaPrimeiro, FONTES_VENCIMENTOS, larguraNaGrade, lerPreferencia, ordemParaGuardar, PREF_PADRAO,
  algumaTelaLiberada, prefPadrao, serializarPreferencia, soEstoque, soFinanceiro,
} from "@/lib/dashboard/blocos";

const chamadas = vi.hoisted(() => [] as { alvo: string; args: any }[]);
const falhar = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/prisma", () => {
  const model = (nome: string) => new Proxy({}, {
    get: (_t, metodo: string) => async (args: any) => {
      const alvo = `${nome}.${metodo}`;
      chamadas.push({ alvo, args });
      if (falhar.has(alvo)) throw new Error("tabela inexistente (simulado)");
      if (metodo === "findMany" || metodo === "groupBy") return [];
      if (metodo === "count") return 0;
      if (metodo === "aggregate") return { _sum: {}, _count: { _all: 0 } };
      if (metodo === "updateMany") return { count: 0 };
      return null;
    },
  });
  return { prisma: new Proxy({}, { get: (_t, nome: string) => model(nome) }) };
});

beforeEach(() => { chamadas.length = 0; falhar.clear(); });

describe("fuso de Brasília", () => {
  it("23h30 de Brasília ainda é o mesmo dia (servidor em UTC já virou)", () => {
    const agora = new Date("2026-10-07T02:30:00Z"); // 06/10 23:30 em Brasília
    expect(chaveDiaBR(agora)).toBe("2026-10-06");
    expect(inicioHojeBR(agora).toISOString()).toBe("2026-10-06T03:00:00.000Z");
    expect(inicioHojeBR(agora, 1).toISOString()).toBe("2026-10-07T03:00:00.000Z");
    expect(inicioMesBR(agora).toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("virada de mês e de ano", () => {
    expect(inicioMesBR(new Date("2027-01-01T02:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(inicioMesBR(new Date("2026-12-15T12:00:00Z"), 1).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});

describe("dois painéis (correção do Edione, 18/12): o operacional sem R$ e o financeiro", () => {
  const ops = (p: any, role?: string) => blocosPermitidos("operacional", p, role).map((b) => b.id);
  const fins = (p: any, role?: string) => blocosPermitidos("financeiro", p, role).map((b) => b.id);
  const R$ = ["receber-pagar", "saldo", "fluxo", "faturamento", "inadimplentes"];

  it("cada seção é de um painel só; as de R$ são todas do financeiro", () => {
    expect(blocosDoPainel("operacional").map((b) => b.id)).toEqual(["atencao", "operacao", "equipe", "vencimentos"]);
    expect(blocosDoPainel("financeiro").map((b) => b.id)).toEqual(R$);
    expect(blocosDoPainel("operacional").length + blocosDoPainel("financeiro").length).toBe(BLOCOS.length);
  });

  it("o técnico vê só o operacional; nenhuma seção de R$", () => {
    expect(ops(PRESETS.TECNICO)).toEqual(["atencao", "operacao", "equipe", "vencimentos"]);
    expect(fins(PRESETS.TECNICO)).toEqual([]);
  });

  it("o financeiro vê as seções de R$ no Painel financeiro", () => {
    expect(fins(PRESETS.FINANCEIRO)).toEqual(R$);
  });

  it("o fluxo pede o fluxo de caixa; o faturamento, as contas a receber", () => {
    const semCR = { ...PRESETS.FINANCEIRO, financeiro: { ...PRESETS.FINANCEIRO.financeiro, contasReceber: false } };
    expect(fins(semCR)).not.toContain("faturamento");
    expect(fins(semCR)).not.toContain("inadimplentes");
    expect(fins(semCR)).toContain("fluxo");
    const semFluxo = { ...PRESETS.FINANCEIRO, financeiro: { ...PRESETS.FINANCEIRO.financeiro, fluxoCaixa: false } };
    expect(fins(semFluxo)).not.toContain("fluxo");
    expect(fins(semFluxo)).toContain("faturamento");
  });

  it("sem perfil não vê bloco nenhum; ADMIN vê todos", () => {
    expect([...ops(permissoesVazias(), "OPERADOR"), ...fins(permissoesVazias(), "OPERADOR")]).toEqual([]);
    expect([...ops(permissoesVazias(), "ADMIN"), ...fins(permissoesVazias(), "ADMIN")]).toHaveLength(BLOCOS.length);
  });

  it("quem só tem o financeiro abre no Painel financeiro; quem tem a operação fica no operacional", () => {
    const soFin = { ...permissoesVazias(), financeiro: { ...PRESETS.FINANCEIRO.financeiro } };
    expect(ops(soFin)).toEqual([]);
    expect(soFinanceiro(soFin)).toBe(true);
    expect(soFinanceiro(PRESETS.TECNICO)).toBe(false);
    expect(soFinanceiro(permissoesTotais())).toBe(false);
    // sem nada nos dois (perfil vazio): fica no /dashboard, que diz que o perfil não libera nenhum módulo
    expect(soFinanceiro(permissoesVazias(), "OPERADOR")).toBe(false);
    // o Financeiro desligado na empresa: o financeiro some, então ninguém é mandado para lá
    expect(soFinanceiro(soFin, undefined, new Set(["financeiro"]))).toBe(false);
  });

  it("quem só cuida do estoque abre na Situação de estoque; com outro módulo no menu, o Início não diz que nada está liberado", () => {
    const almoxarife = montarPermissoes({ estoque: ["visualizar", "contar", "separar"], compras: ["visualizar", "gerenciar"] } as never);
    expect(ops(almoxarife)).toEqual([]);
    expect(soEstoque(almoxarife)).toBe(true);
    expect(soEstoque(almoxarife, undefined, new Set(["estoque"]))).toBe(false);
    // Com a operação, o financeiro ou as vendas, o Início (ou o Painel financeiro) tem o que mostrar
    for (const p of [PRESETS.TECNICO, permissoesTotais(), permissoesVazias(), { ...almoxarife, financeiro: { ...PRESETS.FINANCEIRO.financeiro } }, { ...almoxarife, orcamentos: { visualizar: true, criar: true } }])
      expect(soEstoque(p as never)).toBe(false);
    expect(algumaTelaLiberada(almoxarife)).toBe(true);
    expect(algumaTelaLiberada(permissoesVazias(), "OPERADOR")).toBe(false);
    expect(algumaTelaLiberada({ ...permissoesVazias(), dashboard: { visualizar: true } } as never, "OPERADOR")).toBe(false);
  });

  it("cada painel guarda a sua preferência num cookie próprio", () => {
    expect(COOKIE_PAINEL.operacional).not.toBe(COOKIE_PAINEL.financeiro);
    expect(prefPadrao("operacional").ordem).toEqual(["atencao", "operacao", "equipe", "vencimentos"]);
    expect(prefPadrao("financeiro").ordem).toEqual(R$);
  });
});

describe("preferência (cookie)", () => {
  it("cookie inválido ou vazio vira o padrão", () => {
    expect(lerPreferencia(undefined)).toEqual(PREF_PADRAO);
    expect(lerPreferencia("%%%nao-e-json")).toEqual(PREF_PADRAO);
  });

  it("ids desconhecidos e repetidos são descartados", () => {
    const p = lerPreferencia(encodeURIComponent(JSON.stringify({ ordem: ["saldo", "hack", "saldo", 3], ocultos: ["equipe", "<script>"] })));
    expect(p).toEqual({ ordem: ["saldo"], ocultos: ["equipe"] });
  });

  it("o cookie do painel antigo (frota, hoje...) não quebra: os ids velhos somem", () => {
    const p = lerPreferencia(serializarPreferencia({ ordem: ["frota", "hoje", "equipe"], ocultos: ["agenda", "hoje"] } as any));
    expect(p).toEqual({ ordem: ["equipe"], ocultos: [] });
  });

  it("aplica ordem e ocultos; seção que não estava na ordem entra no fim", () => {
    const permitidos = blocosPermitidos("operacional", permissoesTotais());
    const pref = lerPreferencia(serializarPreferencia({ ordem: ["equipe", "atencao"], ocultos: ["vencimentos"] }));
    const { todos, visiveis } = aplicarPreferencia(permitidos, pref);
    expect(todos.map((b) => b.id)).toEqual(["equipe", "atencao", "operacao", "vencimentos"]);
    expect(visiveis.map((b) => b.id)).toEqual(["equipe", "atencao", "operacao"]);
  });

  it("a seção de um MÓDULO que a empresa desligou some do painel (que é núcleo)", () => {
    const todos = BLOCOS.map((b) => b.id);
    const ambos = (d?: Set<string>) => [...blocosPermitidos("operacional", permissoesTotais(), undefined, d), ...blocosPermitidos("financeiro", permissoesTotais(), undefined, d)].map((b) => b.id);
    expect(ambos()).toEqual(todos);
    // Financeiro desligado: as seções de R$ saem, a operação fica
    expect(ambos(new Set(["financeiro"]))).toEqual(["atencao", "operacao", "equipe", "vencimentos"]);
    // "Vence nos próximos dias" junta seis módulos: só some quando TODOS estão desligados
    const fontes = ["pmoc", "documentosEmpresa", "equipamentos", "veiculos", "contratos", "retornos"];
    expect(ambos(new Set(fontes.slice(1)))).toContain("vencimentos");
    expect(ambos(new Set(fontes))).not.toContain("vencimentos");
    // conjunto vazio: nada muda — ausência de linha = tudo ligado
    expect(ambos(new Set())).toEqual(todos);
  });

  it("preferência nunca libera seção sem permissão nem de outro painel", () => {
    const pref = lerPreferencia(serializarPreferencia({ ordem: ["saldo", "equipe"], ocultos: [] }));
    const { visiveis } = aplicarPreferencia(blocosPermitidos("operacional", permissoesTotais()), pref);
    expect(visiveis.map((b) => b.id)).not.toContain("saldo");
    expect(aplicarPreferencia(blocosPermitidos("financeiro", PRESETS.TECNICO), pref).visiveis).toEqual([]);
  });
});

describe("seção desligada por padrão (Maiores inadimplentes)", () => {
  const permitidos = blocosPermitidos("financeiro", permissoesTotais());
  const R$ = ["receber-pagar", "saldo", "fluxo", "faturamento"] as const;
  const visiveis = (cookie: string | undefined, blocos = permitidos) => aplicarPreferencia(blocos, lerPreferencia(cookie)).visiveis.map((b) => b.id);

  it("sem personalizar, fica fora do painel e aparece oculta em Personalizar", () => {
    expect(visiveis(undefined)).toEqual(R$);
    expect(visiveis("%%%nao-e-json")).toEqual(R$);
    const r = aplicarPreferencia(permitidos, lerPreferencia(undefined));
    expect([r.todos.at(-1)!.id, r.ocultos]).toEqual(["inadimplentes", ["inadimplentes"]]);
  });

  it("quem já personalizou antes de ela existir não a recebe ligada, e o que ocultou continua oculto", () => {
    const antigo = serializarPreferencia({ ordem: ["fluxo", "receber-pagar", "saldo", "faturamento"], ocultos: ["saldo"] });
    expect(visiveis(antigo)).toEqual(["fluxo", "receber-pagar", "faturamento"]);
    expect(aplicarPreferencia(permitidos, lerPreferencia(antigo)).ocultos).toEqual(["saldo", "inadimplentes"]);
  });

  it("ligada, fica na posição escolhida; quem salvou sem poder vê-la não a recebe ligada quando o perfil muda", () => {
    const ligada = serializarPreferencia({ ordem: ordemParaGuardar("financeiro", ["receber-pagar", "inadimplentes", "saldo"]), ocultos: [] });
    expect(visiveis(ligada)).toEqual(["receber-pagar", "inadimplentes", "saldo", "fluxo", "faturamento"]);
    const semVer = serializarPreferencia({ ordem: ordemParaGuardar("financeiro", ["saldo", "receber-pagar"]), ocultos: [] });
    expect(visiveis(semVer)).toEqual(["saldo", "receber-pagar", "fluxo", "faturamento"]);
  });
});

describe("largura na grade de 6 colunas", () => {
  const larg = (ids: string[]) => Object.fromEntries(larguraNaGrade(BLOCOS.filter((b) => ids.includes(b.id))));

  it("as faixas ocupam a linha; os três painéis dividem em 2+2+2; Equipe e Vence, 4+2", () => {
    expect(larg(["receber-pagar", "saldo", "fluxo", "faturamento"])).toEqual({ "receber-pagar": 6, saldo: 2, fluxo: 2, faturamento: 2 });
    // Com Maiores inadimplentes ligado, os quatro ficam da mesma largura (o quarto vai para a linha de baixo)
    expect(larg(prefPadrao("financeiro").ordem)).toEqual({ "receber-pagar": 6, saldo: 2, fluxo: 2, faturamento: 2, inadimplentes: 2 });
    expect(larg(prefPadrao("operacional").ordem)).toEqual({ atencao: 6, operacao: 6, equipe: 4, vencimentos: 2 });
  });

  it("com um painel oculto, os outros dois dividem a linha; sozinho, ocupa tudo", () => {
    expect(larg(["saldo", "faturamento"])).toEqual({ saldo: 3, faturamento: 3 });
    expect(larg(["fluxo"])).toEqual({ fluxo: 6 });
    expect(larg(["equipe"])).toEqual({ equipe: 6 });
    expect(larg(["vencimentos"])).toEqual({ vencimentos: 6 });
  });
});

describe("consultas do dashboard", () => {
  const ctx = (podeTudo = true) => ({ empresaId: "e1", podeVer: () => podeTudo, fontesVencimento: new Set(FONTES_VENCIMENTOS) });

  /** Procura `empresaId` em qualquer nível do argumento da consulta. */
  function filtraEmpresa(args: any, empresa = "e1"): boolean {
    if (!args || typeof args !== "object") return false;
    if (args.empresaId === empresa) return true;
    return Object.values(args).some((v) => filtraEmpresa(v, empresa));
  }

  it("toda consulta filtra pela empresa do usuário", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await carregarBlocos(PREF_PADRAO.ordem, ctx());
    erro.mockRestore();
    expect(chamadas.length).toBeGreaterThan(20);
    const semEmpresa = chamadas.filter((c) => !filtraEmpresa(c.args));
    expect(semEmpresa.map((c) => c.alvo)).toEqual([]);
  });

  it("só consulta as seções pedidas (o financeiro não roda para quem não o vê)", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    await carregarBlocos(blocosPermitidos("operacional", PRESETS.TECNICO).map((b) => b.id), { ...ctx(), fontesVencimento: new Set(["equipamentos", "veiculos"] as const) });
    for (const t of ["contaReceber.", "contaPagar.", "contaBancaria.", "movimentoFinanceiro.", "contrato."]) {
      expect(chamadas.some((c) => c.alvo.startsWith(t)), t).toBe(false);
    }
  });

  it("listas têm take ou recorte de datas: nada de carregar tabelas inteiras", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    // O saldo e o fluxo usam os motores da tela de Contas financeiras e do Extrato (saldosDaEmpresa, extratoDaEmpresa),
    // que somam os movimentos com as próprias regras: o painel mostra o mesmo número daquelas telas
    await carregarBlocos(PREF_PADRAO.ordem.filter((id) => id !== "fluxo" && id !== "saldo"), ctx());
    // O A faturar (lib/financeiro/a-faturar, itensAFaturar) lê todos os orçamentos aprovados sem fatura: é uma soma, e
    // precisa ser a mesma da lista que o link abre (?faturar=1); só os campos da soma, nenhuma linha vai para a tela
    const listas = chamadas.filter((c) => c.alvo.endsWith(".findMany") && !c.alvo.startsWith("tecnico.") && !c.alvo.startsWith("equipe.") && !c.alvo.startsWith("pmocAviso.") && !c.alvo.startsWith("orcamento."));
    expect(listas.length).toBeGreaterThan(0);
    // Sem take ficam as leituras com recorte de datas (atrasadas de hoje e o que vence nos próximos dias): o painel mostra a
    // quantidade, e com teto a contagem parava em 50 ou 200 sem avisar (volume, 22/12)
    // A visita em curso de outro dia (lib/os/em-curso-server) também fica sem teto: só o EM ANDAMENTO e o "Cheguei" sem
    // início, com recorte de data. Com teto, a contagem do dia sairia menor sem avisar
    const emCurso = (l: (typeof listas)[number]) => l.alvo === "atividadeOs.findMany" && (l.args?.where?.status === "EM_ANDAMENTO" && !!l.args.where.pausas
      || !!l.args?.where?.AND?.some?.((w: any) => w?.avisosCliente?.some?.evento === "CHEGOU" && w.dataAgendada?.lt));
    expect(listas.filter((l) => !(l.args?.take > 0) && !emCurso(l)).map((l) => l.alvo).sort()).toEqual([
      "atividadeOs.findMany",
      // O Gráfico de vendas: só o dia e o valor das vendas do ano (e as com imposto retido), a mesma conta da Relação de vendas
      "contaReceber.findMany", "contaReceber.findMany",
      "contrato.findMany", "documentoEmpresa.findMany", "equipamento.findMany", "pmoc.findMany", "retornoProgramado.findMany", "veiculo.findMany",
      // Os que vencem e os já pagos (D-43, documentosQuitados), os dois com recorte de datas. O terceiro são os seguros e
      // licenciamentos dos veículos: sem o mais novo, não dá para saber qual já foi renovado
      "veiculoDocumento.findMany", "veiculoDocumento.findMany", "veiculoDocumento.findMany",
    ]);
  });

  it("uma seção com erro (ex.: coluna faltando no banco) não derruba as outras", async () => {
    falhar.add("contaReceber.aggregate");
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const dados = await carregarBlocos(["atencao", "receber-pagar"], ctx());
    erro.mockRestore();
    expect(dados["receber-pagar"]).toEqual({ erro: true });
    expect(dados.atencao).toMatchObject({ atrasadas: 0, maiorAtraso: 0, solicitacoes: 0, origem: { portal: 0, whatsapp: 0 }, naoIniciadas: 0, prazoHoje: 0, paradas: { total: 0, motivos: [] } });
  });

  it("Precisa da sua atenção: as atrasadas pelo where da lista de Atividades, o maior atraso e as solicitações por origem", async () => {
    const { dadosAtencao } = await import("@/lib/dashboard/visao-geral-server");
    const { whereAtividades } = await import("@/lib/atividades/lista");
    const agora = new Date("2026-12-18T15:00:00Z");
    await dadosAtencao("e1", undefined, agora);
    const contagem = chamadas.find((c) => c.alvo === "atividadeOs.count")!;
    expect(contagem.args.where).toEqual(whereAtividades("e1", { atrasadas: "1" }, agora, {}));
    expect(chamadas.find((c) => c.alvo === "ordemServico.groupBy")!.args.by).toEqual(["origem"]);
  });

  it("sem contas a receber, a faixa mostra só o A pagar (e não consulta o receber)", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const dados: any = await carregarBlocos(["receber-pagar"], { ...ctx(), podeVer: (m, a) => m === "financeiro" && a !== "contasReceber" });
    expect(dados["receber-pagar"].receber).toBeNull();
    expect(dados["receber-pagar"].pagar.vencidos).toEqual({ valor: 0, quantidade: 0 });
    expect(chamadas.some((c) => c.alvo.startsWith("contaReceber."))).toBe(false);
  });

  it("Maiores inadimplentes desligado: a soma por cliente nem é consultada", async () => {
    const { carregarBlocos } = await import("@/lib/dashboard/visao-geral-server");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { visiveis } = aplicarPreferencia(blocosPermitidos("financeiro", permissoesTotais()), lerPreferencia(undefined));
    await carregarBlocos(visiveis.map((b) => b.id), ctx());
    expect(chamadas.some((c) => c.alvo === "contaReceber.groupBy")).toBe(false);
    await carregarBlocos(["inadimplentes"], ctx());
    erro.mockRestore();
    expect(chamadas.some((c) => c.alvo === "contaReceber.groupBy")).toBe(true);
  });
});

describe("quem atende e não tem o financeiro vê primeiro as solicitações e as visitas do dia (24/12)", () => {
  const atende = { dashboard: ["visualizar"], clientes: ["visualizar", "criar"], ordens: ["visualizar", "criar", "editar"] };
  it("vale para quem trata a solicitação, sem o financeiro e sem gerenciar a equipe", () => {
    expect(diaPrimeiro(montarPermissoes(atende as never), "OPERADOR")).toBe(true);
    expect(diaPrimeiro(montarPermissoes({ ...atende, financeiro: ["visualizar"] } as never), "OPERADOR")).toBe(false);
    expect(diaPrimeiro(montarPermissoes({ ...atende, ordens: ["visualizar"] } as never), "OPERADOR")).toBe(false);
    expect(diaPrimeiro(PRESETS.SUPERVISOR, "OPERADOR")).toBe(false);
    expect(diaPrimeiro(permissoesTotais(), "ADMIN")).toBe(false);
  });
  it("na página: Sua semana sai de cima das seções, e no celular a lista do dia vem antes da equipe", () => {
    const pagina = readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
    const [antes, blocos, depois] = ["{!primeiroODia && suaSemana}", "data-dashboard-blocos", "{primeiroODia && suaSemana}"].map((t) => pagina.indexOf(t));
    expect(antes).toBeGreaterThan(0);
    expect(blocos).toBeGreaterThan(antes);
    expect(depois).toBeGreaterThan(blocos);
    expect(pagina).toContain('ORDEM_CELULAR, operacao: "max-lg:order-2", equipe: "max-lg:order-3"');
  });
});
