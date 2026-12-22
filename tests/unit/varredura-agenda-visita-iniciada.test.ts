/**
 * VO-38 (varredura de 22/12): a Agenda deixava arrastar a visita que já começou (em andamento ou concluída) de uma OS
 * ainda aberta. A rota aceitava (200), mudava a data da visita concluída e avisava o técnico de "OS reagendada". A Linha
 * do tempo, que move a mesma visita, recusa ("Esta atividade já começou"). Agora a Agenda segue a mesma regra no cartão,
 * na rota e na gaveta "Editar a OS".
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cartaoTravado, visitaIniciada } from "@/lib/calendario/travas";

const ler = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("Agenda: visita que já começou não se arrasta (VO-38)", () => {
  it("o cartão trava pela OS encerrada ou pela visita iniciada", () => {
    expect(cartaoTravado({ status: "AGENDADA", atividadeStatus: "AGENDADA" })).toBe(false);
    expect(cartaoTravado({ status: "EM_ANDAMENTO", atividadeStatus: "CONCLUIDA" })).toBe(true);
    expect(cartaoTravado({ status: "EM_ANDAMENTO", atividadeStatus: "EM_ANDAMENTO" })).toBe(true);
    expect(cartaoTravado({ status: "CONCLUIDA", atividadeStatus: null })).toBe(true);
    // OS sem visita (pela data prevista) continua arrastável
    expect(cartaoTravado({ status: "ABERTA", atividadeStatus: null })).toBe(false);
    expect(visitaIniciada({ atividadeStatus: undefined })).toBe(false);
  });

  it("a rota do arrastar recusa a visita que não está agendada, com a mensagem da Linha do tempo", () => {
    const rota = ler("app/api/ordens/[id]/route.ts");
    expect(rota).toMatch(/ativ\.status !== "AGENDADA"\) return erroNoCampo\("visitaData", MSG_JA_COMECOU\)/);
  });

  it("a página manda a situação da visita para o cartão e a gaveta trava o dia", () => {
    expect(ler("app/(dashboard)/calendario/page.tsx")).toMatch(/atividadeStatus: ativ\?\.status \?\? null/);
    expect(ler("components/os/central/editar-os.tsx")).toMatch(/daVisita\.status !== "AGENDADA" \? MSG_JA_COMECOU/);
  });
});
