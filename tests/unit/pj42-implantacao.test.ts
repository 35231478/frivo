/**
 * PJ4.2 — itens 7 e 15 na planilha da Implantação (regras puras, sem banco):
 *  - 7: função e equipe gravadas sempre coerentes pela MESMA regra da ficha (lib/colaborador/funcao); combinação que
 *    não fecha vira erro; ao atualizar, a coluna vazia segue o cadastro de hoje; responsável técnico sem CREA é
 *    recusado; coluna `especialidades` separada por ";" com os limites da ficha (até 20, até 60 letras, sem repetir);
 *  - 15: o mesmo e-mail em duas linhas (colaboradores e contatos) vira erro a partir da 2ª.
 */
import { describe, expect, it } from "vitest";
import { analisar, type ContextoImportacao } from "@/lib/importacao/motor";
import { emailRepetidoNaPlanilha, funcaoDaPlanilha, IMPORTACOES, lerEspecialidades, MSG_FUNCAO_EQUIPE } from "@/lib/importacao/entidades";
import { funcaoDoCorpo, gravarFuncao, MSG_RT_SEM_CREA } from "@/lib/colaborador/funcao";

/** CPFs fictícios com dígitos verificadores válidos */
function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}
const CPF_A = cpf("842004501"), CPF_B = cpf("842004502"), CPF_RT = cpf("842004503"), CPF_TEC = cpf("842004504");

const validar = (o: Record<string, string | null>, c: ContextoImportacao) => {
  const def = IMPORTACOES.colaboradores;
  return def.validar(Object.fromEntries(def.colunas.map((k) => [k.chave, o[k.chave] ?? null])), c);
};
/** Dois colaboradores já cadastrados: um RT (com CREA) e um técnico de campo (sem CREA) */
const ctx = (o: Partial<ContextoImportacao> = {}): ContextoImportacao => ({
  existentes: new Map([[`cpf:${CPF_RT}`, "t-rt"], ["id:t-rt", "t-rt"], [`cpf:${CPF_TEC}`, "t-tec"], ["id:t-tec", "t-tec"]]),
  refs: { cargo: [] }, podeAtualizar: true,
  mapas: {
    tipoColaborador: new Map([["t-rt", "RESPONSAVEL_TECNICO"], ["t-tec", "TECNICO_CAMPO"]]),
    equipeColaborador: new Map([["t-rt", "ADMINISTRATIVO"], ["t-tec", "CAMPO"]]),
    creaColaborador: new Map([["t-rt", "1"]]),
  },
  ...o,
});
const dados = (r: ReturnType<typeof validar>) => (r.ok ? r.dados : null);
const erros = (r: ReturnType<typeof validar>) => (r.ok ? "" : r.erros.join(" "));
const TEL = "31988880101";

describe("item 7 — função e equipe pela regra da ficha", () => {
  it("novo: as duas colunas juntas dão o mesmo par que a ficha grava", () => {
    // vazio = técnico de campo; só a equipe Administrativo = Administrativo (antes ficava "técnico de campo" + Administrativo)
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL }, ctx()))).toMatchObject({ tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" });
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, equipe: "Administrativo" }, ctx()))).toMatchObject({ tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO" });
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, funcao: "Administrativo" }, ctx()))).toMatchObject({ tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO" });
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, funcao: "Motorista", equipe: "Administrativo" }, ctx()))).toMatchObject({ tipo: "MOTORISTA", tipoEquipe: "ADMINISTRATIVO" });
    // RT sem a equipe: Campo, como o cadastro rápido da tela (funcaoDoCorpo)
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, funcao: "RT", crea: "MG-1" }, ctx()))).toMatchObject({ tipo: "RESPONSAVEL_TECNICO", tipoEquipe: funcaoDoCorpo("RESPONSAVEL_TECNICO").tipoEquipe });
  });
  it("combinação que não fecha: erro claro, nada é gravado", () => {
    expect(erros(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, funcao: "Técnico de campo", equipe: "Administrativo" }, ctx()))).toContain(MSG_FUNCAO_EQUIPE);
    expect(erros(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, funcao: "Administrativo", equipe: "Campo" }, ctx()))).toContain(MSG_FUNCAO_EQUIPE);
    expect(MSG_FUNCAO_EQUIPE).not.toMatch(/você/i);
  });
  it("atualizar: a coluna vazia segue o cadastro de hoje; nenhuma das duas = nada muda", () => {
    // Técnico de campo vai para a equipe Administrativo: vira Administrativo (a ficha faz o mesmo)
    expect(dados(validar({ nome: "Tec", cpf: CPF_TEC, equipe: "Administrativo" }, ctx()))).toMatchObject({ tipo: "ADMINISTRATIVO", tipoEquipe: "ADMINISTRATIVO" });
    // RT muda de equipe e continua RT
    expect(dados(validar({ nome: "Rt", cpf: CPF_RT, equipe: "Campo" }, ctx()))).toMatchObject({ tipo: "RESPONSAVEL_TECNICO", tipoEquipe: "CAMPO" });
    // RT vira motorista: fica na equipe de hoje
    expect(dados(validar({ nome: "Rt", cpf: CPF_RT, funcao: "Motorista" }, ctx()))).toMatchObject({ tipo: "MOTORISTA", tipoEquipe: "ADMINISTRATIVO" });
    const nada = dados(validar({ nome: "Rt", cpf: CPF_RT }, ctx()));
    expect(nada?.tipo).toBeUndefined();
    expect(nada?.tipoEquipe).toBeUndefined();
  });
  it("funcaoDaPlanilha é a gravarFuncao da ficha (mesmos pares)", () => {
    for (const [campo, rt, atual] of [[true, false, "TECNICO_CAMPO"], [false, false, "TECNICO_CAMPO"], [true, true, "ADMINISTRATIVO"], [false, false, "OUTRO"]] as const) {
      const ficha = gravarFuncao({ campo, rt }, atual);
      expect(funcaoDaPlanilha({ equipe: campo ? "CAMPO" : "ADMINISTRATIVO", funcao: rt ? "RESPONSAVEL_TECNICO" : undefined }, { tipo: atual, tipoEquipe: "CAMPO" })).toEqual(ficha);
    }
  });
});

describe("item 7 — responsável técnico sem CREA é recusado", () => {
  it("novo RT sem CREA: a mensagem da ficha; com CREA entra", () => {
    expect(erros(validar({ nome: "Rt novo", cpf: CPF_A, telefone: TEL, funcao: "Responsável técnico" }, ctx()))).toContain(`crea: ${MSG_RT_SEM_CREA}`);
    expect(validar({ nome: "Rt novo", cpf: CPF_A, telefone: TEL, funcao: "Responsável técnico", crea: "MG-123456/D" }, ctx()).ok).toBe(true);
  });
  it("atualizar: o RT que já tem CREA pode vir sem a coluna; quem vira RT sem CREA no cadastro, não", () => {
    expect(validar({ nome: "Rt", cpf: CPF_RT }, ctx()).ok).toBe(true);
    expect(validar({ nome: "Rt", cpf: CPF_RT, equipe: "Campo" }, ctx()).ok).toBe(true);
    expect(erros(validar({ nome: "Tec", cpf: CPF_TEC, funcao: "RT" }, ctx()))).toContain(MSG_RT_SEM_CREA);
    expect(validar({ nome: "Tec", cpf: CPF_TEC, funcao: "RT", crea: "SP-9" }, ctx()).ok).toBe(true);
  });
});

describe("item 7 — coluna especialidades", () => {
  it("separadas por ';', sem espaço sobrando, sem vazia e sem repetir (maiúscula não conta)", () => {
    expect(dados(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, especialidades: " VRF ; Chiller;; vrf ;Split " }, ctx()))).toMatchObject({ especialidades: ["VRF", "Chiller", "Split"] });
    // vazio não apaga a lista de quem já tem
    expect(dados(validar({ nome: "Rt", cpf: CPF_RT, especialidades: "" }, ctx()))?.especialidades).toBeUndefined();
    expect(lerEspecialidades(" ; ; ", [])).toBeUndefined();
  });
  it("limites da ficha: até 20, de até 60 letras", () => {
    expect(erros(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, especialidades: Array.from({ length: 21 }, (_, i) => `E${i}`).join(";") }, ctx()))).toMatch(/especialidades: Informe no máximo 20 especialidades/);
    expect(erros(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, especialidades: "x".repeat(61) }, ctx()))).toMatch(/especialidades: Cada especialidade pode ter até 60 caracteres/);
    expect(validar({ nome: "Ana", cpf: CPF_A, telefone: TEL, especialidades: Array.from({ length: 20 }, (_, i) => `E${i}`).join(";") }, ctx()).ok).toBe(true);
  });
  it("exportar devolve a lista no mesmo formato (sobe de volta igual)", () => {
    const linha = IMPORTACOES.colaboradores.exportar({ nome: "Ana", cpf: "1", especialidades: ["VRF", "Chiller"] }, { cargo: [] });
    expect(linha.especialidades).toBe("VRF; Chiller");
    expect(lerEspecialidades(linha.especialidades, [])).toEqual(["VRF", "Chiller"]);
  });
});

describe("item 15 — e-mail repetido na própria planilha", () => {
  it("colaboradores: a 2ª linha com o mesmo e-mail (sem diferença de maiúsculas) vira erro; e-mail vazio não conta", () => {
    const tabela = [["nome", "cpf", "telefone", "email"],
      ["Ana", CPF_A, TEL, "ana@clima.ficticio"], ["Bia", CPF_B, TEL, " ANA@clima.ficticio "], ["Rt", CPF_RT, "", ""], ["Tec", CPF_TEC, "", ""]];
    const a = analisar(tabela, IMPORTACOES.colaboradores, ctx());
    const l = (n: number) => a.linhas.find((x) => x.linha === n)!;
    expect(l(2).status).toBe("criar");
    expect(l(3)).toMatchObject({ status: "erro", erros: ["email: o mesmo e-mail da linha 2. O e-mail é login (app ou portal) e não pode repetir."] });
    expect([l(4).status, l(5).status]).toEqual(["atualizar", "atualizar"]);
    expect(a.resumo).toMatchObject({ criar: 1, atualizar: 2, erros: 1 });
  });
  it("contatos: o mesmo e-mail em clientes diferentes também é barrado (o principal repetido continua barrado)", () => {
    const c: ContextoImportacao = { existentes: new Map(), refs: {}, podeAtualizar: true, mapas: { clientes: new Map([["11222333000181", "c1"], ["11444777000161", "c2"]]) } };
    const tabela = [["cnpj_cpf", "nome", "email", "principal"],
      ["11.222.333/0001-81", "Marta", "marta@hospital.ficticio", "Sim"], ["11.444.777/0001-61", "Marta Soares", "Marta@Hospital.ficticio", ""],
      ["11.222.333/0001-81", "Jonas", "jonas@hospital.ficticio", "Sim"]];
    const a = analisar(tabela, IMPORTACOES.contatos, c);
    const l = (n: number) => a.linhas.find((x) => x.linha === n)!;
    expect(l(2).status).toBe("criar");
    expect(l(3).erros.join(" ")).toMatch(/o mesmo e-mail da linha 2/);
    expect(l(4).erros.join(" ")).toMatch(/principal: a linha 2 já marca/);
  });
  it("a regra pura: só as linhas com e-mail, a 1ª vale", () => {
    const m = emailRepetidoNaPlanilha([
      { linha: 2, status: "criar", rotulo: "", erros: [], valores: {}, dados: { email: "a@x.ficticio" } },
      { linha: 3, status: "criar", rotulo: "", erros: [], valores: {}, dados: {} },
      { linha: 4, status: "atualizar", rotulo: "", erros: [], valores: {}, dados: { email: "A@X.ficticio" } },
      { linha: 5, status: "criar", rotulo: "", erros: [], valores: {}, dados: { email: "a@x.ficticio" } },
    ]);
    expect([...m.keys()]).toEqual([4, 5]);
  });
});
