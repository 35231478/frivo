/**
 * VO-39 (varredura de 22/12): reagendar uma visita pela Agenda (arrastar o cartão ou mudar o dia na gaveta "Editar a OS")
 * para cima de outra visita do mesmo técnico passava calado: 200, dois atendimentos no mesmo horário. A Linha do tempo,
 * que move a mesma visita, recusa com 409 e pergunta ("Mover mesmo assim"). Agora a rota do arrastar faz a mesma conta e
 * as duas telas perguntam antes de mover.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { conflitosNoHorario, textoDoConflito } from "@/lib/linha-do-tempo/regras";

const ler = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("Agenda: conflito de horário ao reagendar (VO-39)", () => {
  it("a conta é a da Linha do tempo: sobrepor uma visita de 14:30 com 60 min é conflito; encostar não é", () => {
    const outras = [{ id: "b", inicioMin: 14 * 60 + 30, duracaoMin: 60, rotulo: "OS-1245" }];
    expect(conflitosNoHorario(outras, 14 * 60 + 30, 60).map(textoDoConflito)).toEqual(["OS-1245 às 14:30"]);
    expect(conflitosNoHorario(outras, 15 * 60 + 30, 60)).toEqual([]);
    expect(conflitosNoHorario(outras, 13 * 60 + 30, 60)).toEqual([]);
  });

  it("a rota do arrastar recusa com 409 e a lista, e aceita com confirmarConflito", () => {
    const rota = ler("app/api/ordens/[id]/route.ts");
    expect(rota).toMatch(/conflitosDosExecutores\(tx, empresaId, \{ executores, quando, duracaoMin: ativ.duracaoMin, exceto: ativ.id \}\)/);
    expect(rota).toMatch(/if \(conflitos\.length && body\?\.confirmarConflito !== true\) return/);
    expect(rota).toMatch(/Conflito de horário: \$\{conflitos\.join\(", "\)\}\.`, conflitos \}, \{ status: 409 \}/);
    // a visita "sem horário" não conflita (fica sem hora no dia)
    expect(rota).toMatch(/const conflitos = semHorario \? \[\] :/);
    // o histórico registra que o conflito foi confirmado
    expect(rota).toMatch(/com conflito de horário confirmado/);
  });

  it("o arrastar volta o cartão e pergunta; 'Mover mesmo assim' reenvia confirmando", () => {
    const grade = ler("components/calendario/calendario-grid.tsx");
    expect(grade).toMatch(/res\.status === 409 && Array\.isArray\(err\.conflitos\)/);
    expect(grade).toMatch(/voltarNaTela\(card, fromDay, destino\);\s*setConflito\(/);
    expect(grade).toMatch(/data-conflito-confirmar[\s\S]{0,200}reagendar\(c\.card, c\.fromDay, c\.destino, true\)/);
  });

  it("a gaveta avisa no campo; com o choque já avisado para o mesmo dia e hora, Salvar confirma", () => {
    const gaveta = ler("components/os/central/editar-os.tsx");
    expect(gaveta).toMatch(/conflitoConfirmado = conflitoAvisado === `\$\{dia\}\|\$\{hora\}` \|\|/);
    expect(gaveta).toMatch(/conflitoConfirmado \? \{ confirmarConflito: true \}/);
    expect(gaveta).toMatch(/Para mover mesmo assim, clique em Salvar de novo\./);
  });
});
