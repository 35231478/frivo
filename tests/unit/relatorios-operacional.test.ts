/**
 * RELATÓRIOS DO OPERACIONAL: a página do servidor renderizada (a leitura do banco é a de relatorios-operacional-pg):
 *  - as abas e os botões do Field; todo número com dado é um link para a lista dele, com os filtros da tela;
 *  - Exportar e abrir a OS só com a permissão; o técnico sem o filtro Colaborador; sem Relatórios › Visualizar, a porta;
 *  - as regras puras: os pontos do gráfico, os textos, o endereço da lista e o eixo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import { hrefAba, hrefExportar, hrefLista, lerAba, textoHorasMin, textoMedia } from "@/lib/relatorios-operacional/abas";
import { relatorioTabela, secoesAtividades, secoesColaboradores, textoPonto, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";
import { eixoContagem } from "@/components/relatorios-operacional/grafico-pontos";

const est = vi.hoisted(() => ({ user: null as any, qs: "" }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: est.user })) }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => ({ user: est.user })) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/relatorios", useSearchParams: () => new URLSearchParams(est.qs),
}));
vi.mock("@/lib/relatorios-operacional/opcoes-server", () => ({
  opcoesDoRelatorio: vi.fn(async () => ({ clientes: [{ value: "c1", label: "Hospital Fictício" }], colaboradores: [{ value: "t1", label: "Marta Fictícia" }], tipos: [{ value: "prev", label: "Preventiva" }] })),
  nomesDoRelatorio: vi.fn(async () => ({ cliente: null, colaborador: null, tipo: null, listaColab: "Marta Fictícia", listaTipo: null })),
}));

const PAINEL = {
  cartoes: { pendentes: 2, agendadas: 5, deslocamento: 1, andamento: 2, pausadas: 0, impedidas: 1, concluidas: 1234, canceladas: 3 },
  porTipo: [{ id: "prev", nome: "Preventiva", quantas: 9 }, { id: "sem", nome: "Sem tipo", quantas: 3 }],
  concluidas: { porMes: false, pontos: [{ chave: "2026-12-22", valor: 4 }, { chave: "2026-12-23", valor: 0 }] },
  media: { porMes: false, pontos: [{ chave: "2026-12-22", valor: 4.5 }, { chave: "2026-12-23", valor: null }] },
  mediaGeral: 4.5, avaliacoes: 2,
};
const AVALIACAO = { osId: "o1", numero: "OS-0001", cliente: "Hospital Fictício", nota: 5, comentario: "Atendimento rápido.", confirmadoEm: new Date("2026-12-22T15:00:00Z"), colaboradores: ["Marta Fictícia"] };
const LINHA = { id: "t1", nome: "Marta Fictícia", foto: null, media: 4.5, avaliacoes: 2, atividades: 12, horas: 58.55 };
const ZERADA = { id: "t2", nome: "Carlos Fictício", foto: null, media: null, avaliacoes: 0, atividades: 1, horas: 0 };
vi.mock("@/lib/relatorios-operacional/servidor", () => ({
  painelAtividades: vi.fn(async () => PAINEL),
  painelAvaliacoes: vi.fn(async () => ({ total: 2, media: 4.5, porNota: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 }, serie: PAINEL.media, melhores: [AVALIACAO], piores: [AVALIACAO] })),
  painelColaboradores: vi.fn(async () => ({ linhas: [LINHA, ZERADA], melhorAvaliado: LINHA, maisAtividades: LINHA, maisTempo: LINHA })),
  listaDoNumero: vi.fn(async () => ({
    tipo: "atividades", total: 1, pagina: 1, horas: 1.5,
    linhas: [{ id: "a1", osId: "o1", numero: "OS-0001", cliente: "Hospital Fictício", local: null, titulo: "Visita", tipo: "Preventiva", colaboradores: ["Marta Fictícia"], situacao: "CONCLUIDA", quando: new Date("2026-12-22T15:00:00Z"), semHora: false, horas: 1.5 }],
  })),
}));

const pagina = async (qs = "") => {
  est.qs = qs;
  const { default: Pagina } = await import("@/app/(dashboard)/relatorios/page");
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }));
};
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const pedaco = (html: string, de: string, ate?: string) => { const i = html.indexOf(de); expect(i, de).toBeGreaterThan(-1); const j = ate ? html.indexOf(ate, i + 1) : -1; return html.slice(i, j < 0 ? undefined : j); };

beforeEach(() => { est.user = { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null }; });

describe("Relatórios do Operacional: a página", () => {
  it("as abas na ordem do Field, os botões e o período aberto nos últimos 7 dias", async () => {
    const html = await pagina();
    const abas = pedaco(html, "data-faixa-abas", "data-barra-periodo");
    expect(texto(abas.slice(abas.indexOf(">") + 1)).trim()).toMatch(/^Atividades Avaliações Colaboradores Prazos/);
    expect(links(abas)).toContain("/ordens/cumprimento?voltar=operacional");
    for (const b of ['data-exportar="pdf"', 'data-exportar="xlsx"', "data-atualizar"]) expect(html).toContain(b);
    expect(texto(html)).toContain("Últimos 7 dias");
  });

  it("os 8 cartões, na ordem, cada um abrindo a lista dele com os filtros da tela", async () => {
    const html = await pagina("clienteId=c1&periodo=30d");
    const cartoes = [...html.matchAll(/data-cartao="(\w+)"/g)].map((m) => m[1]);
    expect(cartoes).toEqual(["pendentes", "agendadas", "deslocamento", "andamento", "pausadas", "impedidas", "concluidas", "canceladas"]);
    for (const c of cartoes) {
      const href = links(pedaco(html, `data-cartao="${c}"`))[0];
      const p = new URLSearchParams(href.split("?")[1]);
      expect([p.get("lista"), p.get("clienteId"), p.get("periodo")], c).toEqual([c, "c1", "30d"]);
    }
    expect(texto(pedaco(html, 'data-cartao="concluidas"', "data-cartao=\"canceladas\""))).toContain("1.234");
  });

  it("os pontos com dado e os tipos também abrem a lista; o ponto zerado não é link", async () => {
    const html = await pagina();
    const l = links(html);
    expect(l.some((h) => h.includes("lista=concluidas") && h.includes("em=2026-12-22"))).toBe(true);
    expect(l.some((h) => h.includes("lista=avaliacoes") && h.includes("em=2026-12-22"))).toBe(true);
    expect(l.some((h) => h.includes("em=2026-12-23"))).toBe(false);
    expect(l.some((h) => h.includes("lista=periodo") && h.includes("tipo=prev"))).toBe(true);
    expect(l.some((h) => h.includes("lista=periodo") && h.includes("tipo=sem"))).toBe(true);
  });

  it("Avaliações: a média, as barras de 5 a 1 (a sem nota não é link) e as avaliações com a OS", async () => {
    const html = await pagina("aba=avaliacoes");
    expect([...html.matchAll(/data-item="(\d)"/g)].map((m) => m[1])).toEqual(["5", "4", "3", "2", "1"]);
    const l = links(html);
    expect(l.some((h) => h.includes("nota=5"))).toBe(true);
    expect(l.some((h) => h.includes("nota=1"))).toBe(false);
    expect(l).toContain("/ordens/o1");
    expect(texto(html)).toContain("4,50");
  });

  it("Colaboradores: os três destaques e a tabela; média, avaliações, atividades e tempo abrem a lista de cada um", async () => {
    const html = await pagina("aba=colaboradores");
    const t = texto(html);
    for (const x of ["Melhor avaliado", "Mais atividades concluídas", "Mais tempo em atividades", "58h 33min"]) expect(t).toContain(x);
    const l = links(html).filter((h) => h.includes("colab=t1"));
    expect(l.some((h) => h.includes("lista=avaliacoes"))).toBe(true);
    expect(l.some((h) => h.includes("lista=concluidas"))).toBe(true);
    expect(links(html).some((h) => h.includes("colab=t2") && h.includes("lista=avaliacoes"))).toBe(false);
  });

  it("a lista do número: o total, a volta para a aba com os filtros e a OS; sem OS › Visualizar, as linhas não são link", async () => {
    const html = await pagina("aba=colaboradores&lista=concluidas&colab=t1&clienteId=c1");
    expect(texto(html)).toContain("Atividades concluídas · Marta Fictícia");
    expect(html).toContain('data-total="1"');
    expect(texto(html)).toContain("1 atividade · 1h 30min");
    expect(links(html)).toContain("/ordens/o1");
    const volta = new URLSearchParams(links(pedaco(html, "data-lista-numero"))[0].split("?")[1]);
    expect([volta.get("aba"), volta.get("clienteId"), volta.get("lista"), volta.get("colab")]).toEqual(["colaboradores", "c1", null, null]);
    est.user = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"] }) };
    const sem = await pagina("lista=concluidas");
    expect(sem).not.toContain('href="/ordens/o1"');
    expect(sem).not.toContain("data-exportar");
  });

  it("o técnico não escolhe colaborador; sem Relatórios › Visualizar, a página não abre", async () => {
    expect(texto(await pagina("tecnicoId=t1"))).toContain("Colaborador: Marta Fictícia");
    est.user = { ...est.user, role: "OPERADOR", tecnicoId: "t1", permissoes: { ...PRESETS.TECNICO, relatorios: { visualizar: true } } };
    expect(texto(await pagina("tecnicoId=t1"))).not.toContain("Colaborador: Marta Fictícia");
    est.user = { ...est.user, permissoes: montarPermissoes({ ordens: ["visualizar"] }) };
    await expect(pagina()).rejects.toThrow("redirect /sem-permissao");
  });
});

describe("Relatórios do Operacional: as regras puras", () => {
  it("a aba e os endereços: a troca de aba leva os filtros e larga a lista; o Exportar leva a lista", () => {
    expect(["avaliacoes", "qualquer", undefined].map(lerAba)).toEqual(["avaliacoes", "atividades", "atividades"]);
    const sp = { periodo: "mes", clienteId: "c1", lista: "concluidas", em: "2026-12-01", pagina: "3" };
    const p = (h: string) => Object.fromEntries(new URLSearchParams(h.split("?")[1] ?? ""));
    expect(p(hrefAba("avaliacoes", sp))).toEqual({ aba: "avaliacoes", periodo: "mes", clienteId: "c1" });
    expect(p(hrefLista("atividades", sp, { lista: "avaliacoes" }))).toMatchObject({ lista: "avaliacoes", clienteId: "c1", periodo: "mes" });
    expect(p(hrefLista("atividades", sp, { lista: "avaliacoes" }))).not.toHaveProperty("em");
    expect(p(hrefExportar("atividades", sp, "xlsx"))).toMatchObject({ formato: "xlsx", lista: "concluidas", em: "2026-12-01", clienteId: "c1" });
  });

  it("os textos: horas, média, ponto e o nome da lista", () => {
    expect([58.55, 0, 0.999, 2].map(textoHorasMin)).toEqual(["58h 33min", "0min", "1h 0min", "2h 0min"]);
    expect([textoMedia(4.6667), textoMedia(null)]).toEqual(["4,67", "—"]);
    expect([textoPonto("2026-12-20"), textoPonto("2026-12")]).toEqual(["20/12/2026", "dez/2026"]);
    expect(tituloDaLista({ lista: "avaliacoes", em: null, nota: 5, colab: null, tipo: null }, {})).toBe("Avaliações · Nota 5");
    expect(tituloDaLista({ lista: "periodo", em: null, nota: null, colab: null, tipo: "prev" }, { tipo: "Preventiva" })).toBe("Atividades do período · Preventiva");
  });

  it("o eixo de contagem só tem marca inteira", () => {
    for (const m of [0, 1, 2, 3, 4, 5, 7, 11, 60, 999]) {
      const { topo, marcas } = eixoContagem(m);
      expect(marcas.every(Number.isInteger), String(m)).toBe(true);
      expect(topo).toBeGreaterThanOrEqual(m);
      expect(marcas.length).toBeGreaterThan(1);
    }
  });

  it("a planilha: a distribuição fecha no total e a tabela leva o tempo em horas e em texto", () => {
    const tipos = secoesAtividades(PAINEL as any).find((s) => s.titulo === "Por tipo de OS")!;
    expect(tipos.linhas.map((l) => l.celulas)).toEqual([["Preventiva", 9, 75], ["Sem tipo", 3, 25], ["Total", 12, 100]]);
    expect(secoesColaboradores({ linhas: [LINHA] } as any)[0].linhas[0].celulas).toEqual(["Marta Fictícia", 4.5, 2, 12, "58h 33min", 58.55]);
    expect(relatorioTabela("avaliacoes", null, [], [], "2026-12-23")).toMatchObject({ titulo: "Relatório de avaliações", arquivo: "relatorio-avaliacoes-2026-12-23" });
  });
});
