/** Hoje na obra (o quadro do Resumo): o andamento por andar, regra pura. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { andamentoPorAndar } from "@/lib/projetos/hoje-na-obra";

const e = (id: string, nome: string, peso: number, avanco: number) => ({ id, nome, peso, avanco });
const linhas = (l: ReturnType<typeof e>[]) => andamentoPorAndar(l).linhas.map((x) => [x.nome, x.avanco, `${x.concluidas}/${x.etapas}`]);

describe("andamento por andar", () => {
  it("junta as etapas do mesmo andar pelo peso, na ordem dos andares; as sem andar vêm depois, uma a uma", () => {
    expect(linhas([
      e("a", "10º andar: infraestrutura", 8, 0), e("b", "2º andar: infraestrutura", 8, 100), e("c", "2º andar: evaporadoras", 4, 50),
      e("d", "Cobertura: condensadoras", 10, 25), e("e", "1º andar: infraestrutura", 8, 100), e("f", "1º andar: evaporadoras", 4, 100),
    ])).toEqual([["1º andar", 100, "2/2"], ["2º andar", 83.3, "1/2"], ["10º andar", 0, "0/1"], ["Cobertura: condensadoras", 25, "0/1"]]);
  });
  it("sem andar no nome, uma linha por etapa; número solto não vira andar", () => {
    const r = andamentoPorAndar([e("a", "Instalação de 12 aparelhos", 60, 10), e("b", "Infraestrutura", 40, 0)]);
    expect([r.porAndar, r.linhas.map((l) => l.nome)]).toEqual([false, ["Instalação de 12 aparelhos", "Infraestrutura"]]);
  });
  it("sem peso, todas valem igual; quase tudo pronto não vira 100", () => {
    expect(linhas([e("a", "3º andar: a", 0, 100), e("b", "3º andar: b", 0, 0)])).toEqual([["3º andar", 50, "1/2"]]);
    expect(linhas([e("a", "3º andar: a", 100, 100), e("b", "3º andar: b", 0.01, 0)])[0][1]).toBe(99.9);
  });
  it("na obra com torres, o andar de cada torre é uma linha", () => {
    expect(linhas([e("a", "Torre 2: 3º andar", 1, 40), e("b", "Torre 1: 3º andar", 1, 80), e("c", "Torre 1: 3º andar, evaporadoras", 1, 100)]))
      .toEqual([["Torre 1 · 3º andar", 90, "1/2"], ["Torre 2 · 3º andar", 40, "0/1"]]);
  });
});
