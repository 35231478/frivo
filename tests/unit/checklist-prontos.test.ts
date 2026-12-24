/** 24/12, cada tipo de serviço: as listas prontas do checklist, por serviço e por equipamento */
import { describe, expect, it } from "vitest";
import { listaPronta, resumoDaLista, SERVICOS_PRONTOS, type ServicoPronto } from "@/lib/checklist/prontos";
import { checklistSchema, planejarChecklist } from "@/lib/checklist/tipo";
import { TIPOS_DE_FABRICA } from "@/lib/checklist/padrao";
import { ehCalculada, grandezaDoItem } from "@/lib/checklist/faixas";

const CHAVES = [...TIPOS_DE_FABRICA.map((t) => t.chave), null];
const textos = (s: ServicoPronto, c: string | null = "AR_CONDICIONADO_SPLIT") => listaPronta(s, c).map((i) => i.texto);
const item = (s: ServicoPronto, c: string, t: string) => listaPronta(s, c).find((i) => i.texto === t);

describe("listas prontas", () => {
  it("toda combinação passa nas regras do editor e fica curta (até 22 respostas; sem repetir item)", () => {
    for (const s of SERVICOS_PRONTOS) for (const c of CHAVES) {
      const itens = listaPronta(s, c);
      const p = checklistSchema.safeParse({ itens });
      expect(p.success, `${s} ${c}`).toBe(true);
      expect(planejarChecklist([], p.data!.itens).ok, `${s} ${c}`).toBe(true);
      expect(itens.filter((i) => !ehCalculada(i.grandeza)).length, `${s} ${c}`).toBeLessThanOrEqual(22);
      // a grandeza gravada é a mesma que o texto diria
      for (const i of itens) expect(grandezaDoItem({ ...i, grandeza: null }), i.texto).toBe(i.grandeza);
    }
  });
  it("instalação: vácuo, estanqueidade, carga e partida; nada de limpeza de filtro", () => {
    const t = textos("INSTALACAO");
    expect(t).toEqual(expect.arrayContaining(["Teste de estanqueidade com nitrogênio", "Vácuo com a bomba ligada", "Comprimento da tubulação", "Fluido refrigerante adicionado", "Superaquecimento"]));
    expect(t.join()).not.toMatch(/limpeza|filtro/i);
    expect(item("INSTALACAO", "AR_CONDICIONADO_SPLIT", "Vácuo com a bomba ligada")!.valorMax).toBe(500);
    // o limite do MMA é do split: no VRF e na câmara o vácuo segue o fabricante, sem faixa
    for (const c of ["VRF", "CAMARA_FRIA"]) expect(item("INSTALACAO", c, "Vácuo com a bomba ligada")!.valorMax).toBeNull();
    expect(textos("INSTALACAO", "FANCOIL").join()).not.toMatch(/Vácuo|nitrogênio/);
  });
  it("corretiva: defeito e serviço escritos; câmara mede a temperatura ao chegar e ao sair", () => {
    expect(textos("CORRETIVA").slice(0, 2)).toEqual(["Defeito encontrado", "Serviço realizado"]);
    expect(textos("CORRETIVA", "CAMARA_FRIA")).toEqual(expect.arrayContaining(["Temperatura da câmara ao chegar", "Temperatura da câmara ao sair", "Setpoint da câmara", "Degelo (resistências e ciclo)"]));
    expect(textos("CORRETIVA", "CHILLER")).toEqual(expect.arrayContaining(["Sub-resfriamento", "Temperatura de saída da água"]));
  });
  it("faixa só com fonte: pressão e câmara sem faixa; superaquecimento só no ar-condicionado", () => {
    for (const s of SERVICOS_PRONTOS) for (const c of CHAVES) for (const i of listaPronta(s, c)) {
      if (/Pressão|câmara/.test(i.texto)) expect([i.valorMin, i.valorMax], `${s} ${c} ${i.texto}`).toEqual([null, null]);
    }
    expect(item("CORRETIVA", "AR_CONDICIONADO_SPLIT", "Superaquecimento")).toMatchObject({ valorMin: 5, valorMax: 12, unidade: "K" });
    expect(item("CORRETIVA", "CAMARA_FRIA", "Superaquecimento")).toMatchObject({ valorMin: null, valorMax: null });
  });
  it("desinstalação: recolhimento e destino; o resumo não conta o calculado como medição", () => {
    expect(textos("DESINSTALACAO")).toEqual(expect.arrayContaining(["Fluido refrigerante recolhido", "Destino do equipamento", "Local após a retirada"]));
    expect(resumoDaLista(listaPronta("DESINSTALACAO", "PISO_TETO"))).toBe("8 itens, 1 com medição");
    expect(resumoDaLista(listaPronta("LIMPEZA_QUIMICA", null))).toMatch(/, 2 com medição$/);
  });
});
