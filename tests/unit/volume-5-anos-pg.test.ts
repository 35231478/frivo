/**
 * Volume e tempo (4ª rodada): a empresa com 5 anos de movimento (tests/volume/empresa-5-anos). O esperado sai de um laço
 * em centavos à parte do sistema. "Hoje" é 22/12/2026.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/volume-5-anos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { QTD, baixado, centavos, diaDoLancamento, esperado, semear5Anos, situacao, type Lado } from "../volume/empresa-5-anos";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 180_000 });

const HOJE = "2026-12-22";
const AGORA = new Date(`${HOJE}T15:00:00.000Z`);
const somar = (xs: unknown[]) => xs.reduce<number>((s, v) => s + Math.round(Number(v) * 100), 0) / 100;
/** "1234,5" ou "1.234,50" da planilha */
const deTexto = (v: string) => Number(v.replace(/^"|"$/g, "").replace(/\.(?=\d{3})/g, "").replace(",", "."));

describe.skipIf(!URL_PG)("5 anos de dados: totais certos com página, filtro e ordem, e nada cortado calado", () => {
  const banco = bancoDeTeste("teste_volume");
  let p: any;
  beforeAll(async () => {
    p = await banco.subir();
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await p.empresa.create({ data: { id: "ev", nome: "Empresa Volume", cnpj: "11222333000181", email: "volume@volume.exemplo" } });
    await p.usuario.create({ data: { id: "uv", empresaId: "ev", nome: "Gestora", email: "gestora@volume.exemplo", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: "uv", empresaId: "ev", role: "ADMIN", nome: "Gestora", permissoes: permissoesTotais() } };
    await semear5Anos(p, { empresaId: "ev", usuarioId: "uv", hoje: HOJE });
  }, 300_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  /** O filtro da tela, a consulta de uma janela e a soma do rodapé, de cada lado */
  async function lado(l: Lado) {
    if (l === "receber") {
      const m = await import("@/lib/financeiro/lista-receber-server");
      return {
        filtro: async (sp: any) => m.filtroListaReceber("ev", sp, AGORA), soma: (f: any) => m.somaDoFiltroReceber(f),
        pagina: async (f: any, skip: number, take: number) => {
          const c = await m.consultaNaOrdemReceber(f, { skip, take }, AGORA);
          const l = await p.contaReceber.findMany({ where: c.where, orderBy: c.orderBy, skip: c.skip, take: c.take, select: { id: true, valor: true, valorRecebido: true, dataVencimento: true } });
          return m.naOrdemDaConsulta(l, c.ids).map((x: any) => ({ id: x.id, valor: x.valor, dia: x.dataVencimento }));
        },
      };
    }
    const m = await import("@/lib/financeiro/lista-pagar-server");
    return {
      filtro: async (sp: any) => m.filtroListaPagar("ev", sp, AGORA), soma: (f: any) => m.somaDoFiltroPagar(f),
      pagina: async (f: any, skip: number, take: number) => {
        const c = await m.consultaNaOrdemPagar(f, { skip, take }, AGORA);
        const l = await p.contaPagar.findMany({ where: c.where, orderBy: c.orderBy, skip: c.skip, take: c.take, select: { id: true, valorTotal: true, dataVencimento: true } });
        return m.naOrdemDaConsulta(l, c.ids).map((x: any) => ({ id: x.id, valor: x.valorTotal, dia: x.dataVencimento }));
      },
    };
  }

  describe.each(["receber", "pagar"] as const)("contas a %s", (l) => {
    it("todo o período: 29.400 contas; o rodapé é a conta à parte", async () => {
      const x = await lado(l);
      const r = await x.soma(await x.filtro({ periodo: "todos" }));
      const e = esperado(l);
      expect(e.quantidade).toBe(29_400);
      expect(r).toMatchObject({ total: e.valor, aberto: e.aberto });
    });

    it.each([{ ordem: "vencimento", dir: "asc" }, { ordem: "vencimento", dir: "desc" }, { ordem: "total", dir: "desc" }, { ordem: "situacao", dir: "asc" }])(
      "a soma das páginas é o total do período, sem repetir nem pular conta ($ordem $dir)", async (o) => {
        const x = await lado(l);
        // Um ano inteiro (2025), com páginas de 100
        const de = "2025-01-01", ate = "2025-12-31";
        const diaDe = Math.round((Date.parse(de) - Date.parse(HOJE)) / 864e5), diaAte = Math.round((Date.parse(ate) - Date.parse(HOJE)) / 864e5);
        const f = await x.filtro({ de, ate, ...o });
        const e = esperado(l, (_i, d) => d >= diaDe && d <= diaAte);
        const ids = new Set<string>(); let linhas = 0; const valores: unknown[] = [];
        for (let skip = 0; ; skip += 100) {
          const pg = await x.pagina(f, skip, 100);
          for (const c of pg) { ids.add(c.id); valores.push(c.valor); linhas++; }
          if (pg.length < 100) break;
        }
        expect({ linhas, distintas: ids.size, soma: somar(valores) }).toEqual({ linhas: e.quantidade, distintas: e.quantidade, soma: e.valor });
        expect(await x.soma(f)).toMatchObject({ total: e.valor, aberto: e.aberto });
      });

    it("a planilha de todo o período leva as 29.400 contas (antes parava em 20.000)", async () => {
      const { GET } = await import(l === "receber" ? "@/app/api/contas-receber/exportar/route" : "@/app/api/contas-pagar/exportar/route");
      const e = esperado(l);
      // Uma ordem do banco e uma da regra (Situação), que lê por lotes de ids
      for (const ordem of ["vencimento", "situacao"]) {
        const r = await GET(new NextRequest(`http://localhost/x?periodo=todos&ordem=${ordem}&dir=asc`));
        const linhas = (await r.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
        const cab = linhas[0].split(";").map((c: string) => c.replace(/"/g, ""));
        const iValor = cab.findIndex((c: string) => /^(Valor|Total|Valor total)$/.test(c)), iNum = cab.findIndex((c: string) => c === "Número");
        expect(iValor, cab.join("|")).toBeGreaterThan(-1);
        const corpo = linhas.slice(1).map((x: string) => x.split(";"));
        expect(corpo.length).toBe(e.quantidade);
        expect(new Set(corpo.map((c: string[]) => c[iNum])).size).toBe(e.quantidade);
        expect(somar(corpo.map((c: string[]) => deTexto(c[iValor])))).toBe(e.valor);
      }
    });
  });

  it("o histórico do financeiro conta e pagina os 5 anos (antes, no máximo 1.000 de cada tipo)", async () => {
    const { contarHistorico, historicoDaEmpresa } = await import("@/lib/financeiro/historico-server");
    let baixas = 0;
    for (const l of ["receber", "pagar"] as const) for (let i = 1; i <= QTD.lancamentos; i++) if (baixado(l, i) > 0) baixas++;
    const total = await contarHistorico("ev", {});
    expect(total).toBe(2 * QTD.lancamentos + baixas);
    const tudo = await historicoDaEmpresa("ev", {});
    expect(tudo.length).toBe(total);
    // A página 41 de 50 (linhas 2.001 a 2.050) é a mesma, lendo tudo ou só até ela, nas duas ordens
    const pagina = await historicoDaEmpresa("ev", {}, false, [], { ate: 2050, dir: "desc" });
    expect(pagina.slice(2000).map((x) => x.id)).toEqual(tudo.slice(2000, 2050).map((x) => x.id));
    const { ordenarHistorico } = await import("@/lib/financeiro/historico");
    const asc = await historicoDaEmpresa("ev", {}, false, [], { ate: 100, dir: "asc" });
    expect(asc.map((x) => x.id)).toEqual(ordenarHistorico(tudo, "asc").slice(0, 100).map((x) => x.id));
  });

  it("saldo, extrato, fluxo, competência e DRE de 2025, e a inadimplência: iguais à conta à parte", async () => {
    const dias = (d: string) => Math.round((Date.parse(d) - Date.parse(HOJE)) / 864e5);
    const em = (de: string, ate: string) => (_i: number, d: number) => d >= dias(de) && d <= dias(ate);
    const c = (n: number) => Math.round(n * 100) / 100;
    // Saldo: 3 contas com 1.000,00 no início, mais o recebido, menos o pago
    const saldo = c(3000 + esperado("receber").baixado - esperado("pagar").baixado);
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    expect(c([...(await saldosDaEmpresa("ev", AGORA)).porConta.values()].reduce((s, v) => s + v, 0))).toBe(saldo);

    const ano = em("2025-01-01", "2025-12-31");
    const r = esperado("receber", ano), g = esperado("pagar", ano);
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e: any = await extratoDaEmpresa("ev", { de: "2025-01-01", ate: "2025-12-31" }, AGORA);
    expect(JSON.stringify(e.totais ?? e.resumo)).toContain(String(r.baixado));
    expect(JSON.stringify(e.totais ?? e.resumo)).toContain(String(g.baixado));

    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const f: any = await fluxoMensalDaEmpresa("ev", { ano: "2025" }, AGORA);
    const ate = em("2000-01-01", "2025-12-31");
    expect(f.total.saldoFinal.realizado).toBe(c(3000 + esperado("receber", ate).baixado - esperado("pagar", ate).baixado));

    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const comp: any = await competenciaDaEmpresa("ev", { de: "2025-01-01", ate: "2025-12-31" }, AGORA);
    expect([comp.totais.receitas.v, comp.totais.despesas.v]).toEqual([r.valor, -g.valor]);
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const dre: any = await dreDaEmpresa("ev", "competencia", { ano: "2025" }, AGORA);
    const resultado = dre.linhas.find((l: any) => l.id === "RESULTADO_LIQUIDO" || l.secao?.id === "RESULTADO_LIQUIDO");
    expect((resultado.secao ?? resultado).valores.at(-1)).toBe(c(r.valor - g.valor));

    // Vencida é até ontem
    const vencido = esperado("receber", (i, d) => d < 0 && baixado("receber", i) < centavos("receber", i));
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const i = await inadimplentesDaEmpresa("ev", AGORA);
    expect([i.total, i.parcelas]).toEqual([vencido.aberto, vencido.quantidade]);
  });

  it("o painel de prazos conta as 2.500 OS estouradas (antes parava em 2.000)", async () => {
    await p.$executeRawUnsafe(`UPDATE ordens_servico SET status = 'ABERTA', data_conclusao = NULL, chamado_aberto_em = criado_em, atendimento_resolver_ate = criado_em + interval '1 day' WHERE id IN (SELECT 'v-os-'||i FROM generate_series(1, 2500) i)`);
    const { contarAtendimento, idsPorAtendimento } = await import("@/lib/atendimento/prazo-server");
    expect(await contarAtendimento("ev", AGORA)).toEqual({ vencendo: 0, estourado: 2500 });
    expect((await idsPorAtendimento("ev", "estourado", AGORA)).length).toBe(2500);
    await p.$executeRawUnsafe(`UPDATE ordens_servico SET status = 'CONCLUIDA', data_conclusao = criado_em + interval '3 days', chamado_aberto_em = NULL, atendimento_resolver_ate = NULL WHERE id IN (SELECT 'v-os-'||i FROM generate_series(1, 2500) i)`);
  });

  it("OS a faturar: 1.500 OS e o valor inteiro (antes, 1.000)", async () => {
    await p.configuracao.upsert({ where: { empresaId: "ev" }, create: { empresaId: "ev", conferirMateriais: false, conferenciaDesde: new Date("2020-01-01") }, update: { conferirMateriais: false, conferenciaDesde: new Date("2020-01-01") } });
    // 1.500 OS concluídas (i de 5.000 a 6.550, fora as canceladas), cada uma com um item executado de 100,01
    const n = await p.$executeRawUnsafe(`INSERT INTO os_itens_orcamento (id, ordem_servico_id, descricao, quantidade, valor_unitario, valor_total, executado)
      SELECT 'v-it-'||substr(id, 6), id, 'Serviço', 1, 100.01, 100.01, true FROM ordens_servico WHERE id LIKE 'v-os-%' AND status = 'CONCLUIDA' AND substr(id, 6)::int BETWEEN 5000 AND 7000 ORDER BY id LIMIT 1500`);
    expect(n).toBe(1500);
    const { contarAFaturar } = await import("@/lib/os/a-faturar-server");
    const r: any = await contarAFaturar("ev", sessao.atual.user);
    expect(Object.values(r)).toEqual(expect.arrayContaining([1500, 150_015]));
  });

  it("despesas duplicadas: 600 já conferidas não escondem a nova", async () => {
    const par = async (id: string, valor: number, dia: string, conferida: boolean) => {
      for (const lado of ["a", "b"]) await p.contaPagar.create({ data: {
        id: `${id}${lado}`, empresaId: "ev", numero: `D-${id}${lado}`, fornecedor: "Gêmea", fornecedorId: "v-for-1", descricao: "Aluguel", valorTotal: valor, saldoRestante: valor, status: "PENDENTE", dataVencimento: new Date(`${dia}T00:00:00Z`),
        ...(conferida && { eventos: { create: { empresaId: "ev", tipo: "DUPLICIDADE_CONFERIDA" } } }),
      } });
    };
    const { gruposDuplicados: despesasDuplicadas } = await import("@/lib/financeiro/despesas-duplicadas-server");
    const antes = (await despesasDuplicadas("ev")).length;
    for (let i = 0; i < 300; i++) await par(`c${i}`, 90_000 + i, "2026-01-10", true);
    await par("nova", 99_999, "2026-12-30", false);
    const depois = await despesasDuplicadas("ev");
    expect(depois.length).toBe(antes + 1);
    expect(depois.some((g: any) => g.valor === 99_999)).toBe(true);
    await p.contaPagar.deleteMany({ where: { fornecedor: "Gêmea" } });
  });

  it("a pesquisa acha o número exato no meio de 10 mil OS", async () => {
    await p.ordemServico.update({ where: { id: "v-os-12" }, data: { numero: "12" } });
    const { SUGESTOES } = await import("@/lib/listas/sugestoes");
    const { ranquearSugestoes } = await import("@/lib/listagem");
    const achadas = await SUGESTOES.ordens.buscar("ev", "12", { todoPeriodo: true });
    expect(ranquearSugestoes(achadas, "12")[0].id).toBe("v-os-12");
  });

  it("o mapa traz os 3.000 clientes (antes, 2.000)", async () => {
    const { GET } = await import("@/app/api/clientes/mapa/route");
    const r = await (await GET(new NextRequest("http://localhost/api/clientes/mapa"))).json();
    const pontos = Array.isArray(r) ? r : r.pontos ?? r.locais;
    expect(new Set(pontos.map((x: any) => x.clienteId ?? x.id)).size).toBe(QTD.clientes);
  });

  it("a conta à parte confere com o SQL da semeadura", async () => {
    for (const [l, t, v] of [["receber", "contas_receber", "valor"], ["pagar", "contas_pagar", "valor_total"]] as const) {
      const [r] = await p.$queryRawUnsafe(`SELECT count(*)::int n, sum(${v})::float s FROM ${t} WHERE empresa_id = 'ev' AND status::text <> 'CANCELADO'`);
      expect([r.n, r.s]).toEqual([esperado(l).quantidade, esperado(l).valor]);
    }
    expect([situacao(7), diaDoLancamento(1), centavos("receber", 1)]).toEqual(["cancelada", -1825, 10_101]);
  });
});
