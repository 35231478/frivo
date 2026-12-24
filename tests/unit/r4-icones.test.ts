/**
 * R4 (teste de campo 05/12): o conjunto de ÍCONES do tipo de equipamento (lib/equipamento/icones.ts), o componente da
 * tela (components/equipamento/icone-equipamento.tsx), o desenho no PDF (lib/pdf/icone-equipamento.ts) e a validação
 * do campo "Ícone" no cadastro do tipo (lib/cadastros/registro.ts):
 *  - todo ícone tem nome e caminhos (só traço, só comandos que o pdf-lib desenha); a ordem da escolha cobre todos;
 *  - todo tipo do LABELS_TIPO_EQUIPAMENTO tem ícone pela tabela; iconeDoTipo: escolhido válido vence, inválido cai no
 *    automático (chaveEnum do tipo, senão o tipo do equipamento), sem nada, genérico;
 *  - os 8 desenham no pdf-lib sem erro, o PDF abre; traço proporcional, cor pedida, sem preenchimento; y do topo;
 *  - o componente: svg 24 x 24 com os caminhos, cor por classe (currentColor), acessibilidade;
 *  - o schema do cadastro aceita ícone válido ou vazio (= null) e recusa o resto com mensagem curta.
 */
import { describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LineCapStyle, PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  ICONES_EQUIPAMENTO, ICONES_NA_TELA, ICONE_POR_TIPO_BASE, TRACO_ICONE, iconeDoTipo, iconeDoTipoBase, iconeValido, type IconeEquipamento,
} from "@/lib/equipamento/icones";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { desenharIconeEquipamento, iconeNoDesenho } from "@/lib/pdf/icone-equipamento";
import { C, Desenho } from "@/lib/pdf/desenho";
import { IconeEquipamento as IconeTela } from "@/components/equipamento/icone-equipamento";
import { CADASTROS } from "@/lib/cadastros/registro";

const TODOS = Object.keys(ICONES_EQUIPAMENTO) as IconeEquipamento[];

describe("o conjunto", () => {
  it("são os 8 do pedido, com o nome da tela e caminhos só de traço (comandos que o pdf-lib desenha)", () => {
    expect(TODOS.sort()).toEqual(["cassete", "condensadora", "duto", "generico", "hiwall", "janela", "pisoTeto", "vrf"]);
    expect(Object.fromEntries(ICONES_NA_TELA.map((i) => [i, ICONES_EQUIPAMENTO[i].nome]))).toEqual({
      hiwall: "Split hi-wall", cassete: "Cassete", pisoTeto: "Piso-teto", duto: "Duto", janela: "Janela",
      condensadora: "Condensadora", vrf: "VRF / chiller", generico: "Genérico",
    });
    for (const i of TODOS) {
      const { caminhos } = ICONES_EQUIPAMENTO[i];
      expect(caminhos.length, i).toBeGreaterThan(0);
      for (const d of caminhos) {
        expect(d, i).toMatch(/^M/);
        // só M/L/H/V/C/S/Q/T/A/Z (maiúsculas ou minúsculas) e números
        expect(d.replace(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+|[\s,-]/g, ""), `${i}: ${d}`).toBe("");
      }
    }
    expect(TRACO_ICONE).toBeGreaterThanOrEqual(1.5);
    expect(TRACO_ICONE).toBeLessThanOrEqual(2);
  });

  it("a ordem da escolha tem cada ícone uma vez", () => {
    expect([...ICONES_NA_TELA].sort()).toEqual(TODOS.sort());
    expect(new Set(ICONES_NA_TELA).size).toBe(ICONES_NA_TELA.length);
  });

  it("todo tipo do LABELS_TIPO_EQUIPAMENTO está na tabela de correspondência, com um ícone do conjunto", () => {
    for (const tipo of Object.keys(LABELS_TIPO_EQUIPAMENTO)) {
      expect(ICONE_POR_TIPO_BASE[tipo], tipo).toBeDefined();
      expect(iconeValido(ICONE_POR_TIPO_BASE[tipo]), tipo).toBe(ICONE_POR_TIPO_BASE[tipo]);
    }
    expect(Object.keys(ICONE_POR_TIPO_BASE).sort()).toEqual(Object.keys(LABELS_TIPO_EQUIPAMENTO).sort());
  });

  it("a correspondência do pedido", () => {
    const esperado: Record<string, IconeEquipamento> = {
      AR_CONDICIONADO_SPLIT: "hiwall", EVAPORADORA: "hiwall", CASSETE: "cassete", PISO_TETO: "pisoTeto",
      AR_CONDICIONADO_CENTRAL: "duto", SELF_CONTAINED: "duto", FANCOIL: "duto", AR_CONDICIONADO_JANELA: "janela",
      CONDENSADORA: "condensadora", VRF: "vrf", CHILLER: "vrf", TORRE_RESFRIAMENTO: "vrf",
      OUTRO: "generico", CAMARA_FRIA: "generico", AR_CONDICIONADO_PORTATIL: "generico",
    };
    for (const [tipo, icone] of Object.entries(esperado)) expect(iconeDoTipoBase(tipo), tipo).toBe(icone);
    expect(iconeDoTipoBase("TIPO_QUE_NAO_EXISTE")).toBe("generico");
    expect(iconeDoTipoBase("toString")).toBe("generico");
  });
});

describe("iconeValido e iconeDoTipo", () => {
  it("iconeValido: só os do conjunto", () => {
    for (const i of TODOS) expect(iconeValido(i)).toBe(i);
    for (const v of ["", " ", "HIWALL", "split", "constructor", "__proto__", null, undefined, 3, {}]) expect(iconeValido(v), String(v)).toBeNull();
  });

  it("o escolhido no tipo vence; inválido ou vazio cai no automático; sem nada, genérico", () => {
    expect(iconeDoTipo({ icone: "cassete", chaveEnum: "AR_CONDICIONADO_SPLIT" }, "VRF")).toBe("cassete");
    expect(iconeDoTipo({ icone: "nao-existe", chaveEnum: "AR_CONDICIONADO_SPLIT" }, "VRF")).toBe("hiwall");
    expect(iconeDoTipo({ icone: "", chaveEnum: "CHILLER" })).toBe("vrf");
    expect(iconeDoTipo({ icone: null, chaveEnum: null }, "PISO_TETO")).toBe("pisoTeto"); // tipo próprio: vale o do equipamento
    expect(iconeDoTipo(null, "CONDENSADORA")).toBe("condensadora");
    expect(iconeDoTipo(undefined, undefined)).toBe("generico");
    expect(iconeDoTipo({ icone: null, chaveEnum: null }, null)).toBe("generico");
    expect(iconeDoTipo({}, "OUTRO")).toBe("generico");
  });
});

describe("no PDF (pdf-lib)", () => {
  it("os 8 desenham sem erro e o PDF abre; um drawSvgPath por caminho, traço proporcional na cor pedida, sem preenchimento", async () => {
    const doc = await PDFDocument.create();
    const pagina = doc.addPage([600, 200]);
    const espiao = vi.spyOn(pagina, "drawSvgPath");
    const azul = rgb(0.05, 0.45, 0.56);
    ICONES_NA_TELA.forEach((ic, n) => desenharIconeEquipamento(pagina, ic, 10 + n * 70, 20, 48, azul, 200));
    desenharIconeEquipamento(pagina, "valor-antigo", 10, 120, 24, azul, 200); // fora do conjunto: genérico

    const total = ICONES_NA_TELA.reduce((s, i) => s + ICONES_EQUIPAMENTO[i].caminhos.length, 0) + ICONES_EQUIPAMENTO.generico.caminhos.length;
    expect(espiao).toHaveBeenCalledTimes(total);
    const [d0, op0] = espiao.mock.calls[0];
    expect(d0).toBe(ICONES_EQUIPAMENTO.hiwall.caminhos[0]);
    expect(op0).toEqual({ x: 10, y: 200 - 20, scale: 2, borderColor: azul, borderWidth: TRACO_ICONE, borderLineCap: LineCapStyle.Round });
    expect(espiao.mock.calls.every(([, o]) => o && !("color" in o))).toBe(true);
    expect(espiao.mock.calls.slice(-ICONES_EQUIPAMENTO.generico.caminhos.length).map(([d]) => d)).toEqual([...ICONES_EQUIPAMENTO.generico.caminhos]);

    const bytes = await doc.save();
    const aberto = await PDFDocument.load(bytes);
    expect(aberto.getPageCount()).toBe(1);

    // Quem tiver o poppler na máquina: o PDF também abre num leitor de verdade
    let temPoppler = true;
    try { execFileSync("pdftoppm", ["-v"], { stdio: "pipe" }); } catch { temPoppler = false; }
    if (temPoppler) {
      const pasta = mkdtempSync(path.join(tmpdir(), "r4-icones-"));
      try {
        writeFileSync(path.join(pasta, "i.pdf"), bytes);
        execFileSync("pdftoppm", ["-png", "-r", "30", path.join(pasta, "i.pdf"), path.join(pasta, "p")], { stdio: "pipe" });
      } finally { rmSync(pasta, { recursive: true, force: true }); }
    }
  });

  it("iconeNoDesenho: nas coordenadas do Desenho (y do topo da folha atual)", async () => {
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "Empresa fictícia", titulo: "Relatório", geradoEm: "05/12/2026" });
    d.novaPagina();
    const espiao = vi.spyOn(d.pagina, "drawSvgPath");
    iconeNoDesenho(d, "vrf", 42, 100, 36, C.acento);
    expect(espiao).toHaveBeenCalledTimes(ICONES_EQUIPAMENTO.vrf.caminhos.length);
    expect(espiao.mock.calls[0][1]).toMatchObject({ x: 42, y: d.altura - 100, scale: 1.5, borderColor: C.acento });
    expect((await PDFDocument.load(await doc.save())).getPageCount()).toBe(1);
  });
});

describe("o componente da tela", () => {
  const html = (props: Parameters<typeof IconeTela>[0]) => renderToStaticMarkup(createElement(IconeTela, props));

  it("svg 24 x 24 só de traço na cor do texto (currentColor), com os caminhos do ícone; a cor e o tamanho vêm da classe", () => {
    const h = html({ icone: "condensadora", className: "w-6 h-6 text-acento" });
    expect(h).toMatch(/^<svg /);
    expect(h).toContain('viewBox="0 0 24 24"');
    expect(h).toContain('fill="none"');
    expect(h).toContain('stroke="currentColor"');
    expect(h).toContain(`stroke-width="${TRACO_ICONE}"`);
    expect(h).toContain('stroke-linecap="round"');
    expect(h).toContain('stroke-linejoin="round"');
    expect(h).toContain('class="w-6 h-6 text-acento"');
    expect(h).toContain('data-icone-equipamento="condensadora"');
    expect([...h.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1])).toEqual([...ICONES_EQUIPAMENTO.condensadora.caminhos]);
  });

  it("sem título é decorativo (aria-hidden); com título é imagem com nome", () => {
    const decorativo = html({ icone: "vrf" });
    expect(decorativo).toContain('aria-hidden="true"');
    expect(decorativo).not.toContain("role=");
    expect(decorativo).not.toContain("<title>");
    const comNome = html({ icone: "vrf", titulo: "Chiller" });
    expect(comNome).toContain('role="img"');
    expect(comNome).toContain("<title>Chiller</title>");
    expect(comNome).not.toContain("aria-hidden");
  });

  it("valor fora do conjunto (ou vazio): o genérico", () => {
    for (const v of ["antigo", "", null, undefined]) expect(html({ icone: v })).toContain('data-icone-equipamento="generico"');
  });
});

describe("cadastro do tipo: o campo Ícone no schema", () => {
  const def = CADASTROS["tipos-equipamento"];
  it("criar: ícone válido fica; vazio ou ausente = null (automático)", () => {
    expect(def.schemaCriar.parse({ nome: "Split", icone: "cassete" })).toMatchObject({ icone: "cassete" });
    expect(def.schemaCriar.parse({ nome: "Split", icone: "" })).toMatchObject({ icone: null });
    expect(def.schemaCriar.parse({ nome: "Split" })).toMatchObject({ icone: null });
  });
  it("editar: só muda se vier; null volta ao automático; inválido recusa com mensagem curta", () => {
    expect(def.schemaEditar.parse({ nome: "Split" })).not.toHaveProperty("icone");
    expect(def.schemaEditar.parse({ icone: null })).toEqual({ icone: null });
    expect(def.schemaEditar.parse({ icone: "vrf" })).toEqual({ icone: "vrf" });
    for (const v of ["foguete", "HIWALL", 3, ["vrf"]]) {
      const r = def.schemaEditar.safeParse({ icone: v });
      expect(r.success, String(v)).toBe(false);
      if (!r.success) expect(r.error.issues[0].message).toBe("Ícone inválido. Escolha outro.");
    }
  });
});
