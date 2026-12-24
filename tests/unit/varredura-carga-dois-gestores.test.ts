/**
 * Carga com dois gestores (22/12, docs/varredura/caca-carga-agenda.md):
 *  - VO-44: arrastar na Linha do tempo com a tela velha (outra pessoa já mudou o técnico ou o dia) é recusado e a tela
 *    recarrega; antes, o técnico novo entrava junto com o que já estava lá e a resposta era "ok";
 *  - VO-45: conferir o conflito e gravar acontecem juntos, com a visita e o dia de cada executor travados.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MSG_LINHA_MUDOU, telaVelha, trocaDeTecnico } from "@/lib/linha-do-tempo/regras";

const ler = (p: string) => readFileSync(p, "utf8");

describe("VO-44 — tela velha na Linha do tempo", () => {
  const atual = { diaAtual: "2026-12-29", executores: ["carga1"] };
  it("a barra saiu da linha de quem ainda executa, no mesmo dia: segue", () => {
    expect(telaVelha(atual, { dia: "2026-12-29", de: "carga1" })).toBe(false);
  });
  it("outra pessoa já passou a visita para outro técnico: recusa", () => {
    expect(telaVelha(atual, { dia: "2026-12-29", de: "diego" })).toBe(true);
  });
  it("outra pessoa já passou a visita para outro dia: recusa", () => {
    expect(telaVelha({ ...atual, diaAtual: "2026-12-30" }, { dia: "2026-12-29", de: "carga1" })).toBe(true);
  });
  it("a barra estava em Sem técnico e a visita já tem alguém: recusa; ainda sem ninguém: segue", () => {
    expect(telaVelha(atual, { dia: "2026-12-29", de: null })).toBe(true);
    expect(telaVelha({ diaAtual: "2026-12-29", executores: [] }, { dia: "2026-12-29", de: null })).toBe(false);
  });
  it("por que recusar: com a origem velha, o técnico novo entrava junto com o que já estava lá", () => {
    expect(trocaDeTecnico({ tecnicoIds: ["carga1"], responsavelId: "carga1" }, "diego", "carga3").tecnicoIds).toEqual(["carga3", "carga1"]);
  });
  it("a rota responde 409 MUDOU antes de gravar e a tela recarrega com o aviso", () => {
    // A regra mora em lib/despacho/mover-server (a mesma da troca em lote); a rota pede a conferência da tela
    const regra = ler("lib/despacho/mover-server.ts");
    expect(regra).toMatch(/if \(p\.conferirTela && telaVelha\(/);
    expect(regra).toMatch(/falha\(409, MSG_LINHA_MUDOU, \{ codigo: "MUDOU" \}\)/);
    expect(ler("app/api/linha-do-tempo/mover/route.ts")).toMatch(/conferirTela: true/);
    const tela = ler("components/linha-do-tempo/linha-do-tempo.tsx");
    expect(tela).toMatch(/r\.status === 409 && d\.codigo === "MUDOU"\) \{ toast\(d\.erro, "erro"\); setPedido\(null\); atualizar\(\); return; \}/);
    expect(MSG_LINHA_MUDOU).not.toMatch(/você|!/i);
  });
});

describe("VO-45 — conflito conferido e gravado juntos", () => {
  const rota = ler("lib/despacho/mover-server.ts");
  it("trava a visita e o dia de cada executor (em ordem, sem deadlock) antes de conferir", () => {
    expect(rota).toMatch(/SELECT id FROM atividades_os WHERE id = \$\{atividadeId\} FOR UPDATE/);
    expect(rota).toMatch(/await travarVisitaNoDia\(tx, ativ\.id, executores, dia\);/);
    expect(rota).toMatch(/for \(const t of \[\.\.\.new Set\(executores\)\]\.sort\(\)\) await tx\.\$executeRaw`SELECT pg_advisory_xact_lock\(hashtext\(\$\{`agenda-dia:\$\{t\}:\$\{dia\}`\}\)\)`/);
  });
  it("a conferência usa a transação (vê o que o outro acabou de gravar) e confere de novo a visita travada", () => {
    expect(rota).toMatch(/visitasDosTecnicosNoDia\(tx, empresaId, executores/);
    expect(rota).toMatch(/if \(!agora \|\| agora\.status !== "AGENDADA" \|\| \[\.\.\.deNovo\]\.sort\(\)\.join\(\) !== \[\.\.\.atuais\]\.sort\(\)\.join\(\)/);
    expect(rota).not.toMatch(/visitasDosTecnicosNoDia\(prisma,/);
  });
});
