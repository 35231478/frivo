/**
 * O primeiro dia do técnico: o caminho para liberar a permissão é o do celular dele, e o script que guarda o pedido de
 * instalação vale nas telas de entrada e no app.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comoLiberar, type PermissaoDoCelular } from "@/lib/tecnico/liberar-permissao";
import { SCRIPT_INSTALACAO } from "@/lib/pwa/instalacao";
import { comoInstalar, listaPrimeiroAcesso, passosDoGuia, REGRAS_PRIMEIRO_ACESSO_PADRAO } from "@/lib/tecnico/primeiro-acesso";

const TIPOS: PermissaoDoCelular[] = ["camera", "localizacao", "notificacoes"];

describe("comoLiberar", () => {
  it("no Android: o ícone do endereço na aba, as configurações do celular no app instalado", () => {
    for (const t of TIPOS) {
      expect(comoLiberar(t, { iphone: false, instalado: false })).toMatch(/^Toque no ícone ao lado do endereço: Permissões › /);
      expect(comoLiberar(t, { iphone: false, instalado: true })).toMatch(/^Nas configurações do celular: Apps › Frivo › /);
    }
  });
  it("no iPhone: nunca fala do caminho do Android", () => {
    for (const t of TIPOS) for (const instalado of [true, false]) expect(comoLiberar(t, { iphone: true, instalado })).not.toMatch(/Permissões|configurações do celular/);
    expect(comoLiberar("camera", { iphone: true, instalado: true })).toMatch(/abra de novo pelo ícone/);
  });
});

describe("instalar", () => {
  it("o iPhone avisa que o app instalado pede a entrada de novo", () => {
    expect(comoInstalar(true)).toMatch(/entre com o e-mail e a senha/);
    expect(comoInstalar(false)).not.toMatch(/Safari/);
  });
  it("no Safari do iPhone o passo das notificações recomendado não aparece (só o app instalado recebe); o obrigatório, sim", () => {
    const situacoes = { dados: "feito", senha: "feito", assinatura: "feito", localizacao: "feito", camera: "feito", lgpd: "feito", pix: "feito", foto: "feito", instalar: "falta", notificacoes: "falta" } as const;
    const lista = (modo: "RECOMENDADO" | "OBRIGATORIO") => listaPrimeiroAcesso({ ...REGRAS_PRIMEIRO_ACESSO_PADRAO, itens: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO.itens, notificacoes: modo } }, situacoes, { pix: true });
    expect(passosDoGuia(lista("RECOMENDADO"), { semPush: true }).map((i) => i.item)).toEqual(["instalar"]);
    expect(passosDoGuia(lista("RECOMENDADO")).map((i) => i.item)).toEqual(["instalar", "notificacoes"]);
    expect(passosDoGuia(lista("OBRIGATORIO"), { semPush: true }).map((i) => i.item)).toEqual(["instalar", "notificacoes"]);
  });
  it("o script guarda o pedido e avisa a tela; as telas de entrada e o app o carregam", () => {
    const janela = new EventTarget() as EventTarget & { __frivoInstalar?: unknown; __frivoInstalado?: boolean };
    let avisos = 0; janela.addEventListener("frivo:instalacao", () => { avisos++; });
    new Function("window", SCRIPT_INSTALACAO)(janela);
    expect(janela.__frivoInstalar).toBeNull();
    const e = new Event("beforeinstallprompt", { cancelable: true });
    janela.dispatchEvent(e);
    expect([janela.__frivoInstalar === e, e.defaultPrevented, avisos]).toEqual([true, true, 1]);
    new Function("window", SCRIPT_INSTALACAO)(janela); // a segunda tela não apaga o que a primeira guardou
    expect(janela.__frivoInstalar).toBe(e);
    janela.dispatchEvent(new Event("appinstalled"));
    expect([janela.__frivoInstalar, janela.__frivoInstalado, avisos]).toEqual([null, true, 2]);
    for (const f of ["app/(auth)/layout.tsx", "app/tecnico/page.tsx"]) expect(readFileSync(f, "utf8")).toContain("<GuardarInstalacao />");
  });
});
