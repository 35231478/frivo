/**
 * PMOC grande (22/12): 200 equipamentos em 12 locais, o ano gerado de uma vez (144 OS, 2400 execuções).
 *  - VO-60: dois "Publicar" ao mesmo tempo gravavam "Plano publicado" duas vezes no histórico. A troca de situação
 *    agora é condicional (só quem mudou registra); as OS já não duplicavam (a trava do cronograma).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rota = readFileSync("app/api/pmocs/[id]/route.ts", "utf8");

describe("VO-60 — publicar duas vezes ao mesmo tempo", () => {
  it("a situação muda com uma condição: só quem achou a situação antiga muda", () => {
    expect(rota).toMatch(/const mudouStatus = d\.status !== existente\.status\s+&& \(await prisma\.pmoc\.updateMany\(\{ where: \{ id, empresaId, status: existente\.status \}, data: \{ status: d\.status \} \}\)\)\.count === 1;/);
  });
  it("o histórico de publicação (e o aviso de outro plano no local) sai só de quem mudou", () => {
    expect(rota).toMatch(/if \(mudouStatus\) await registrarHistorico\(prisma, \{ pmocId: id, usuarioId, acao: d\.status === "PUBLICADO" \? "Plano publicado"/);
    expect(rota).toMatch(/if \(avisos\.length && mudouStatus\) await registrarHistorico\(/);
    expect(rota).not.toMatch(/if \(d\.status !== existente\.status\) await registrarHistorico/);
  });
  it("a troca condicional vem antes da gravação completa e das OS geradas", () => {
    const i = rota.indexOf("const mudouStatus"), u = rota.indexOf("await prisma.pmoc.update({"), g = rota.indexOf("await gerarAoSalvar(id");
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(u);
    expect(u).toBeLessThan(g);
  });
});
