/** O primeiro dia da empresa: a planilha com o zero de discagem ("062999110008") entrava crua, sem aviso e sem WhatsApp */
import { describe, expect, it } from "vitest";
import { IMPORTACOES, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";
import { semZeroDeDiscagem } from "@/lib/importacao/telefones";
import { telefoneParaMostrar } from "@/lib/cadastros/registro";

const ctx = (extra = {}) => ({ existentes: new Map(), refs: {}, podeAtualizar: true, mapas: {}, ...extra }) as any;
const ler = (e: EntidadeImportacao, t: string[][], extra = {}) => analisar(t, IMPORTACOES[e], ctx(extra)).linhas;

describe("zero de discagem no telefone importado", () => {
  it("sai do celular e do fixo, com ou sem pontuação", () => {
    expect(["062999110008", "062 99911-0008", "(062) 99911-0008", "0 62 99911 0008"].map(semZeroDeDiscagem)).toEqual(Array(4).fill("(62) 99911-0008"));
    expect(semZeroDeDiscagem("(062) 3201-1000")).toBe("(62) 3201-1000");
    expect(semZeroDeDiscagem("062 3201-1000 / 062 99911-0008")).toBe("(62) 3201-1000 / (62) 99911-0008");
  });
  it("0800, sem DDD, de fora, com texto e sem zero ficam como estão", () => {
    for (const t of ["0800 123 4567", "0300 789 1234", "99911-0008", "+55 62 99911-0008", "62 99911-0008", "(062) 3201-1000 ramal 12", "4004-1234", "", "0999"]) expect(semZeroDeDiscagem(t), t).toBe(t);
  });
  it("cliente, fornecedor e colaborador entram com o número a partir do DDD, sem aviso", () => {
    const [c] = ler("clientes", [["nome", "telefone", "celular"], ["João Batista", "062 3201-1000", "062999110008"]]);
    expect([c.status, c.avisos ?? [], c.dados?.telefone, c.dados?.celular]).toEqual(["criar", [], "(62) 3201-1000", "(62) 99911-0008"]);
    expect(telefoneParaMostrar(String(c.dados?.celular))).toBe("(62) 99911-0008");
    const [f] = ler("fornecedores", [["nome", "telefone"], ["Posto", "062999110009"]]);
    expect(f.dados?.telefone).toBe("(62) 99911-0009");
    const [t] = ler("colaboradores", [["nome", "cpf", "telefone", "funcao"], ["Rafael Souza", "111.444.777-35", "062999110010", "Técnico"]]);
    expect(t.dados?.telefone).toBe("(62) 99911-0010");
  });
  it("dois números na célula: cada um no seu campo", () => {
    const [c] = ler("clientes", [["nome", "telefone"], ["Padaria", "062 3201-1000 / 062 99911-0008"]]);
    expect([c.dados?.telefone, c.dados?.celular]).toEqual(["(62) 3201-1000", "(62) 99911-0008"]);
  });
  it("sem DDD continua com o aviso", () => {
    expect(ler("clientes", [["nome", "telefone"], ["Padaria", "99911-0008"]])[0].avisos).toEqual(["telefone: “99911-0008” está sem o DDD."]);
  });
});
