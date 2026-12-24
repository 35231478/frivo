/** COMPROVANTE DA VISITA (lib/os/comprovante-visita): só o que foi registrado, na ordem em que aconteceu. */
import { describe, expect, it } from "vitest";
import { linhasDoComprovante, passosDaVisita, temProva, textoDasFotos, textoDoComprovante, textoDoLugar, type DadosDoComprovante } from "@/lib/os/comprovante-visita";
import { metrosDoHistorico } from "@/lib/os/comprovante-visita-server";
import { temComprovante } from "@/components/os/ficha/comprovante-visita";

const d = (extra: Partial<DadosDoComprovante> = {}): DadosDoComprovante => ({
  os: "OS-0001", titulo: "Preventiva", cliente: "Loja (fictícia)", endereco: "Rua A, 10", tecnicos: ["Rita"], agendada: "2027-03-15T12:00:00Z", semHorario: false,
  caminho: null, chegada: "2027-03-15T12:10:00Z", inicio: "2027-03-15T12:12:00Z", fim: null, avisado: null, lugar: null, assinatura: null, fotos: [], ...extra,
});
const foto = (em: string) => ({ chave: em, src: "", mini: null, baixar: "", legenda: "", em, por: null });

describe("comprovante da visita", () => {
  it("só os horários registrados, na ordem; o de outro dia leva a data", () => {
    expect(passosDaVisita(d({ fim: "2027-03-16T11:00:00Z" })).map((p) => p.hora)).toEqual(["09:10", "09:12", "16/03 às 08:00"]);
  });
  it("a chegada longe avisa o escritório e não vai para o cliente; perto vai", () => {
    const longe = d({ lugar: { origem: "chegada", metros: 1200, em: null } });
    expect(textoDoLugar(longe)!.alerta).toBe(true);
    expect(linhasDoComprovante(longe).some((l) => l.rotulo === "Lugar")).toBe(false);
    expect(linhasDoComprovante(d({ lugar: { origem: "posicao", metros: 40, em: "2027-03-15T12:20:00Z" } })).some((l) => l.rotulo === "Lugar")).toBe(true);
  });
  it("as fotos com a hora da primeira e da última; o texto pronto com o link", () => {
    const x = d({ fotos: [foto("2027-03-15T12:20:00Z"), foto("2027-03-15T12:40:00Z")] });
    expect(textoDasFotos(x)).toBe("2 fotos, das 09:20 às 09:40");
    const t = textoDoComprovante(x, "Clima (fictícia)", "https://x/r/1");
    expect(t).toContain("Clima (fictícia): registro da visita da OS-0001.");
    expect(t).toContain("Chegou: 09:10");
    expect(t.endsWith("Relatório e fotos: https://x/r/1")).toBe(true);
  });
  it("sem nada registrado não é prova; a distância do Histórico em metros", () => {
    expect(temProva(d({ chegada: null, inicio: null }))).toBe(false);
    expect(metrosDoHistorico('"Visita": o técnico registrou a chegada a 1,2 km do endereço da OS e confirmou')).toBe(1200);
    expect(metrosDoHistorico('"Visita": o técnico registrou a chegada a 640 m do endereço da OS')).toBe(640);
    expect(metrosDoHistorico("outra coisa")).toBeNull();
  });
  it("aparece na visita que começou ou passou da hora", () => {
    const agora = Date.parse("2027-03-15T13:00:00Z");
    expect(temComprovante({ status: "AGENDADA", dataAgendada: "2027-03-15T12:00:00Z" }, agora)).toBe(true);
    expect(temComprovante({ status: "AGENDADA", dataAgendada: "2027-03-16T12:00:00Z" }, agora)).toBe(false);
    expect(temComprovante({ status: "CANCELADA", dataAgendada: "2027-03-15T12:00:00Z" }, agora)).toBe(false);
  });
});
