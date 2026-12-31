/**
 * DECISÕES DA VARREDURA DO CHAT — as regras puras (dados fictícios):
 *  - D1: quem tem só Conversas (atende um setor, sem OS) pode receber o aviso do chat;
 *  - D3: o chat e o "A caminho"/"Cheguei" não marcam o início da atividade; o serviço, sim;
 *  - D7: Enter envia com teclado físico (ponteiro fino), Shift+Enter quebra a linha; sem teclado físico, Enter quebra.
 */
import { describe, expect, it } from "vitest";
import { tiposDoUsuario } from "@/lib/push/tipos";
import { montarPermissoes } from "@/lib/permissoes";
import { iniciaAtividade, NAO_INICIAM } from "@/lib/tecnico/offline/trava";
import { enterEnvia, temTecladoFisico } from "@/lib/chat/regras";

describe("D1: o aviso do chat", () => {
  it("quem atende um setor com Conversas, sem OS › Visualizar, vê e liga o aviso do chat; sem as duas, não", () => {
    const tipos = (p: unknown) => tiposDoUsuario({ permissoes: p as any, role: "OPERADOR", restrito: false }).map((t) => t.id);
    expect(tipos(montarPermissoes({ conversas: ["visualizar"] }))).toContain("OS_COMENTARIO");
    expect(tipos(montarPermissoes({ ordens: ["visualizar"] }))).toContain("OS_COMENTARIO");
    expect(tipos(montarPermissoes({ clientes: ["visualizar"] }))).not.toContain("OS_COMENTARIO");
  });
});

describe("D3: o que marca o início da atividade agendada", () => {
  it("a mensagem, o equipamento da foto do chat e o A caminho/Cheguei, não; o checklist e a foto do serviço, sim", () => {
    expect([...NAO_INICIAM].sort()).toEqual(["assumirVisita", "avisarEtiquetaInativa", "avisoCliente", "comentario", "devolverVisita", "fotoChatEquipamento", "passarEtiquetaQr", "presentes"]);
    expect(iniciaAtividade([{ tipo: "comentario" }])).toBe(false);
    expect(iniciaAtividade([{ tipo: "fotoChatEquipamento" }, { tipo: "avisoCliente" }])).toBe(false);
    expect(iniciaAtividade([{ tipo: "resposta" }])).toBe(true);
    expect(iniciaAtividade([{ tipo: "comentario" }, { tipo: "foto" }])).toBe(true);
  });
});

describe("D7: o Enter do campo de mensagem", () => {
  const media = (fino: boolean) => (consulta: string) => ({ matches: consulta === "(any-pointer: fine)" && fino });
  it("teclado físico: o computador (ponteiro fino, mesmo com tela de toque); o celular não", () => {
    expect(temTecladoFisico(media(true))).toBe(true);
    expect(temTecladoFisico(media(false))).toBe(false);
    expect(temTecladoFisico(undefined)).toBe(false);
  });
  it("Enter envia com teclado físico; Shift+Enter e a composição (acentos, IME) não; sem teclado físico, nunca", () => {
    expect(enterEnvia({ key: "Enter", shiftKey: false }, true)).toBe(true);
    expect(enterEnvia({ key: "Enter", shiftKey: true }, true)).toBe(false);
    expect(enterEnvia({ key: "Enter", shiftKey: false, isComposing: true }, true)).toBe(false);
    expect(enterEnvia({ key: "Enter", shiftKey: false }, false)).toBe(false);
    expect(enterEnvia({ key: "a", shiftKey: false }, true)).toBe(false);
  });
});
