/**
 * Varredura operacional, grupo 5 (Projetos / obras):
 *  - V-01: os alertas leem a falta de material de todas as obras de uma vez (a regra fica em projetos-alertas-pg);
 *  - PRJ-01: a lista lê as pendências de medição uma vez e lê contagem, página e alertas juntos;
 *  - PRJ-02: o detalhe da obra lê as dez cargas numa rodada só; as notas sem obra só contadas;
 *  - PRJ-03: a aba OS da obra com teto (as mais recentes) e o aviso;
 *  - PRJ-04: com filtro sem resultado, a mensagem fala do filtro (medição e alerta contam); sem filtro, o botão de criar;
 *  - PRJ-05: um total só, busca e dois rápidos na barra, o resto em "Mais filtros"; "Em andamento" diz o que junta;
 *  - PRJ-07, PRJ-08, PRJ-11 e PRJ-12: os textos e a cor de Cancelado.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

/** Promessa que o teste resolve quando quiser: mostra quem começou antes de quem terminar */
function adiada<T>() {
  let resolver!: (v: T) => void;
  const promessa = new Promise<T>((r) => { resolver = r; });
  return { promessa, resolver };
}

const h = vi.hoisted(() => ({ chamadas: [] as string[], args: {} as Record<string, unknown> }));
const marca = <T>(nome: string, v: T) => { h.chamadas.push(nome); return v; };

vi.mock("@/lib/prisma", () => ({
  prisma: {
    usuario: { findMany: vi.fn(async () => marca("usuarios", [{ id: "u1", nome: "Gabriela (fictícia)" }])) },
    projeto: {
      count: vi.fn(async () => marca("count", 0)),
      // A faixa lê só os ids das obras com alerta; a página lê a obra
      findMany: vi.fn(async (a: { select?: Record<string, unknown> }) => marca(Object.keys(a.select ?? {}).join() === "id" ? "faixa" : "projetos", [])),
    },
    projetoPendencia: { groupBy: vi.fn(async () => []) },
    projetoOs: { findMany: vi.fn(async (a: unknown) => { h.args.projetoOs = a; return []; }) },
    ordemServico: { findMany: vi.fn(async () => []) },
  },
}));
vi.mock("@/lib/modulos/pagina", () => ({
  exigirModuloNaPagina: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: {} } })),
}));
vi.mock("@/lib/projetos/medicao-pendencias-server", () => ({
  pendenciasDasMedicoes: vi.fn(async () => marca("medicoes", { aEmitir: ["p1"], aguardando: [{ projetoId: "p2", dias: 3 }] })),
}));
vi.mock("@/lib/projetos/alertas-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/projetos/alertas-server")>()),
  alertasDasObras: vi.fn(async (_e: string, o: { medicoes?: Promise<unknown> }) => {
    h.args.alertas = o;
    return marca("alertas", new Map([["p1", [{ tipo: "ATRASADA", detalhe: "2 dias" }]], ["p2", [{ tipo: "MEDICAO_AGUARDANDO", detalhe: "3 dias" }]]]));
  }),
}));
vi.mock("@/lib/projetos/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/projetos/servidor")>()),
  avancoDosProjetos: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/projetos/medicao-financeiro-server", () => ({ financeiroDasObras: vi.fn(async () => new Map()) }));
vi.mock("@/lib/projetos/custo-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/projetos/custo-server")>()),
  podeVerCustoDaObra: vi.fn(() => true),
}));

afterEach(() => { h.chamadas.length = 0; vi.clearAllMocks(); });

describe("PRJ-01: a lista de obras", () => {
  it("com o filtro de medição e 'Com alerta', as pendências de medição são lidas uma vez e reaproveitadas pelos alertas", async () => {
    const { default: ProjetosPage } = await import("@/app/(dashboard)/projetos/page");
    await ProjetosPage({ searchParams: Promise.resolve({ medicao: "emitir", alerta: "1" }) });
    expect(h.chamadas.filter((c) => c === "medicoes")).toHaveLength(1);
    expect(h.chamadas.filter((c) => c === "alertas")).toHaveLength(1);
    expect(h.args.alertas).toMatchObject({ verCusto: true, medicoes: expect.any(Promise) });
    // a página pedida e a contagem saem juntas (sem ler de novo: a página 1 é válida)
    expect(h.chamadas.filter((c) => c === "projetos")).toHaveLength(1);
    // os números da faixa acompanham a pesquisa: uma leitura curta, só dos ids
    expect(h.chamadas.filter((c) => c === "faixa")).toHaveLength(1);
  });

  it("sem filtro, os alertas saem junto da contagem e da página (e sem ler as medições à parte)", async () => {
    const { default: ProjetosPage } = await import("@/app/(dashboard)/projetos/page");
    await ProjetosPage({ searchParams: Promise.resolve({}) });
    expect(h.chamadas).not.toContain("medicoes"); // o alertasDasObras (aqui simulado) é quem lê
    expect(h.args.alertas).toMatchObject({ medicoes: undefined });
    const i = (n: string) => h.chamadas.indexOf(n);
    // count, página e alertas pedidos na mesma rodada: nenhum espera o outro
    expect(Math.max(i("count"), i("projetos"), i("alertas")) - Math.min(i("count"), i("projetos"), i("alertas"))).toBeLessThanOrEqual(2);
  });

  it("o código: uma leitura de medições, um total só, a barra nova", () => {
    const pagina = fonte("app/(dashboard)/projetos/page.tsx");
    expect(pagina.match(/pendenciasDasMedicoes\(/g)).toHaveLength(1);
    expect(pagina).not.toContain("data-total>");
    expect(pagina).toContain("<TopoListaObras");
    expect(pagina).toContain("<ContadoresObras");
    expect(pagina).not.toMatch(/FiltroCheckUrl|FiltroSelectUrl/);
  });
});

describe("V-01: os alertas", () => {
  it("as pendências de medição recebidas de quem chama não são lidas de novo", async () => {
    vi.doUnmock("@/lib/projetos/alertas-server");
    vi.resetModules();
    vi.doMock("@/lib/projetos/materiais-server", () => ({ faltasDaSemanaDasObras: vi.fn(async () => new Map()) }));
    vi.doMock("@/lib/projetos/orcado-realizado-server", () => ({ obrasComCustoAcima: vi.fn(async () => []) }));
    const { alertasDasObras } = await import("@/lib/projetos/alertas-server");
    const { pendenciasDasMedicoes } = await import("@/lib/projetos/medicao-pendencias-server");
    const m = await alertasDasObras("e1", { verCusto: false, medicoes: Promise.resolve({ aEmitir: ["p9"], aguardando: [] }) as never });
    expect(pendenciasDasMedicoes).not.toHaveBeenCalled();
    expect(m.get("p9")).toEqual([{ tipo: "MEDICAO_EMITIR", detalhe: null }]);
    await alertasDasObras("e1", { verCusto: false });
    expect(pendenciasDasMedicoes).toHaveBeenCalledTimes(1);
  });

  it("a falta de material: uma chamada para todas as obras, não uma por obra", () => {
    const a = fonte("lib/projetos/alertas-server.ts");
    expect(a).toContain("faltasDaSemanaDasObras(empresaId, comMaterial.map((o) => o.id), agora)");
    expect(a).not.toContain("materiaisDaObra(");
  });
});

describe("PRJ-02: o detalhe da obra", () => {
  it("as dez cargas saem antes de qualquer uma responder", async () => {
    vi.resetModules();
    const cargas = ["resultado", "os", "financeiro", "temMaterial", "custos", "osSemMaterial", "semBaixa", "notas", "sugestao", "antigas"] as const;
    const adiadas = Object.fromEntries(cargas.map((c) => [c, adiada<unknown>()])) as Record<(typeof cargas)[number], ReturnType<typeof adiada<unknown>>>;
    const pede = (c: (typeof cargas)[number]) => vi.fn(() => { h.chamadas.push(c); return adiadas[c].promessa; });
    vi.doMock("@/lib/projetos/servidor", () => ({
      carregarProjeto: vi.fn(async () => ({ id: "p1", ativo: true, situacao: "EM_EXECUCAO", planoRecebimento: "MEDICAO" })), opcoesDoProjeto: vi.fn(async () => ({})),
    }));
    vi.doMock("@/lib/projetos/os-server", () => ({ osDaObra: pede("os") }));
    vi.doMock("@/lib/projetos/custo-server", () => ({ podeVerCustoDaObra: () => true, podeVerOrigemMaoDeObra: () => false, resultadoDaObra: pede("resultado") }));
    vi.doMock("@/lib/projetos/orcado-realizado-server", () => ({ contarNotasSemObra: pede("notas"), orcadoRealizadoDasObras: pede("custos"), osConcluidasSemMaterial: pede("osSemMaterial"), materialSemBaixa: pede("semBaixa") }));
    vi.doMock("@/lib/projetos/medicao-financeiro-server", () => ({ financeiroDasObras: pede("financeiro") }));
    vi.doMock("@/lib/projetos/materiais-server", () => ({ obraTemMaterial: pede("temMaterial") }));
    vi.doMock("@/lib/projetos/sugestao-server", () => ({ sugestaoDaObra: pede("sugestao") }));
    vi.doMock("@/lib/projetos/medicao-antiga-server", () => ({ medicoesAntigasDaObra: pede("antigas") }));
    // O quadro "Hoje na obra" sai na mesma rodada
    const hoje = vi.fn(async () => ({ visitas: [], materiais: null, impedimentos: [] }));
    vi.doMock("@/lib/projetos/hoje-na-obra-server", () => ({ hojeNaObra: hoje }));
    vi.doMock("@/components/projetos/projeto-tela", () => ({ ProjetoTela: () => null }));
    const { default: ProjetoPage } = await import("@/app/(dashboard)/projetos/[id]/page");
    const pronto = ProjetoPage({ params: Promise.resolve({ id: "p1" }), searchParams: Promise.resolve({}) });
    await new Promise((r) => setTimeout(r, 5));
    expect([...h.chamadas].sort()).toEqual([...cargas].sort());
    expect(hoje).toHaveBeenCalledTimes(1);
    adiadas.resultado.resolver(null); adiadas.os.resolver([]); adiadas.financeiro.resolver(new Map([["p1", { medido: 10 }]]));
    adiadas.temMaterial.resolver(false); adiadas.custos.resolver(new Map([["p1", { custo: null, comparacao: { acima: [] } }]]));
    adiadas.osSemMaterial.resolver([]); adiadas.semBaixa.resolver({ produtos: 0, os: [] }); adiadas.notas.resolver(3); adiadas.sugestao.resolver(null); adiadas.antigas.resolver([]);
    const el = await pronto as { props: { children: { props: Record<string, unknown> } } };
    expect(el.props.children.props).toMatchObject({ medicoes: { medido: 10 }, avisosCusto: { osSemMaterial: [], notasSemObra: 3, acima: [] } });
    vi.doUnmock("@/lib/projetos/servidor"); vi.doUnmock("@/lib/projetos/os-server"); vi.doUnmock("@/lib/projetos/custo-server");
    vi.doUnmock("@/lib/projetos/orcado-realizado-server"); vi.doUnmock("@/lib/projetos/medicao-financeiro-server"); vi.doUnmock("@/lib/projetos/materiais-server");
    vi.doUnmock("@/lib/projetos/hoje-na-obra-server"); vi.doUnmock("@/lib/projetos/sugestao-server"); vi.doUnmock("@/lib/projetos/medicao-antiga-server"); vi.doUnmock("@/components/projetos/projeto-tela");
  });
});

describe("PRJ-03: a aba OS da obra com teto", () => {
  it("as mais recentes, até o teto; a tela avisa quando chega nele", async () => {
    vi.resetModules();
    const { osDaObra } = await import("@/lib/projetos/os-server");
    const { LIMITE_OS_DA_OBRA } = await import("@/lib/projetos/regras");
    await osDaObra("e1", "p1");
    expect(h.args.projetoOs).toMatchObject({ orderBy: { ordemServico: { criadoEm: "desc" } }, take: LIMITE_OS_DA_OBRA });
    expect(LIMITE_OS_DA_OBRA).toBe(500);
    const aba = fonte("components/projetos/projeto-os.tsx");
    expect(aba).toContain("os.length >= LIMITE_OS_DA_OBRA");
    const aviso = aba.match(/data-os-limite>\{`([^`]+)`\}/)![1].replace("${LIMITE_OS_DA_OBRA}", "500");
    expect(aviso.length).toBeLessThan(110);
  });
});

describe("PRJ-04 e PRJ-05: o vazio e a barra", () => {
  it("medição e alerta contam como filtro; inativos não; sem filtro, a mensagem de cadastro", async () => {
    const { filtrouProjetos, lerFiltrosProjetos } = await import("@/lib/projetos/regras");
    const sem = lerFiltrosProjetos({});
    expect(filtrouProjetos(sem, true)).toBe(true);
    expect(filtrouProjetos(lerFiltrosProjetos({ inativos: "1" }))).toBe(false);
    expect(filtrouProjetos(lerFiltrosProjetos({ atrasadas: "1" }))).toBe(true);
    expect(fonte("app/(dashboard)/projetos/page.tsx")).toContain("<PrimeiraVez frase=\"Nenhuma obra cadastrada.\" acao={podeCriar && <NovoProjetoBotao");
  });

  it("dois rápidos com contagem (Atrasadas, Com alerta) na barra da tabela e o resto no painel Filtros", () => {
    const barra = fonte("components/projetos/projetos-barra.tsx");
    expect([...barra.matchAll(/param: "(\w+)", valor: "1"/g)].map((m) => m[1])).toEqual(["atrasadas", "alerta"]);
    expect([...barra.matchAll(/\{ id: "(\w+)", label:|id: "(\w+)", label: "/g)].map((m) => m[1] ?? m[2])).toEqual(["situacao", "responsavel", "periodo", "medicao", "inativos"]);
    for (const dica of [...barra.matchAll(/dica: "([^"]+)"/g)].map((m) => m[1])) expect(dica.length).toBeLessThan(110);
  });

  it("'Em andamento' diz o que junta (não se confunde com 'Em execução')", async () => {
    const { ROTULO_EM_ANDAMENTO, LABEL_SITUACAO } = await import("@/lib/projetos/regras");
    expect(ROTULO_EM_ANDAMENTO).toBe("Em andamento (aprovada, em execução ou pausada)");
    expect(Object.values(LABEL_SITUACAO)).not.toContain(ROTULO_EM_ANDAMENTO);
  });
});

describe("PRJ-07, PRJ-08, PRJ-11 e PRJ-12: textos e cor", () => {
  it("PRJ-12: Cancelado sai do vermelho de atraso", async () => {
    const { TOM_SITUACAO } = await import("@/lib/projetos/regras");
    expect(TOM_SITUACAO.CANCELADO).toBe("previsto");
    expect(Object.values(TOM_SITUACAO)).not.toContain("atrasado");
  });

  it("PRJ-11: Adicionar e Remover no lugar de Ligar e Desligar; sem '(s)'", () => {
    const aba = fonte("components/projetos/projeto-os.tsx");
    expect(aba).toContain(">Adicionar OS existente</ItemMenu>");
    expect(aba).toContain('confirmarTexto: "Remover"');
    expect(aba).not.toMatch(/Ligar OS avulsa|"Desligar"|Desligar da obra|>Ligar</);
    expect(aba).not.toMatch(/\w\(s\)/);
    expect(fonte("lib/projetos/os-server.ts")).not.toMatch(/\w\(s\)/);
  });

  it("PRJ-11: o botão de fechar é Cancelar, ou Voltar quando a ação do próprio modal cancela algo", () => {
    const aba = fonte("components/projetos/projeto-os.tsx");
    expect(aba).not.toContain("Manter na agenda");
    expect(aba).toContain('{nada ? "Fechar" : "Voltar"}');
    expect(fonte("components/projetos/projeto-entrega.tsx")).not.toContain(">Voltar</Button>");
  });

  it("PRJ-08: a OS é escolhida numa busca, sem campo de número", () => {
    const aba = fonte("components/projetos/projeto-os.tsx");
    expect(aba).toContain("/os/candidatas");
    expect(aba).toContain("<BuscaSelect");
    expect(aba).not.toContain("data-campo-numero-os");
  });

  it("PRJ-07: o Resumo fala de cadastro, não de pendências", () => {
    expect(fonte("components/projetos/projeto-tela.tsx")).toContain(">Cadastro a completar</h2>");
  });
});
