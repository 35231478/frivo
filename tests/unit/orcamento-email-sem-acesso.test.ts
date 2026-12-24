/**
 * O e-mail "cliente aprovou / recusou / pediu ajuste" leva o cliente e o valor do orçamento: só sai para o responsável
 * que ainda vê Orçamentos. Quem não vê o valor na tela não recebe por e-mail.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESETS } from "@/lib/permissoes";

const m = vi.hoisted(() => ({ criador: {} as Record<string, unknown>, enviar: vi.fn(async (..._: any[]) => ({ ok: true })) }));
vi.mock("@/lib/prisma", () => ({ prisma: { orcamento: { findUnique: vi.fn(async () => ({
  id: "o1", empresaId: "e1", codigo: "ORC-2026-0001", nome: "Troca de split", totalGeral: 1234.56, assinadoPor: "Rui", recusadoPor: "Rui", recusaMotivo: null,
  criadoPor: { id: "u1", email: "ana@x.test", nome: "Ana", ativo: true, role: "OPERADOR", ...m.criador },
  cliente: { nome: "Colégio Fictício", nomeFantasia: null }, empresa: { nome: "Clima Fictício" },
})) } } }));
vi.mock("@/lib/notificacoes-email/servidor", () => ({ enviarEmailAoUsuario: m.enviar }));
import { avisarResponsavel } from "@/lib/orcamentos/ciclo-server";

const perfil = (permissoes: unknown, ativo = true) => ({ perfilAcesso: { ativo, tipo: "PERSONALIZADO", permissoes } });
const RESPOSTAS = ["APROVADO", "RECUSADO", "AJUSTE"] as const;
const avisar = (r: (typeof RESPOSTAS)[number]) => avisarResponsavel("o1", r, { quem: "Rui", comentario: "Trocar a marca" });

describe("e-mail da resposta do orçamento", () => {
  beforeEach(() => { m.enviar.mockClear(); });

  it.each(RESPOSTAS)("%s: sai para quem vê Orçamentos e para o administrador", async (r) => {
    m.criador = perfil(PRESETS.ADMINISTRATIVO); expect((await avisar(r)).ok).toBe(true);
    m.criador = { role: "ADMIN", perfilAcesso: null }; expect((await avisar(r)).ok).toBe(true);
    expect(m.enviar).toHaveBeenCalledTimes(2);
  });
  it.each(RESPOSTAS)("%s: não sai para quem perdeu o acesso, ficou sem perfil ou tem o perfil inativo", async (r) => {
    for (const c of [perfil({ ordens: { visualizar: true } }), { perfilAcesso: null }, perfil(PRESETS.ADMINISTRATIVO, false)]) {
      m.criador = c; expect((await avisar(r)).ok).toBe(false);
    }
    expect(m.enviar).not.toHaveBeenCalled();
  });
});
