/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 3) — as regras puras de "quem é o cliente da conversa":
 *  - a CHAVE do telefone (DDD + 8 últimos dígitos): acha o mesmo número escrito de jeitos diferentes, com ou sem o 9
 *    e o 55; sem DDD não identifica; número de fora do Brasil não passa por um daqui;
 *  - os CANDIDATOS: agrupados por cliente, com onde o número está e o contato (só quando é um só);
 *  - o vínculo automático só com UM cliente;
 *  - o que cada um pode fazer com o cliente (atender + ver clientes; criar; editar; ver OS).
 */
import { describe, expect, it } from "vitest";
import { chaveDoWaId, chaveTelefone, telefoneParaCadastro } from "@/lib/whatsapp/telefone";
import { acoesDoCliente, candidatosDoTelefone, identificacaoUnica, type Achado } from "@/lib/whatsapp/cliente";

const WA = "5562999990000";
const achado = (o: Partial<Achado> & { clienteId: string; numero: string | null }): Achado => ({
  clienteNome: `Cliente ${o.clienteId}`, clienteFantasia: null, contatoId: null, contatoNome: null, ...o,
});

describe("A chave do telefone", () => {
  it("o mesmo número escrito de jeitos diferentes dá a mesma chave", () => {
    const formas = ["5562999990000", "+55 (62) 99999-0000", "(62) 99999-0000", "62 9999-0000", "062 99999 0000", "556299990000"];
    expect(new Set(formas.map(chaveTelefone))).toEqual(new Set(["6299990000"]));
  });

  it("sem DDD, vazio ou curto demais: não identifica ninguém", () => {
    for (const t of ["99999-0000", "9999-0000", "", null, undefined, "12345"]) expect(chaveTelefone(t)).toBeNull();
  });

  it("DDD diferente é outro número", () => {
    expect(chaveTelefone("(11) 99999-0000")).not.toBe(chaveTelefone("(62) 99999-0000"));
  });

  it("o wa_id da conversa: só do Brasil identifica (um número dos EUA não vira um de Bauru)", () => {
    expect(chaveDoWaId(WA)).toBe("6299990000");
    expect(chaveDoWaId("556299990000")).toBe("6299990000");
    expect(chaveDoWaId("14155550100")).toBeNull();
    expect(chaveDoWaId("351912345678")).toBeNull();
    expect(chaveTelefone("14155550100")).toBe("1455550100");
  });

  it("o telefone da conversa no jeito do cadastro", () => {
    expect(telefoneParaCadastro(WA)).toBe("(62) 99999-0000");
    expect(telefoneParaCadastro("14155550100")).toBe("+14155550100");
  });
});

describe("Os candidatos pelo telefone", () => {
  it("agrupa por cliente, diz onde o número está e confere o DDD (o banco só filtrou pelos 8 últimos)", () => {
    const c = candidatosDoTelefone(WA, [
      achado({ clienteId: "b", clienteNome: "Bom Frio Ltda", numero: "(62) 99999-0000" }),
      achado({ clienteId: "b", contatoId: "k1", contatoNome: "Maria", numero: "62 9999-0000" }),
      achado({ clienteId: "a", clienteNome: "Ar Puro", clienteFantasia: "  ", numero: "6299990000" }),
      achado({ clienteId: "x", numero: "(11) 99999-0000" }),
      achado({ clienteId: "y", numero: null }),
    ]);
    expect(c).toEqual([
      { clienteId: "a", nome: "Ar Puro", contatoId: null, contatoNome: null, onde: ["no cadastro do cliente"] },
      { clienteId: "b", nome: "Bom Frio Ltda", contatoId: "k1", contatoNome: "Maria", onde: ["no cadastro do cliente", "no contato Maria"] },
    ]);
  });

  it("o nome é o fantasia quando tem", () => {
    expect(candidatosDoTelefone(WA, [achado({ clienteId: "a", clienteNome: "Razão Social Ltda", clienteFantasia: "Padaria Modelo", numero: WA })])[0].nome).toBe("Padaria Modelo");
  });

  it("dois contatos do mesmo cliente com o número: o cliente sim, o contato não (ninguém escolhe sozinho)", () => {
    const c = candidatosDoTelefone(WA, [
      achado({ clienteId: "a", contatoId: "k1", contatoNome: "Ana", numero: WA }),
      achado({ clienteId: "a", contatoId: "k2", contatoNome: "Beto", numero: WA }),
    ]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ contatoId: null, onde: ["no contato Ana", "no contato Beto"] });
  });

  it("conversa de fora do Brasil: nenhum candidato", () => {
    expect(candidatosDoTelefone("14155550100", [achado({ clienteId: "a", numero: "(14) 5555-0100" })])).toEqual([]);
  });

  it("o vínculo automático: só com exatamente um cliente", () => {
    const um = candidatosDoTelefone(WA, [achado({ clienteId: "a", contatoId: "k1", contatoNome: "Ana", numero: WA })]);
    expect(identificacaoUnica(um)).toEqual({ clienteId: "a", contatoClienteId: "k1" });
    expect(identificacaoUnica([])).toBeNull();
    const dois = candidatosDoTelefone(WA, [achado({ clienteId: "a", numero: WA }), achado({ clienteId: "b", numero: WA })]);
    expect(identificacaoUnica(dois)).toBeNull();
  });
});

describe("O que cada um pode fazer com o cliente", () => {
  const P = { verClientes: true, criarClientes: true, editarClientes: true, verOrdens: true };
  it("tudo: atende e tem tudo dos clientes e das OS", () => {
    expect(acoesDoCliente(true, P)).toEqual({ vincular: true, cadastrar: true, guardarContato: true, verDados: true, verOrdens: true });
  });
  it("sem ver clientes: não vincula, não cadastra, não guarda (precisa escolher entre eles)", () => {
    expect(acoesDoCliente(true, { ...P, verClientes: false })).toEqual({ vincular: false, cadastrar: false, guardarContato: false, verDados: false, verOrdens: true });
  });
  it("quem só acompanha (não atende): vê, mas não muda nada", () => {
    expect(acoesDoCliente(false, P)).toEqual({ vincular: false, cadastrar: false, guardarContato: false, verDados: true, verOrdens: true });
  });
  it("criar e editar contam separados; ver OS é das OS", () => {
    expect(acoesDoCliente(true, { ...P, criarClientes: false })).toMatchObject({ vincular: true, cadastrar: false, guardarContato: true });
    expect(acoesDoCliente(true, { ...P, editarClientes: false })).toMatchObject({ cadastrar: true, guardarContato: false });
    expect(acoesDoCliente(true, { ...P, verOrdens: false }).verOrdens).toBe(false);
  });
});
