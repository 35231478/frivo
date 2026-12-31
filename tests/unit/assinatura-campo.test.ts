/**
 * Ensaio de venda: a assinatura do Frivo passa da carência com o técnico no meio da OS. A empresa fica somente leitura,
 * mas a OS que já começou segue até a conclusão pelo app do colaborador; só a OS nova espera.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRESETS, comMarcaDoCampo, comMarcaSomenteLeitura, pode } from "@/lib/permissoes";
import { ROTAS_DO_CAMPO, decisaoAssinatura } from "@/lib/assinatura/bloqueio";
import { inicioBloqueado, osJaComecou } from "@/lib/tecnico/assinatura-pendente";
import { acaoPrincipalDaOs, type EntradaAcaoOs } from "@/lib/tecnico/acao-os";
import { precisaRecarregar } from "@/components/tecnico/acesso-na-sincronizacao";

const RAIZ = path.resolve(__dirname, "../..");
const bloqueada = { assinaturaBloqueada: true };

describe("as permissões no app do colaborador", () => {
  const T = PRESETS.TECNICO, comTudo = { ...T, ordens: { ...T.ordens, visualizar: true, editar: true, concluir: true, criar: true, reabrir: true, enviarRelatorio: true }, estoque: { contar: true } };
  const marcada = comMarcaSomenteLeitura(comTudo), campo = comMarcaDoCampo(marcada);
  it("registrar e concluir a OS continuam; criar, reabrir, relatório e contagem não", () => {
    expect(pode(marcada, "ordens", "concluir", "TECNICO")).toBe(false);
    for (const a of ["editar", "concluir"] as const) expect(pode(campo, "ordens", a, "TECNICO"), a).toBe(true);
    for (const a of ["criar", "reabrir", "enviarRelatorio"] as const) expect(pode(campo, "ordens", a, "TECNICO"), a).toBe(false);
    expect(pode(campo, "estoque", "contar", "TECNICO")).toBe(false);
    // O administrador que atende em campo segue a mesma regra
    expect(pode(campo, "ordens", "concluir", "ADMIN")).toBe(true);
    expect(pode(campo, "clientes", "criar", "ADMIN")).toBe(false);
  });
  it("não dá a ninguém o que o perfil não tem, e sem atraso nada muda", () => {
    const soVe = comMarcaDoCampo(comMarcaSomenteLeitura({ ordens: { visualizar: true } }));
    expect(pode(soVe, "ordens", "concluir", "TECNICO")).toBe(false);
    expect(comMarcaDoCampo(comTudo)).toBe(comTudo);
    // A marca do campo sozinha não abre nada
    expect(pode({ _campo: { visualizar: true } }, "ordens", "concluir", "TECNICO")).toBe(false);
  });
});

describe("o portão do middleware", () => {
  it("a fila do app passa; criar OS pelo app e o escritório continuam recusados", () => {
    expect(decisaoAssinatura("/api/tecnico/sync", "POST", bloqueada)).toBeNull();
    expect(decisaoAssinatura("/api/tecnico/atividades/a1/recado", "PUT", bloqueada)).toBeNull();
    for (const r of ["/api/tecnico/ordens", "/api/ordens/1", "/api/clientes", "/api/tecnico/sync-falso"]) expect(decisaoAssinatura(r, "POST", bloqueada), r).toEqual({ tipo: "grava", api: true });
  });
  it("toda rota do app que grava foi decidida: ou continua no campo, ou é a que cria OS, a que pergunta à IA ou a que assina documento", () => {
    const rotas: string[] = [];
    const andar = (d: string) => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) andar(p); else if (n === "route.ts" && /export (async function|const) (POST|PUT|PATCH|DELETE)/.test(readFileSync(p, "utf8"))) rotas.push("/" + path.relative(RAIZ, d).replace(/^app\//, "")); } };
    andar(path.join(RAIZ, "app/api/tecnico"));
    expect(rotas.length).toBeGreaterThan(10);
    // A pergunta à Frivo IA (#2228) tem custo e não registra serviço: para com a assinatura, como a do escritório
    // Assinar documento da empresa não é da OS em andamento: para com a assinatura, como no escritório
    expect(rotas.filter((r) => decisaoAssinatura(r, "POST", bloqueada)).sort()).toEqual(["/api/tecnico/documentos/[id]/assinar", "/api/tecnico/documentos/[id]/visto", "/api/tecnico/ordens", "/api/tecnico/perguntar"]);
    for (const r of ROTAS_DO_CAMPO) expect(rotas.some((x) => x.startsWith(r)), r).toBe(true);
  });
});

describe("a tela: só a OS que não começou espera", () => {
  const aviso = { em: "2027-02-09T12:00:00Z" } as never;
  const base: EntradaAcaoOs = { previa: true, aCaminho: false, avisarCliente: true, aguardandoPedido: false, encerrada: false, naoConcluida: false, pausada: false, aConferir: 0, proximoEquipamento: null, podeConcluir: false };
  it("começou = saiu de Agendada, ou já tocou A caminho ou Cheguei", () => {
    expect(osJaComecou("AGENDADA", null)).toBe(false);
    expect(osJaComecou("AGENDADA", { A_CAMINHO: aviso })).toBe(true);
    expect(osJaComecou("AGENDADA", { CHEGOU: aviso })).toBe(true);
    expect(osJaComecou("EM_ANDAMENTO", null)).toBe(true);
    expect([inicioBloqueado(true, false), inicioBloqueado(true, true), inicioBloqueado(false, false), inicioBloqueado(undefined, false)]).toEqual([true, false, false, false]);
  });
  it("a nova mostra o motivo no lugar do Cheguei; a em andamento, de outro dia ou pausada, segue com os botões", () => {
    expect(acaoPrincipalDaOs({ ...base, inicioBloqueado: true })).toEqual({ tipo: "assinatura-pendente" });
    expect(acaoPrincipalDaOs({ ...base, inicioBloqueado: false })).toEqual({ tipo: "cheguei", aCaminho: true });
    expect(acaoPrincipalDaOs({ ...base, previa: false, pausada: true, inicioBloqueado: true })).toEqual({ tipo: "retomar" });
    expect(acaoPrincipalDaOs({ ...base, previa: false, podeConcluir: true, inicioBloqueado: true })).toEqual({ tipo: "concluir", pronto: true });
  });
});

describe("a página do app acompanha o bloqueio e o pagamento", () => {
  const T = PRESETS.TECNICO, travada = comMarcaSomenteLeitura(T);
  it("bloqueou ou pagou: recarrega uma vez; já com o acesso de agora: não fica recarregando", () => {
    const sessao = (permissoes: unknown) => ({ user: { role: "TECNICO", permissoes, acessoMudou: false } });
    expect(precisaRecarregar(sessao(travada), { role: "TECNICO", permissoes: T })).toBe(true);
    expect(precisaRecarregar(sessao(travada), { role: "TECNICO", permissoes: comMarcaDoCampo(travada)! })).toBe(false);
    expect(precisaRecarregar(sessao(T), { role: "TECNICO", permissoes: comMarcaDoCampo(travada)! })).toBe(true);
  });
});
