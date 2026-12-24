// O robô abre as telas de detalhe a que nenhum link leva: cada padrão de registros.mjs é uma rota de verdade.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PADROES_COM_REGISTRO } from "../robo/registros.mjs";
import { descobrirRotas } from "../robo/rotas.mjs";

describe("registros do robô", () => {
  it("todo padrão existe em app/ (renomear a tela sem mudar aqui a deixaria fora da varredura)", () => {
    const rotas = new Set(descobrirRotas(path.resolve(__dirname, "../../app")).map((r: { padrao: string }) => r.padrao));
    expect(PADROES_COM_REGISTRO.filter((p: string) => !rotas.has(p))).toEqual([]);
  });
});
