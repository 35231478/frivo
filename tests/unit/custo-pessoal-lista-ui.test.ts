/**
 * Custo de pessoal — a lista "Por colaborador" (anotação do dono, 30/11), a página do servidor renderizada de verdade:
 *  - as linhas numeradas (1, 2, 3…) na tabela e nos cartões do celular; o total de colaboradores na faixa da tabela;
 *  - a caixa de busca no padrão das listas (ListaUrl + BuscaSimplesUrl, parâmetro ?q=): por nome, função ou equipe, sem
 *    diferença de acento; a numeração e a contagem ("2 de 3 colaboradores") são da lista filtrada; os indicadores, da
 *    empresa inteira; a busca sem resultado diz isso;
 *  - a coluna "Lançamentos do mês" com o atalho (saldo do mês ou "Lançar");
 *  - as regras puras da busca e da contagem (lib/folha/lista) e dos lançamentos (lib/folha/lancamentos).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { calcularCusto } from "@/lib/folha/calculo";
import { contagemColaboradores, filtrarFolha } from "@/lib/folha/lista";
import {
  comLancamentos, erroDaData, fimDaCompetencia, lancamentoSchema, saldoDosLancamentos, somarLancamentos, valorDoLancamento, valorHoraExtraSugerido, valorHoraNormal,
} from "@/lib/folha/lancamentos";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "uA", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } })) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/financeiro/custo-pessoal", useSearchParams: () => new URLSearchParams(),
}));

const custo = (salario: number) => calcularCusto({ regime: "CLT", salario, horasMes: 220 } as any, [{ nome: "INSS", percentual: 20 }]);
const LINHAS = [
  { id: "t1", nome: "Ângela Moreira", tipo: "TECNICO_CAMPO", funcao: "Técnica de refrigeração", equipe: "Equipe Norte", regime: "CLT", modelo: null, semDados: false, admitidoNoMes: false, lancamentos: { horasExtras: 218.3, bonus: 300, descontos: 50, quantidade: 3 }, custo: custo(3200) },
  { id: "t2", nome: "Bruno Lima", tipo: "ADMINISTRATIVO", funcao: "Auxiliar administrativo", equipe: null, regime: "CLT", modelo: null, semDados: false, admitidoNoMes: false, lancamentos: { horasExtras: 0, bonus: 0, descontos: 0, quantidade: 0 }, custo: custo(2000) },
  { id: "t3", nome: "Carla Souza", tipo: "TECNICO_CAMPO", funcao: "Técnica de refrigeração", equipe: "Equipe Sul", regime: "CLT", modelo: null, semDados: false, admitidoNoMes: false, lancamentos: { horasExtras: 0, bonus: 0, descontos: 0, quantidade: 0 }, custo: custo(2500) },
];
vi.mock("@/lib/folha/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/folha/server")>()),
  folhaAtual: vi.fn(async () => ({ linhas: LINHAS, modelos: [] })),
  evolucao: vi.fn(async () => []),
}));

const pagina = async (q?: string) => {
  const { default: Pagina } = await import("@/app/(dashboard)/financeiro/custo-pessoal/page");
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(q === undefined ? {} : { q }) }));
};
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const numeros = (html: string, onde: "tabela" | "cartoes") => {
  const trecho = onde === "tabela" ? html.slice(html.indexOf("data-tabela-custo-pessoal")) : html.slice(html.indexOf("data-cartoes"), html.indexOf("data-tabela-custo-pessoal"));
  return [...trecho.matchAll(/data-numero-linha="?[^>]*>(\d+)\.?</g)].map((m) => Number(m[1]));
};

describe("a lista Por colaborador (página real)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("linhas numeradas 1, 2, 3 na tabela e nos cartões; o total de colaboradores na faixa; a coluna dos lançamentos", async () => {
    const html = await pagina();
    expect(numeros(html, "tabela")).toEqual([1, 2, 3]);
    expect(numeros(html, "cartoes")).toEqual([1, 2, 3]);
    expect(texto(html.slice(html.indexOf("data-total-colaboradores="), html.indexOf("data-total-colaboradores=") + 120))).toContain("3 colaboradores");
    expect(html).toContain('placeholder="Colaborador, função ou equipe"');
    // o atalho: o saldo do mês de quem tem lançamento; "Lançar" de quem não tem
    expect(texto(html)).toContain("+ R$ 468,30");
    expect(html).toMatch(/data-abrir-lancamentos="t2"[^>]*>[\s\S]*?Lançar/);
  });

  it("valor zerado sai R$ 0,00, como nos outros relatórios, sem travessão (diferenças do Conta Azul, linha 118)", async () => {
    const linha = (await pagina()).match(/<tr[^>]*data-linha="t2"[\s\S]*?<\/tr>/)![0];
    expect(texto(linha)).toContain("R$ 0,00");
    expect(texto(linha)).not.toContain("—");
  });

  it("D-42: demitido no mês aparece marcado na tabela e no cartão do celular", async () => {
    const { folhaAtual } = await import("@/lib/folha/server");
    vi.mocked(folhaAtual).mockResolvedValueOnce({ linhas: LINHAS.map((l) => ({ ...l, demitidoNoMes: l.id === "t2" })), modelos: [] } as any);
    expect([...(await pagina()).matchAll(/demitido neste mês/g)]).toHaveLength(2);
  });

  it("a busca (sem acento, por nome, função ou equipe) filtra a lista e renumera; a contagem diz \"N de 3\"; sem resultado, avisa", async () => {
    let html = await pagina("angela");
    expect(numeros(html, "tabela")).toEqual([1]);
    expect(html).toContain('data-linha="t1"');
    expect(html).not.toContain('data-linha="t2"');
    expect(texto(html)).toContain("1 de 3 colaboradores");
    // os indicadores continuam da empresa inteira (os 3)
    expect(texto(html)).toContain("3 colaboradores com dados");

    html = await pagina("tecnica refrigeracao");
    expect(numeros(html, "tabela")).toEqual([1, 2]);
    expect(html).toContain('data-linha="t3"');
    expect(texto(html)).toContain("2 de 3 colaboradores");

    html = await pagina("equipe sul");
    expect(html).toContain('data-linha="t3"');
    expect(numeros(html, "tabela")).toEqual([1]);

    html = await pagina("ninguém");
    expect(texto(html)).toContain("Nenhum resultado para “ninguém”.");
    expect(html).not.toContain("data-tabela-custo-pessoal");
  });

  it("FIN-101/104: mês sem ninguém com dados é um vazio só, com as duas saídas; 'Fechar mês' desligado", async () => {
    const { folhaAtual } = await import("@/lib/folha/server");
    const semDados = LINHAS.map((l) => ({ ...l, semDados: true }));
    vi.mocked(folhaAtual).mockResolvedValueOnce({ linhas: semDados, modelos: [] } as any);
    const html = await pagina();
    expect(html).toContain("data-vazio-custo");
    expect(texto(html)).toContain("Nenhum colaborador com salário ou dados de folha.");
    // "Preencher salários" leva direto ao primeiro pendente; "Importar planilha" à importação
    const link = (acao: string) => html.match(new RegExp(`<a[^>]*data-acao="${acao}"[^>]*>`))?.[0] ?? "";
    expect(link("preencher-salarios")).toContain('href="/financeiro/custo-pessoal/colaborador/t1"');
    expect(link("importar-vazio")).toContain('href="/financeiro/custo-pessoal/importar"');
    // nada da página de zeros: sem indicadores, gráfico nem distribuições
    expect(texto(html)).not.toContain("Folha do mês (com encargos)");
    expect(texto(html)).not.toContain("Por função / cargo");
    // a lista fica: é por ela que se chega a cada colaborador para preencher
    expect(html).toContain("data-tabela-custo-pessoal");
    expect(html).toContain('data-linha="t3"');
    expect(html).toMatch(/data-acao="fechar-mes"[^>]*disabled=""|disabled=""[^>]*data-acao="fechar-mes"/);
  });
});

describe("regras puras", () => {
  it("busca e contagem", () => {
    expect(filtrarFolha(LINHAS, "").map((l) => l.id)).toEqual(["t1", "t2", "t3"]);
    expect(filtrarFolha(LINHAS, "  BRUNO  ").map((l) => l.id)).toEqual(["t2"]);
    expect(filtrarFolha(LINHAS, "norte angela").map((l) => l.id)).toEqual(["t1"]);
    expect(contagemColaboradores(3, 3)).toBe("3 colaboradores");
    expect(contagemColaboradores(1, 1)).toBe("1 colaborador");
    expect(contagemColaboradores(2, 12)).toBe("2 de 12 colaboradores");
  });

  it("lançamentos: valor por horas com centavos, soma por tipo sem os excluídos, saldo e o encaixe no cálculo", () => {
    expect(valorDoLancamento({ porHoras: true, horas: 7.5, valorHora: 21.83 })).toBe(163.73); // 163,725 → 163,73
    expect(valorDoLancamento({ porHoras: false, valor: 300 })).toBe(300);
    const s = somarLancamentos([
      { tipo: "HORA_EXTRA", valor: 218.3 }, { tipo: "BONUS", valor: 300 }, { tipo: "DESCONTO", valor: 50 },
      { tipo: "DESCONTO", valor: 999, excluidoEm: new Date() },
    ]);
    expect(s).toEqual({ horasExtras: 218.3, bonus: 300, descontos: 50, quantidade: 3 });
    expect(saldoDosLancamentos(s)).toBe(468.3);
    expect(comLancamentos({ horasExtrasValor: 100, descontos: null }, s)).toEqual({ horasExtrasValor: 618.3, descontos: 50 });
    const semNada = { horasExtrasValor: null, descontos: null };
    expect(comLancamentos(semNada, somarLancamentos([]))).toBe(semNada);
    expect(valorHoraNormal({ base: 3200, adicional: 0, horasMes: 220 })).toBe(14.55);
    expect(valorHoraExtraSugerido({ base: 3200, adicional: 0, horasMes: 220 })).toBe(21.83);
    expect(valorHoraExtraSugerido({ base: 0, adicional: 0, horasMes: 0 })).toBe(0);
  });

  it("a data cabe na competência (o fim do mês, inclusive fevereiro); o esquema pede o valor certo para cada jeito", () => {
    expect(fimDaCompetencia("2027-02")).toBe("2027-02-28");
    expect(fimDaCompetencia("2028-02")).toBe("2028-02-29");
    expect(erroDaData("2026-12-31", "2026-12")).toBeNull();
    expect(erroDaData("2026-11-30", "2026-12")).toBeNull();
    expect(erroDaData("2027-01-01", "2026-12")).toMatch(/fim do mês/);
    const campos = (d: unknown) => lancamentoSchema.safeParse(d).error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [];
    expect(campos({ tipo: "BONUS", data: "2026-12-01", porHoras: false, valor: 10 })).toEqual([]);
    expect(campos({ tipo: "BONUS", data: "2026-12-01", porHoras: false })).toEqual(["valor: Informe o valor"]);
    expect(campos({ tipo: "HORA_EXTRA", data: "2026-12-01", porHoras: true, horas: 2 })).toEqual(["valorHora: Informe o valor da hora"]);
    expect(campos({ tipo: "HORA_EXTRA", data: "2026-12-01", porHoras: true, horas: 800, valorHora: 10 })).toEqual(["horas: Horas demais para um mês"]);
    expect(campos({ tipo: "VALE", data: "2026-12-01", valor: 10 })[0]).toMatch(/^tipo: /);
    expect(campos({ tipo: "BONUS", data: "01/12/2026", valor: 10 })).toEqual(["data: Data inválida. Confira o dia, o mês e o ano."]);
    expect(campos({ tipo: "BONUS", data: "2026-12-01", valor: 10, extra: 1 }).length).toBe(1); // .strict(): nada além do formulário
  });
});
