/**
 * Portal › Locais (o gestor de rede): as regras do resumo por local. A leitura no banco e o que cada pessoa vê ficam em
 * portal-locais-pg.
 */
import { describe, expect, it } from "vitest";
import { contarFiltros, filtrarLocais, ordenarLocais, pendenciasDoLocal, type LocalDoPortal } from "@/lib/portal/locais";

const local = (id: string, nome: string, d: Partial<LocalDoPortal> = {}): LocalDoPortal =>
  ({ id, nome, equipamentos: 9, parados: 0, atencao: 0, aAgendar: 0, laudo: { situacao: "EM_DIA", validade: "2027-03-01" }, chamados: 0, visita: null, orcamentos: 0, ...d });

const REDE = [
  local("1", "Unidade Aeroporto"),
  local("2", "Unidade Alto da Glória", { parados: 1, chamados: 1 }),
  local("3", "Unidade Bela Vista", { laudo: { situacao: "VENCIDO", validade: "2026-11-30" }, orcamentos: 2 }),
  local("4", "Unidade Capuava", { aAgendar: 3 }),
  local("5", "Unidade Santa Genoveva", { laudo: { situacao: "SEM_LAUDO", validade: null } }),
];

describe("Portal › Locais: regras", () => {
  it("o pior vem primeiro; sem pendência, pelo nome", () => {
    expect(ordenarLocais([...REDE].reverse()).map((l) => l.id)).toEqual(["2", "3", "4", "5", "1"]);
  });

  it("o número do filtro é o de linhas que ele mostra; filtro sem nenhum local não aparece", () => {
    const filtros = contarFiltros(REDE);
    expect(filtros).toEqual([{ filtro: "parado", locais: 1 }, { filtro: "laudo", locais: 2 }, { filtro: "preventiva", locais: 1 }, { filtro: "orcamento", locais: 1 }, { filtro: "chamado", locais: 1 }]);
    for (const f of filtros) expect(filtrarLocais(REDE, { filtro: f.filtro })).toHaveLength(f.locais);
    expect(contarFiltros([REDE[0]])).toEqual([]);
  });

  it("a busca ignora acento e soma com o filtro; filtro desconhecido na URL não esconde nada", () => {
    expect(filtrarLocais(REDE, { busca: "GLORIA" }).map((l) => l.id)).toEqual(["2"]);
    expect(filtrarLocais(REDE, { busca: "gloria", filtro: "laudo" })).toEqual([]);
    expect(filtrarLocais(REDE, { filtro: "xpto" })).toHaveLength(5);
  });

  it("cada pendência abre a lista já filtrada pelo local", () => {
    expect(pendenciasDoLocal(REDE[2]).map((p) => [p.texto, p.href])).toEqual([
      ["Laudo do ar vencido em 30/11/2026", "/portal/documentos?local=3"], ["2 orçamentos para aprovar", "/portal/orcamentos?local=3"],
    ]);
    expect(pendenciasDoLocal(REDE[1])[0]).toMatchObject({ tom: "atrasada", texto: "1 equipamento parado", href: "/portal/equipamentos?local=2" });
    expect(pendenciasDoLocal(REDE[0])).toEqual([]);
  });

  it("sem a permissão (null), o dado não vira pendência nem filtro", () => {
    const cego = local("9", "X", { equipamentos: null, parados: null, atencao: null, aAgendar: null, laudo: null, chamados: null, orcamentos: null });
    expect(pendenciasDoLocal(cego)).toEqual([]);
    expect(contarFiltros([cego])).toEqual([]);
  });
});
