/**
 * Obra de 6 meses pelo escritório (22/12): o que a varredura corrigiu.
 *  - VO-46: duas pessoas salvando a anotação do mesmo dia no diário: a segunda apagava o texto da primeira sem aviso
 *    (as duas viam "Diário anotado."). Agora a tela manda a versão que abriu e o servidor recusa a que ficou velha.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MSG_NOTA_MUDOU, notaDiarioSchema, notaMudouNoMeio } from "@/lib/projetos/diario";

const ler = (p: string) => readFileSync(p, "utf8");

describe("VO-46 — anotação do diário com duas pessoas", () => {
  const gravada = new Date("2026-12-22T14:03:00.123Z");
  it("a tela abriu a versão gravada: segue", () => {
    expect(notaMudouNoMeio("2026-12-22T14:03:00.123Z", gravada)).toBe(false);
  });
  it("outra pessoa salvou depois que a tela abriu: recusa", () => {
    expect(notaMudouNoMeio("2026-12-22T13:00:00.000Z", gravada)).toBe(true);
  });
  it("a tela abriu o dia sem anotação e outra pessoa anotou no meio: recusa", () => {
    expect(notaMudouNoMeio(null, gravada)).toBe(true);
    expect(notaMudouNoMeio(null, null)).toBe(false);
  });
  it("a tela abriu uma anotação que outra pessoa apagou no meio: recusa", () => {
    expect(notaMudouNoMeio("2026-12-22T14:03:00.123Z", null)).toBe(true);
  });
  it("sem a versão (quem escolhe o dia na hora), não confere", () => {
    expect(notaMudouNoMeio(undefined, gravada)).toBe(false);
    const p = notaDiarioSchema.parse({ dia: "2026-12-22", clima: "ENSOLARADO" });
    expect(p.base).toBeUndefined();
    expect(notaDiarioSchema.parse({ dia: "2026-12-22", base: null }).base).toBeNull();
  });
  it("o servidor trava o dia e responde 409; a tela manda a versão que abriu", () => {
    const srv = ler("lib/projetos/diario-server.ts");
    expect(srv).toMatch(/pg_advisory_xact_lock\(hashtext\(\$\{`projeto-diario:\$\{projetoId\}:\$\{d\.dia\}`\}\)\)/);
    expect(srv).toMatch(/if \(notaMudouNoMeio\(d\.base, atual\?\.atualizadoEm\)\) throw new ErroProjeto\(null, MSG_NOTA_MUDOU, 409\)/);
    const tela = ler("components/projetos/projeto-diario.tsx");
    expect(tela).toMatch(/\.\.\.\(escolherDia \? \{\} : \{ base: nota\?\.atualizadoEm \?\? null \}\)/);
  });
  it("o aviso segue o tom da casa", () => {
    expect(MSG_NOTA_MUDOU).not.toMatch(/você|!|por favor/i);
    expect(MSG_NOTA_MUDOU.split(/\s+/).length).toBeLessThanOrEqual(25);
  });
});
