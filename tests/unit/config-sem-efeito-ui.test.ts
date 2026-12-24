// @vitest-environment happy-dom
/**
 * D4 e D5 (Edione, 07/12): opções que nenhuma regra lê saem da tela. As colunas ficam no banco e o valor
 * gravado volta igual ao salvar (a tela manda a configuração inteira de volta).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let raiz: Root | undefined;
afterEach(() => { act(() => raiz?.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(el: any) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
  return caixa;
}

const SEM_EFEITO_PREFERENCIAS = [
  "Exigir foto para concluir OS", "Permitir OS sem contrato vinculado", "Exigir questionário preenchido para concluir OS",
  "Permitir técnico editar OS após concluída", "Notificar cliente por", "Mostrar mapa no cadastro de cliente",
  "Mostrar distância da empresa", "Mostrar card de técnico mais próximo",
];

describe("D4: Preferências sem as opções que nada lê", () => {
  it("as 11 opções saem; as que funcionam ficam; salvar manda só o que a tela mostra", async () => {
    const corpo: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { corpo.push(JSON.parse(String(init?.body ?? "{}"))); return new Response("{}", { status: 200 }); }));
    const { ConfiguracoesClient } = await import("@/components/forms/configuracoes-client");
    const config: any = {
      issAliquota: 0, osExigirFoto: true, osPermitirSemContrato: false, notifEmailAbrirOs: true, mostrarMapa: true,
      osExigirPrestacaoMaterial: false, osAndamentoAoVivo: true, aceitePedirAvaliacao: true, osPrevistoDoOrcamento: true,
    };
    // 22/12: as Preferências viraram três telas; nenhuma mostra opção sem efeito
    for (const parte of ["clientes", "materiais", "os"]) {
      const c = await montar(createElement(ConfiguracoesClient as any, { empresa: { nome: "X" }, config, parte }));
      for (const t of SEM_EFEITO_PREFERENCIAS) expect(c.textContent, t).not.toContain(t);
      if (parte !== "os") continue;
      expect(c.textContent).toContain("Exigir prestação de contas de material para concluir a OS");
      await act(async () => { (c.querySelector("[data-salvar-preferencias]") as HTMLButtonElement).click(); });
    }
    // Cada tela manda só o que mostra: o resto da configuração fica como está no banco
    const { antes, ...salvo } = corpo[0];
    const daTela = ["aceitePedirAvaliacao", "osAndamentoAoVivo", "osExigirPrestacaoMaterial", "osPrevistoDoOrcamento"];
    expect(Object.keys(salvo).sort()).toEqual(daTela);
    expect(Object.keys(antes).sort(), "o que a tela abriu, para conferir se outra pessoa mudou").toEqual(daTela);
  });
});

describe("D5: E-mail sem as notificações que ninguém envia", () => {
  it("saem relatório/medição ao gerar, lembrete de vencimento (e os dias), cobrança vencida, OS aberta e contrato", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ativo: true, notifBoletoEmitido: true }), { status: 200 })));
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    const c = await montar(createElement(EmailConfigClient as any, {}));
    for (const t of ["Enviar relatório/medição ao gerar", "Lembrete de vencimento", "Cobrança vencida", "OS aberta", "Contrato para assinatura"]) {
      expect(c.textContent, t).not.toContain(t);
    }
    for (const t of ["Enviar boleto ao emitir", "Confirmação de pagamento", "Orçamento enviado"]) expect(c.textContent, t).toContain(t);
  });
});
