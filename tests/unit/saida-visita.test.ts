/**
 * O aviso a quem SAIU da visita: o texto e por quanto tempo o serviço de push guarda (lib/push/saida-visita).
 * O envio e quem recebe: despacho-lote-pg e push-pg.
 */
import { describe, expect, it } from "vitest";
import { msgSaiuDaVisita, validadeDoAviso, type VisitaQueSaiu } from "@/lib/push/saida-visita";
import { lerVista } from "@/components/tecnico/contexto";

const agora = new Date("2026-12-22T10:00:00Z"); // terça, 7h em Brasília
const v = (n: number, quando: string | null, semHorario = false): VisitaQueSaiu => ({ osNumero: `OS-${n}`, cliente: "Mercado Exemplo", quando: quando ? new Date(quando) : null, semHorario });
const texto = (m: { titulo: string; corpo: string }) => [m.titulo, m.corpo].map((x) => x.replace(/\s/g, " "));

describe("aviso a quem saiu da visita", () => {
  it("uma visita: cliente, dia e hora; sem horário, só o dia; sem ninguém no lugar, retirada", () => {
    expect(texto(msgSaiuDaVisita([v(1, "2026-12-22T17:30:00Z")], true, agora))).toEqual(["Visita passou para outro técnico: OS-1", "Mercado Exemplo · ter. 22/12 às 14:30 · Não precisa mais ir."]);
    expect(texto(msgSaiuDaVisita([v(1, "2026-12-22T15:00:00Z", true)], false, agora))).toEqual(["Visita retirada: OS-1", "Mercado Exemplo · ter. 22/12 · Não precisa mais ir."]);
  });
  it("várias: a contagem no título, com o dia quando é um só, e as OS no corpo", () => {
    const cinco = [1, 2, 3, 4, 5].map((n) => v(n, `2026-12-22T1${n}:00:00Z`));
    expect(texto(msgSaiuDaVisita(cinco, true, agora))).toEqual(["5 visitas de hoje passaram para outro técnico", "ter. 22/12 · OS-1, OS-2, OS-3 e mais 2 · Não precisa mais ir."]);
    expect(msgSaiuDaVisita([v(1, "2026-12-24T12:00:00Z"), v(2, "2026-12-24T15:00:00Z")], true, agora).titulo.replace(/\s/g, " ")).toBe("2 visitas de qui. 24/12 passaram para outro técnico");
    expect(texto(msgSaiuDaVisita([v(1, "2026-12-22T12:00:00Z"), v(2, "2026-12-23T12:00:00Z")], false, agora))).toEqual(["2 visitas foram retiradas", "OS-1, OS-2 · Não precisa mais ir."]);
  });
  it("abre o Meu dia recarregando, mesmo com ele já aberto: o endereço é outro a cada aviso", () => {
    const url = (d: Date) => msgSaiuDaVisita([v(1, null)], true, d).url;
    expect(lerVista(url(agora).split("?")[1])).toEqual({ ver: "dia" });
    expect(url(agora)).not.toBe(url(new Date(agora.getTime() + 1)));
  });
  it("vale até o fim do dia da última visita: no mínimo 12 horas, no máximo 4 semanas", () => {
    expect(validadeDoAviso([v(1, "2026-12-22T12:00:00Z")], agora)).toBe(17 * 3600);
    expect(validadeDoAviso([v(1, "2026-12-22T12:00:00Z")], new Date("2026-12-22T21:00:00Z"))).toBe(12 * 3600);
    expect(validadeDoAviso([v(1, null)], agora)).toBe(12 * 3600);
    expect(validadeDoAviso([v(1, "2027-06-01T12:00:00Z")], agora)).toBe(28 * 24 * 3600);
  });
});
