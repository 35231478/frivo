/**
 * LEVA DE CAMPO 05/12 — T3 (17): a UNIDADE EXTERNA (condensadora), sempre opcional. Regras PURAS:
 *  - o que é a unidade externa (tipo do sistema ou nome do tipo da empresa);
 *  - onde a etiqueta lida é gravada (a leitura diz se é de interna ou externa);
 *  - as condensadoras que dá para ligar e as internas ligadas;
 *  - a leitura da etiqueta pede e devolve "unidade" (INTERNA/EXTERNA), sem trocar o modelo configurado;
 *  - a ficha do app e o PMOC mostram a unidade externa.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ia = vi.hoisted(() => ({ chamarClaude: vi.fn() }));
vi.mock("@/lib/ocr-ia", async (orig) => ({ ...(await orig<typeof import("@/lib/ocr-ia")>()), chamarClaude: ia.chamarClaude }));

import {
  colunasDaExterna, condensadorasParaLigar, destinoDaEtiqueta, ehUnidadeExterna, externaDoCadastro, internasLigadas, textoExterna, unidadeExternaSchema,
} from "@/lib/equipamento-externa";
import { CAMPOS_ETIQUETA, LADOS_ETIQUETA, lerEtiqueta } from "@/lib/equipamento-ocr";
import { descricaoComExterna } from "@/lib/pmoc-documento";
import { linhasDaFicha } from "@/lib/tecnico/ficha-equipamento";
import { alternarTodos, detalheNaLista, gruposPorSetor, tituloNaLista } from "@/lib/tecnico/lista-unidade";
import { cadastroEquipamentoSchema, apresentarCadastro } from "@/lib/tecnico/cadastro-equipamento";
import { avisoDoServidor, candidatosPorDados, ehQrFrivo, porEtiqueta, porSerie } from "@/lib/tecnico/leitor-etiqueta";
import { FORMATOS_ETIQUETA, detectorNativo } from "@/lib/qr/leitor";
import type { EquipamentoInfo, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const FOTO = "data:image/jpeg;base64,QUJD";
const eq = (id: string, extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id, titulo: `Eq ${id}`, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ...extra,
});

describe("T3 (11): o leitor único 'Ler etiqueta ou QR' — QR, série, foto da etiqueta", () => {
  const u = (id: string, extra: Partial<EquipamentoInfo> = {}) => ({ ...eq(id, extra), tipoEquipamentoId: null, qr: null });
  const retrato = (unidade: ReturnType<typeof u>[]) => ({ equipamentosUnidade: unidade }) as unknown as RetratoAtividade;
  const naOs = [{ equipamento: eq("o1", { numeroSerie: "OS-SERIE-1" }), feito: false }];
  const R = retrato([
    u("o1", { numeroSerie: "OS-SERIE-1" }),
    u("u1", { numeroSerie: "UN-777", marca: "LG", modelo: "S4", capacidade: "12000 BTU/h", ambiente: "Sala 9" }),
    u("u2", { marca: "LG", modelo: "S4", capacidade: "12000", ambiente: "Sala 10" }),
    u("u3", { marca: "LG", modelo: "S4", capacidade: "18000 BTU/h", ambiente: "Sala 1" }),
    u("u4", { marca: "Daikin", modelo: "S4", ambiente: "Copa" }),
    u("u5", { externa: { marca: "LG", modelo: "X", numeroSerie: "EXT-55", local: "Telhado" } }),
  ]);

  it("QR da Frivo × nº de série: link …/qr/<token> e código QR-… são QR; o resto é série/código de barras", () => {
    expect(ehQrFrivo("https://app.frivo.com.br/qr/abc123")).toBe(true);
    expect(ehQrFrivo("QR-2026-0001")).toBe(true);
    expect(ehQrFrivo("qr-10000")).toBe(true);
    expect(ehQrFrivo("LG24K8891X")).toBe(false);
    expect(ehQrFrivo("QRX-1")).toBe(false);
  });

  it("pela série: na OS abre; na unidade oferece vincular (a série da externa do mesmo cadastro também vale); senão, não achou", () => {
    expect(porSerie(R, naOs, " os-serie-1 ")).toMatchObject({ tipo: "naOs", equipamento: { id: "o1" } });
    expect(porSerie(R, naOs, "un-777")).toMatchObject({ tipo: "daUnidade", equipamento: { id: "u1" }, via: "serie" });
    expect(porSerie(R, naOs, "EXT-55")).toMatchObject({ tipo: "daUnidade", equipamento: { id: "u5" } });
    expect(porSerie(R, naOs, "NADA-1")).toEqual({ tipo: "naoAchou" });
    expect(porSerie(R, naOs, "  ")).toEqual({ tipo: "naoAchou" });
  });

  // Ajustado na correção (campo 05/12): a regra passou a ser "marca + modelo; sem modelo, marca + capacidade" (pedido
  // do coordenador). Com modelo dos dois lados, a capacidade não exclui (u3, 18000, entra); só a marca não basta.
  const ids = (c: { daOs: EquipamentoInfo[]; daLocalizacao: EquipamentoInfo[] }) => [...c.daOs, ...c.daLocalizacao].map((e) => e.id);
  it("sem série que bata: marca + modelo (sem modelo, marca + capacidade) e ordena pela sala", () => {
    expect(ids(candidatosPorDados(R, naOs, { marca: "lg", modelo: "s4", capacidade: "12000 BTU/h" }))).toEqual(["u3", "u1", "u2"]);
    expect(ids(candidatosPorDados(R, naOs, { marca: "LG", capacidade: "12000 BTU/h" }))).toEqual(["u1", "u2"]); // u5: LG só na externa
    expect(ids(candidatosPorDados(R, naOs, { marca: "LG" }))).toEqual([]); // só a marca: não dá para dizer qual
    expect(ids(candidatosPorDados(R, naOs, { modelo: "S4" }))).toEqual(["u4", "u3", "u1", "u2"]);
    expect(ids(candidatosPorDados(R, naOs, {}))).toEqual([]);
    expect(ids(candidatosPorDados(R, naOs, { marca: "Gree" }))).toEqual([]);
  });

  it("a leitura da foto: série primeiro; sem ela, os candidatos; um só abre direto; nada, não achou (com a série para o cadastro)", () => {
    expect(porEtiqueta(R, naOs, { numero_serie: "UN-777", marca: "LG" })).toMatchObject({ tipo: "daUnidade", equipamento: { id: "u1" }, serie: "UN-777" });
    expect(porEtiqueta(R, naOs, { numero_serie: "NOVA-1", marca: "LG", modelo: "S4", capacidade_valor: "18000", capacidade_unidade: "BTU/h" }))
      .toMatchObject({ tipo: "candidatos", daOs: [], daLocalizacao: [{ id: "u3" }, { id: "u1" }, { id: "u2" }], serie: "NOVA-1" });
    expect(porEtiqueta(R, naOs, { numero_serie: "NOVA-2", marca: "Daikin", modelo: "S4" })).toMatchObject({ tipo: "daUnidade", equipamento: { id: "u4" }, serie: "NOVA-2" });
    expect(porEtiqueta(R, naOs, { marca: "Gree" })).toEqual({ tipo: "naoAchou", serie: null });
  });

  it("a resposta do servidor (empresa inteira): mesmo cliente em outro local, ou outro cliente — só aviso", () => {
    expect(avisoDoServidor({ doCliente: [{ titulo: "Split", local: "Loja Norte" }], outrosClientes: 2 })).toEqual({ tipo: "outroLocal", itens: [{ titulo: "Split", local: "Loja Norte" }] });
    expect(avisoDoServidor({ doCliente: [], outrosClientes: 1 })).toEqual({ tipo: "outroCliente", n: 1 });
    expect(avisoDoServidor({ doCliente: [], outrosClientes: 0 })).toBeNull();
    expect(avisoDoServidor(null)).toBeNull();
  });

  it("o detector nativo lê também código de barras quando pedido (só os formatos que o navegador tem; o QR é exigido)", async () => {
    const criados: string[][] = [];
    class BD { constructor(o: { formats: string[] }) { criados.push(o.formats); } async detect() { return [{ rawValue: " ABC123 " }]; } static async getSupportedFormats() { return ["qr_code", "code_128", "ean_13"]; } }
    vi.stubGlobal("BarcodeDetector", BD);
    try {
      expect(await (await detectorNativo())!({} as never)).toBe("ABC123");
      await detectorNativo(FORMATOS_ETIQUETA);
      expect(criados).toEqual([["qr_code"], ["qr_code", "code_128", "ean_13"]]);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("T3 'Equipamentos da unidade': a linha, os grupos e o 'Selecionar todos'", () => {
  it("título = sala (sem ela, o local; sem local, o nome); 2ª linha = tipo, capacidade, marca, TAG", () => {
    expect(tituloNaLista({ ambiente: " Sala 2 ", local: "x", titulo: "y" })).toBe("Sala 2");
    expect(tituloNaLista({ ambiente: null, local: "Térreo · Copa", titulo: "y" })).toBe("Térreo · Copa");
    expect(tituloNaLista({ local: null, titulo: "Split da recepção" })).toBe("Split da recepção");
    expect(detalheNaLista({ tipo: { id: "t", nome: "Split" }, capacidade: "12000", marca: "LG", tag: "AC-1" })).toBe("Split · 12.000 BTU/h · LG · TAG AC-1");
    expect(detalheNaLista({ tipo: null, capacidade: null, marca: " ", tag: null })).toBe("");
  });
  it("agrupa por setor em ordem natural, sem setor por último; dentro, pela sala", () => {
    const u = (id: string, setor: string | null, ambiente: string) => ({ id, setor, ambiente, local: null, titulo: id });
    const g = gruposPorSetor([u("a", "Bloco 10", "Sala 1"), u("b", null, "Copa"), u("c", "Bloco 2", "Sala 10"), u("d", "Bloco 2", "Sala 9"), u("e", " ", "Hall")]);
    expect(g.map((x) => x.setor)).toEqual(["Bloco 2", "Bloco 10", null]);
    expect(g[0].itens.map((x) => x.id)).toEqual(["d", "c"]);
    expect(g[2].itens.map((x) => x.id)).toEqual(["b", "e"]);
  });
  it("'Selecionar todos' marca os visíveis; todos marcados, desmarca só eles", () => {
    expect([...alternarTodos(new Set(["z"]), ["a", "b"])].sort()).toEqual(["a", "b", "z"]);
    expect([...alternarTodos(new Set(["a", "b", "z"]), ["a", "b"])]).toEqual(["z"]);
    expect([...alternarTodos(new Set(["a"]), ["a", "b"])].sort()).toEqual(["a", "b"]);
    expect([...alternarTodos(new Set(), [])]).toEqual([]);
  });
});

describe("T3 (17): o que é a unidade externa", () => {
  it("pelo tipo do sistema (CONDENSADORA, VRF) ou pelo nome do tipo da empresa", () => {
    expect(ehUnidadeExterna({ chave: "CONDENSADORA" })).toBe(true);
    expect(ehUnidadeExterna({ chave: "VRF" })).toBe(true);
    expect(ehUnidadeExterna({ chave: null, nome: "Condensadora multi-split" })).toBe(true);
    expect(ehUnidadeExterna({ nome: "Unidade externa VRV" })).toBe(true);
    expect(ehUnidadeExterna({ chave: "SPLIT_HI_WALL", nome: "Split hi-wall" })).toBe(false);
    expect(ehUnidadeExterna({ nome: "Evaporadora cassete" })).toBe(false);
    expect(ehUnidadeExterna(null)).toBe(false);
  });
});

describe("T3 (17): os dados da externa no mesmo cadastro (split 1 para 1)", () => {
  it("sem nada preenchido é null; vazio vira null ao gravar; o texto sai numa linha", () => {
    expect(externaDoCadastro({})).toBeNull();
    expect(externaDoCadastro({ externaMarca: "  ", externaLocal: null })).toBeNull();
    const x = externaDoCadastro({ externaMarca: " LG ", externaModelo: "ABUW12", externaNumeroSerie: "7A1234", externaLocal: "Telhado" });
    expect(x).toEqual({ marca: "LG", modelo: "ABUW12", numeroSerie: "7A1234", local: "Telhado" });
    expect(textoExterna(x)).toBe("LG ABUW12, série 7A1234, Telhado");
    expect(textoExterna(null)).toBeNull();
    expect(colunasDaExterna({ marca: "LG", numeroSerie: "" })).toEqual({ externaMarca: "LG", externaModelo: null, externaNumeroSerie: null, externaLocal: null });
    expect(colunasDaExterna(undefined)).toEqual({ externaMarca: null, externaModelo: null, externaNumeroSerie: null, externaLocal: null });
  });

  it("a entrada é estrita e com limites (o app e o escritório mandam o mesmo formato)", () => {
    expect(unidadeExternaSchema.safeParse({ marca: "LG" }).success).toBe(true);
    expect(unidadeExternaSchema.safeParse({ marca: "LG", outro: 1 }).success).toBe(false);
    expect(unidadeExternaSchema.safeParse({ numeroSerie: "x".repeat(81) }).success).toBe(false);
  });

  it("o cadastro em campo aceita a externa e a ligação, ambas opcionais, e o retrato já mostra", () => {
    const base = { id: "7d1f6a52-3b0c-4c8e-9f3a-1b2c3d4e5f60", tipo: "SPLIT_HI_WALL" };
    expect(cadastroEquipamentoSchema.safeParse(base).success).toBe(true);
    const r = cadastroEquipamentoSchema.safeParse({ ...base, externa: { marca: "LG", local: "Telhado" }, ligadaAId: "cond1" });
    expect(r.success).toBe(true);
    const e = apresentarCadastro({ ...base, externa: { marca: "LG", local: "Telhado" }, ligadaAId: "cond1" }, []);
    expect(e.externa).toEqual({ marca: "LG", modelo: null, numeroSerie: null, local: "Telhado" });
    expect(e.ligadaAId).toBe("cond1");
    expect(e.tipoChave).toBe("SPLIT_HI_WALL");
    expect(apresentarCadastro({ id: "e2", tipo: "custom:abc" }, []).tipoChave).toBeNull();
  });
});

describe("T3 (17): onde a etiqueta lida é gravada", () => {
  it("externa vai para a seção da externa; interna, para o equipamento; sem saber, onde foi tirada", () => {
    expect(destinoDaEtiqueta("EXTERNA", "equipamento", false)).toBe("externa");
    expect(destinoDaEtiqueta("INTERNA", "externa", false)).toBe("equipamento");
    expect(destinoDaEtiqueta(null, "externa", false)).toBe("externa");
    expect(destinoDaEtiqueta(undefined, "equipamento", false)).toBe("equipamento");
  });
  it("o equipamento que JÁ É a condensadora recebe a etiqueta externa nos próprios campos", () => {
    expect(destinoDaEtiqueta("EXTERNA", "equipamento", true)).toBe("equipamento");
    expect(destinoDaEtiqueta("EXTERNA", "externa", true)).toBe("equipamento");
  });
});

describe("T3 (17): multi-split / VRF — ligar à condensadora", () => {
  const cond = eq("c1", { tipoChave: "CONDENSADORA" });
  const vrf = eq("c2", { tipo: { id: "t", nome: "VRF externa" } });
  const i1 = eq("i1", { ligadaAId: "c1" });
  const i2 = eq("i2", { ligadaAId: "c1" });
  const solta = eq("i3");
  it("as condensadoras para ligar: só as externas e nunca ele mesmo (a já cadastrada solta liga sem duplicar)", () => {
    expect(condensadorasParaLigar([cond, vrf, i1, solta]).map((e) => e.id)).toEqual(["c1", "c2"]);
    expect(condensadorasParaLigar([cond, vrf], "c1").map((e) => e.id)).toEqual(["c2"]);
  });
  it("a condensadora lista as internas ligadas a ela", () => {
    expect(internasLigadas("c1", [cond, i1, i2, solta]).map((e) => e.id)).toEqual(["i1", "i2"]);
    expect(internasLigadas("c2", [cond, i1, i2]).map((e) => e.id)).toEqual([]);
  });
});

describe("T3 (17): a leitura da etiqueta diz se é de unidade interna ou externa", () => {
  beforeEach(() => ia.chamarClaude.mockReset());
  const resposta = (unidade: unknown) => ({
    legivel: true, problema_imagem: null, unidade,
    campos: { ...Object.fromEntries(CAMPOS_ETIQUETA.map((c) => [c, null])), marca: "LG", modelo: "ABUW12", numero_serie: "7A1234" },
    duvidosos: [], outras_informacoes: null,
  });

  it("pede o campo obrigatório \"unidade\" (INTERNA/EXTERNA ou null) e explica no pedido", async () => {
    ia.chamarClaude.mockResolvedValue(resposta("EXTERNA"));
    const r = await lerEtiqueta(FOTO);
    expect(r.unidade).toBe("EXTERNA");
    const [prompt, schema] = ia.chamarClaude.mock.calls[0] as [string, { required: string[]; properties: Record<string, { anyOf: { enum?: string[] }[] }> }];
    expect(schema.required).toContain("unidade");
    expect(schema.properties.unidade.anyOf[0].enum).toEqual([...LADOS_ETIQUETA]);
    expect(prompt).toMatch(/"unidade"/);
    expect(prompt).toMatch(/Outdoor/);
  });

  it("valor estranho ou ausente vira null (nunca quebra a leitura)", async () => {
    ia.chamarClaude.mockResolvedValue(resposta("TALVEZ"));
    expect((await lerEtiqueta(FOTO)).unidade).toBeNull();
    const { unidade: _sem, ...semUnidade } = resposta(null);
    ia.chamarClaude.mockResolvedValue(semUnidade);
    const r = await lerEtiqueta(FOTO);
    expect(r.unidade).toBeNull();
    expect(r.campos.marca).toBe("LG");
  });
});

describe("T3 (17): a ficha do app e o PMOC mostram a unidade externa", () => {
  it("ficha: a externa do mesmo cadastro, a condensadora ligada e, na condensadora, as internas", () => {
    const cond = eq("c1", { titulo: "Condensadora VRF", local: "Telhado", tipoChave: "CONDENSADORA" });
    const i1 = eq("i1", { titulo: "Evaporadora 1", local: "Sala 1", ligadaAId: "c1" });
    const i2 = eq("i2", { titulo: "Evaporadora 2", local: "Sala 2", ligadaAId: "c1" });
    const split = eq("s1", { externa: { marca: "LG", modelo: "ABUW12", numeroSerie: null, local: "Fachada" } });

    const valor = (e: EquipamentoInfo, chave: string, conhecidos?: EquipamentoInfo[]) => linhasDaFicha(e, null, conhecidos).find((l) => l.chave === chave)?.valor;
    expect(valor(split, "externa")).toBe("LG ABUW12, Fachada");
    expect(valor(i1, "ligadaA", [cond, i1, i2])).toBe("Condensadora VRF, Telhado");
    expect(valor(i1, "ligadaA", [])).toBe("Unidade externa cadastrada"); // o aparelho não tem a condensadora: diz que existe
    expect(valor(cond, "internas", [cond, i1, i2, i1])).toBe("Evaporadora 1, Sala 1; Evaporadora 2, Sala 2");
    // sem nada: as linhas não aparecem
    expect(linhasDaFicha(eq("x")).map((l) => l.chave)).not.toEqual(expect.arrayContaining(["externa"]));
    expect(linhasDaFicha(eq("x")).some((l) => ["externa", "ligadaA", "internas"].includes(l.chave))).toBe(false);
  });

  it("PMOC: a descrição do equipamento leva a unidade externa quando há", () => {
    const base = { nome: null, marca: "LG", modelo: "S4" };
    expect(descricaoComExterna({ ...base, unidadeExterna: "LG ABUW12, telhado" })).toBe("LG S4 · unidade externa: LG ABUW12, telhado");
    expect(descricaoComExterna({ ...base, unidadeExterna: null })).toBe("LG S4");
    expect(descricaoComExterna(base)).toBe("LG S4");
  });
});
