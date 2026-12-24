/** Achar o cliente pelo telefone na pesquisa (24/12): o que a pessoa digita, com ou sem máscara, DDD, 0, +55 e o 9 do celular. */
import { describe, expect, it } from "vitest";
import { combinaTelefone, telefoneAchado, telefoneBuscado } from "@/lib/clientes/busca-telefone";
import { notaDaConta, notaDaOs, osNaPesquisa } from "@/lib/busca/notas";

const acha = (digitado: string, gravado: string) => { const b = telefoneBuscado(digitado); return !!b && combinaTelefone(gravado, b); };

describe("telefone digitado na pesquisa", () => {
  it("acha o mesmo número escrito de jeitos diferentes", () => {
    for (const q of ["(62) 99000-1044", "62990001044", "+55 62 99000-1044", "062 99000 1044", "99000-1044", "9000-1044", "990001044"]) expect(acha(q, "(62) 99000-1044"), q).toBe(true);
    // o cadastro antigo sem o 9, e a pessoa que não digitou o 9
    expect(acha("(62) 99000-1044", "(62) 9000-1044")).toBe(true);
    expect(acha("(62) 9000-1044", "+55 62 99000-1044")).toBe(true);
    expect(acha("(11) 99000-1044", "(62) 99000-1044")).toBe(false);
  });
  it("poucos dígitos valem só como o final do número", () => {
    expect(acha("1044", "(62) 99000-1044")).toBe(true);
    expect(acha("9900", "(62) 99000-1044")).toBe(false);
    expect(acha("900010", "(62) 99000-1044")).toBe(true);
  });
  it("nome, documento com máscara, CNPJ e número curto não são telefone", () => {
    for (const q of ["Atrium", "OS-1044", "44.387.055/0001-72", "44387055000172", "104", "", null]) expect(telefoneBuscado(q), String(q)).toBeNull();
  });
  it("mostra o número achado e de quem ele é", () => {
    const c = { telefone: "(62) 3000-1000", celular: null, contatosCliente: [{ nome: "Sandra", whatsapp: "(62) 99000-1044", telefone: null }], unidades: [{ nome: "Filial", telefone: "(62) 3111-2222" }] };
    expect(telefoneAchado(c, telefoneBuscado("30001000")!)).toBe("(62) 3000-1000");
    expect(telefoneAchado(c, telefoneBuscado("1044")!)).toBe("Sandra · (62) 99000-1044");
    expect(telefoneAchado(c, telefoneBuscado("31112222")!)).toBe("Filial · (62) 3111-2222");
  });
});

describe("a situação à direita na pesquisa do topo", () => {
  const br = (s: string) => new Date(`${s}-03:00`);
  it("OS: situação e visita; concluída, o dia da conclusão; sem visita marcada, diz", () => {
    expect(notaDaOs({ status: "AGENDADA", visita: { quando: br("2026-12-24T12:00:00"), semHorario: false } })).toBe("Agendada · 24/12 às 12:00");
    expect(notaDaOs({ status: "AGENDADA", visita: { quando: br("2026-12-28T00:00:00"), semHorario: true } })).toBe("Agendada · 28/12");
    expect(notaDaOs({ status: "ABERTA" })).toBe("Aberta · sem data");
    expect(notaDaOs({ status: "CONCLUIDA", conclusao: br("2026-10-20T10:40:00") })).toBe("Concluída · 20/10/2026");
  });
  it("as em aberto primeiro, da visita mais perto de agora; as fechadas, da mais nova para a mais antiga", () => {
    const os = (id: string, status: string, dia?: string) => ({ id, status, previsaoConclusao: dia ? br(`${dia}T09:00:00`) : null });
    const lista = [os("mes-que-vem", "AGENDADA", "2027-01-20"), os("feita-nova", "CONCLUIDA", "2026-12-23"), os("ontem", "AGENDADA", "2026-12-23"), os("sem-data", "ABERTA"), os("feita-velha", "CONCLUIDA", "2026-10-20"), os("amanha", "AGENDADA", "2026-12-25")];
    expect(osNaPesquisa(lista, 9, br("2026-12-24T08:00:00")).map((o) => o.id)).toEqual(["ontem", "amanha", "mes-que-vem", "sem-data", "feita-nova", "feita-velha"]);
    // com quatro lugares, a última concluída fica com o último; com sobra de lugar, nada muda
    expect(osNaPesquisa(lista, 4, br("2026-12-24T08:00:00")).map((o) => o.id).slice(0, 4)).toEqual(["ontem", "amanha", "mes-que-vem", "feita-nova"]);
  });
  it("conta a receber: vence, venceu ou o que aconteceu com ela", () => {
    const nota = (status: string, dia: string | null) => notaDaConta({ valor: 5940, status, vencimento: dia ? new Date(`${dia}T00:00:00Z`) : null }, "2026-12-24").replace(/\s/g, " ");
    expect(nota("A_RECEBER", "2026-12-18")).toBe("R$ 5.940,00 · venceu 18/12/2026");
    expect(nota("A_RECEBER", "2026-12-24")).toBe("R$ 5.940,00 · vence 24/12/2026");
    expect(nota("RECEBIDO", "2026-12-10")).toBe("R$ 5.940,00 · Recebida");
    expect(nota("PREVISTO", null)).toBe("R$ 5.940,00");
  });
});
