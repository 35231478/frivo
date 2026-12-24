/**
 * Relatório da OS grande (24/12): na tela, o equipamento sem problema vem recolhido com a contagem de itens e fotos; o
 * que tem atenção vem aberto por inteiro. Na impressão, tudo sai aberto.
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type AtividadeParaBlocos, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { createRoot, type Root } from "react-dom/client";
import { AparelhoRecolhivel, FotosRecolhiveis } from "@/components/relatorio/aparelho-recolhivel";
import { conteudoDoBloco } from "@/lib/relatorio-os/bloco-na-tela";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const atividade = (id: string, eqs: { n: number; feito?: boolean; sit?: string; precisa?: string; obs?: string }[], criado = "2026-12-20T11:00:00Z") => ({
  id, titulo: `Visita ${id}`, status: "CONCLUIDA", criadoEm: new Date(criado), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null, respostas: [],
  equipamentos: eqs.map((e) => ({ feito: e.feito ?? true, situacao: e.sit ?? "FUNCIONANDO", necessidade: e.precisa ?? null, observacao: e.obs ?? null, equipamento: eq(e.n) })),
  respostasEquipamento: eqs.flatMap((e) => ["Filtro", "Dreno", "Serpentina", "Gás", "Corrente"].map((label, i) => ({ equipamentoId: `eq${e.n}`, resposta: `resposta ${i + 1}`, campo: { label, tipo: "TEXTO", ordem: i }, formulario: { nome: "Higienização" } }))),
}) as unknown as AtividadeParaBlocos;
const eq = (n: number) => ({ id: `eq${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", modelo: "Eco", numeroSerie: null, patrimonio: null, nome: null, capacidade: null, setor: n > 9 ? "Bloco B" : "Bloco A", localizacao: `Sala ${n}`, tipoEquipamento: null });
const os = (atividades: AtividadeParaBlocos[]) => ({
  numero: "OS-5000", status: "CONCLUIDA", descricao: "Higienização", observacoes: null, criadoEm: new Date("2026-12-20T11:00:00Z"), dataInicio: null, dataConclusao: new Date("2026-12-20T18:00:00Z"), previsaoConclusao: null,
  empresa: { nome: "Polar", nomeFantasia: null, cnpj: "11222333000181", email: null, telefone: null, logo: null },
  cliente: { nome: "Colégio Horizonte Azul", nomeFantasia: null, cpfCnpj: "11444777000161" }, unidade: null,
  contrato: null, equipamento: null, atividades, itensOrcamento: [],
}) as unknown as OsParaRelatorio;
const grande = () => os([atividade("1", [
  ...Array.from({ length: 16 }, (_, i) => ({ n: i + 1 })),
  { n: 17, sit: "COM_RESTRICAO", precisa: "Troca da borracha", obs: "Dreno com pouca queda." }, { n: 18, sit: "PARADO", precisa: "Troca do compressor", obs: "Compressor não parte." }, { n: 19, feito: false },
])]);
const pagina = (o: OsParaRelatorio, recolher: boolean) => renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: montarRelatorioOs(o, null), config: CONFIG_RELATORIO_PADRAO, recolher }));
const n = (h: string, x: string) => h.split(x).length - 1;

describe("equipamento recolhido na tela", () => {
  it("18 equipamentos: os 16 normais recolhidos; atenção e parado inteiros, sem botão; o texto de todos está na página", () => {
    const h = pagina(grande(), true);
    expect(n(h, 'data-aparelho-recolhivel="fechado"')).toBe(16);
    expect(h).not.toContain("data-ver-mais");
    expect(n(h, "resposta 5")).toBe(18);
    expect(n(h, "Ver 5 itens")).toBeGreaterThanOrEqual(16);
    const parado = h.slice(h.indexOf('id="equipamento-eq18"'));
    expect(parado.slice(0, parado.indexOf("resposta 5"))).not.toContain("hidden print:block");
  });

  it("em atenção: o formulário e as observações à vista; só as fotos no botão, com a contagem", () => {
    const o = grande(); const comFotos = montarRelatorioOs(o, null);
    comFotos.secoes[0].equipamentos.forEach((b) => { b.fotos = [1, 2, 3].map((i) => ({ url: `/f/${b.id}-${i}.jpg`, legenda: "" })); });
    const html = (recolher: boolean) => renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: comFotos, config: CONFIG_RELATORIO_PADRAO, recolher }));
    const h = html(true);
    expect(n(h, 'data-fotos-recolhiveis="fechado"')).toBe(2);
    const parado = h.slice(h.indexOf('id="equipamento-eq18"'));
    const [antes, depois] = [parado.slice(0, parado.indexOf("data-fotos-recolhiveis")), parado.slice(parado.indexOf("data-fotos-recolhiveis"))];
    expect(antes).toContain("resposta 5");
    expect(antes).not.toContain("hidden print:block");
    expect(depois).toMatch(/aria-label="Ver 3 fotos: Sala 18"/);
    expect(depois).toMatch(/hidden print:block" data-fotos-conteudo/);
    expect(depois).toContain("/f/eq18-3.jpg");
    expect(html(false)).not.toContain("data-fotos-recolhiveis");
    // OS com um equipamento só: como antes, com as fotos à vista
    const um = montarRelatorioOs(os([atividade("1", [{ n: 1, sit: "PARADO" }])]), null); um.secoes[0].equipamentos[0].fotos = [{ url: "/f/a.jpg", legenda: "" }];
    expect(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: um, config: CONFIG_RELATORIO_PADRAO, recolher: true }))).not.toContain("data-fotos-recolhiveis");
  });

  it("o recolhido sai inteiro no papel: escondido só na tela, e o botão só na tela", () => {
    const h = pagina(grande(), true);
    expect(n(h, "hidden print:block")).toBe(32); // o começo e o resto de cada um dos 16
    expect(h).toMatch(/<button[^>]*data-aparelho-botao[^>]*class="print:hidden|<button[^>]*class="print:hidden[^>]*data-aparelho-botao/);
  });

  it("na página de impressão nada vem recolhido", () => {
    const h = pagina(grande(), false);
    expect(h).not.toContain("data-aparelho-recolhivel");
    expect(h).not.toContain("data-ver-mais");
    expect(n(h, "resposta 5")).toBe(18);
  });

  it("um equipamento: normal com o 'Ver mais' de sempre; em atenção, inteiro", () => {
    const normal = pagina(os([atividade("1", [{ n: 1 }])]), true);
    expect(normal).toContain("data-ver-mais");
    expect(normal).not.toContain("data-aparelho-recolhivel");
    expect(pagina(os([atividade("1", [{ n: 1, sit: "COM_RESTRICAO" }])]), true)).not.toContain("data-ver-mais");
  });

  it("o mesmo equipamento em duas visitas: dois blocos, sem id repetido", () => {
    const h = pagina(os([atividade("1", [{ n: 1 }]), atividade("2", [{ n: 1 }], "2026-12-21T11:00:00Z")]), true);
    const ids = [...h.matchAll(/ id="(equipamento-[^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["equipamento-eq1", "equipamento-eq1-visita-2"]);
  });

  it("a contagem do botão, no singular, no plural e nas três línguas", () => {
    const b = { checklistTipo: [{ atividade: "", itens: [1, 2] }], checklist: [], observacoes: [], fotos: [1] } as never;
    expect(conteudoDoBloco(b, { checklist: true, fotos: true })).toBe("Ver 2 itens e 1 foto");
    expect(conteudoDoBloco(b, { checklist: false, fotos: true }, "en")).toBe("Show 1 photo");
    expect(conteudoDoBloco(b, { checklist: true, fotos: false }, "es")).toBe("Ver 2 ítems");
    expect(conteudoDoBloco(b, { checklist: false, fotos: false })).toBeNull();
  });
});

describe("abrir e recolher", () => {
  let raiz: Root | null = null;
  afterEach(() => { act(() => raiz?.unmount()); document.body.innerHTML = ""; window.location.hash = ""; });
  const montar = () => {
    document.body.innerHTML = '<a id="ir" href="#equipamento-a">Sala A</a><div id="raiz"></div>';
    raiz = createRoot(document.getElementById("raiz")!);
    act(() => raiz!.render(createElement(AparelhoRecolhivel, { ancora: "equipamento-a", cabecalho: "Sala A", inicio: "itens", abrir: "Ver 2 itens", fechar: "Recolher", nome: "Sala A" } as never, "fotos")));
  };
  const estado = () => document.querySelector("[data-aparelho-recolhivel]")!.getAttribute("data-aparelho-recolhivel");
  const botao = () => document.querySelector<HTMLButtonElement>("[data-aparelho-botao]")!;

  it("no botão", () => {
    montar();
    expect([estado(), botao().getAttribute("aria-expanded"), botao().textContent]).toEqual(["fechado", "false", "Ver 2 itens"]);
    act(() => botao().click());
    expect([estado(), botao().getAttribute("aria-expanded"), botao().textContent]).toEqual(["aberto", "true", "Recolher"]);
    act(() => botao().click());
    expect(estado()).toBe("fechado");
  });

  it("as fotos abrem e fecham no botão delas", () => {
    document.body.innerHTML = '<div id="raiz"></div>'; raiz = createRoot(document.getElementById("raiz")!);
    act(() => raiz!.render(createElement(FotosRecolhiveis, { abrir: "Ver 3 fotos", fechar: "Recolher", nome: "Sala A" } as never, "fotos")));
    const b = () => document.querySelector<HTMLButtonElement>("[data-fotos-botao]")!, c = () => document.querySelector("[data-fotos-conteudo]")!.className;
    expect([b().textContent, c()]).toEqual(["Ver 3 fotos", "hidden print:block"]);
    act(() => b().click());
    expect([b().textContent, b().getAttribute("aria-expanded"), c()]).toEqual(["Recolher", "true", ""]);
    act(() => b().click());
    expect(b().textContent).toBe("Ver 3 fotos");
  });

  it("no toque do índice, também na segunda vez", () => {
    montar();
    act(() => document.getElementById("ir")!.click());
    expect(estado()).toBe("aberto");
    act(() => botao().click());
    act(() => document.getElementById("ir")!.click());
    expect(estado()).toBe("aberto");
  });

  it("no endereço que já chega apontando para o equipamento", () => {
    window.location.hash = "#equipamento-a";
    montar();
    expect(estado()).toBe("aberto");
  });
});
