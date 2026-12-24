/**
 * OS igual ao Field, parte 6: a janela Compartilhar OS (Link da OS e Link de Assinatura), o Mais opções, Arquivar
 * atividades e o relatório do cliente (sem os formulários marcados Privado).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MOTIVO_SEM_LINK, lerCanal, linkDaOs, mensagemLinkDaOs, recadoDoCompartilhar, textoParaQuemVai } from "@/lib/os/ficha/compartilhar";
import { semFormulariosPrivados } from "@/lib/relatorio-os/privados";
import { mudancasDoArquivo } from "@/components/os/ficha/arquivar-atividades";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("Compartilhar OS: qual é o Link da OS", () => {
  it("o relatório (concluída) vem antes do Portal; sem nenhum, a janela diz quando sai", () => {
    expect(linkDaOs({ tokenRelatorio: "tk", portal: true, osId: "os1" })).toEqual({ tipo: "relatorio", caminho: "/relatorio/os/tk" });
    expect(linkDaOs({ tokenRelatorio: null, portal: true, osId: "os1" })).toEqual({ tipo: "portal", caminho: "/portal/chamados/os1" });
    expect(linkDaOs({ tokenRelatorio: null, portal: false, osId: "os1" })).toEqual({ tipo: "nenhum", motivo: MOTIVO_SEM_LINK });
  });

  it("a mensagem do WhatsApp, o canal e o recado", () => {
    expect(mensagemLinkDaOs({ contato: "Ana Souza", numeroOs: "1270", empresa: "Polar", url: "https://x/r", tipo: "relatorio" }))
      .toBe("Ana, segue o link para ver o relatório da OS 1270:\nhttps://x/r\n\nPolar");
    expect(mensagemLinkDaOs({ numeroOs: "OS-9", empresa: "Polar", url: "u", tipo: "portal" })).toContain("Segue o link para ver o andamento da OS-9");
    expect([lerCanal("email"), lerCanal("whatsapp"), lerCanal("sms"), lerCanal(undefined)]).toEqual(["email", "whatsapp", null, null]);
    expect(recadoDoCompartilhar("email", { emailEnviado: true, emailPara: "a@b.c" })).toEqual({ texto: "Enviado por e-mail para a@b.c." });
    expect(recadoDoCompartilhar("email", { emailEnviado: false, erroEmail: "sem e-mail" })).toEqual({ texto: "O e-mail não saiu: sem e-mail", tipo: "erro" });
    expect(recadoDoCompartilhar("whatsapp", { whatsappUrl: null }).tipo).toBe("erro");
    expect(recadoDoCompartilhar("email", { emailEnviado: true, emailPara: null })).toEqual({ texto: "Enviado por e-mail." }); // o técnico não vê o endereço
  });

  it("24/12: antes de enviar, para quem o e-mail vai", () => {
    expect(textoParaQuemVai({ cliente: "Clínica", emails: ["a@b.c"], motivo: null })).toBe("E-mail para Clínica: a@b.c.");
    expect(textoParaQuemVai({ cliente: "Clínica", emails: ["a@b.c", "d@e.f", "g@h.i"], motivo: null })).toBe("E-mail para Clínica: a@b.c e mais 2.");
    expect(textoParaQuemVai({ cliente: "Clínica", emails: [], motivo: "o cliente não tem e-mail para avisos de OS" })).toBe("Sem e-mail para Clínica: o cliente não tem e-mail para avisos de OS.");
  });

  it("a rota confere a empresa, o \"Ver só os próprios\" e a permissão (ver para copiar, editar para enviar) e registra no histórico", () => {
    const rota = fonte("app/api/ordens/[id]/compartilhar/route.ts");
    expect(rota.match(/escopoBarra\("ordem", id\)/g)?.length).toBe(2);
    expect(rota).toContain('guardaDoAceite(id, "visualizar")');
    expect(rota).toContain('guardaDoAceite(id, "editar")');
    const servidor = fonte("lib/os/compartilhar-server.ts");
    expect(servidor).toContain("where: { id: osId, empresaId: ator.empresaId }");
    expect(servidor).toContain("ACAO_COMPARTILHADA");
    expect(servidor).toContain("alteracoes: { destinatarios }");
    expect(fonte("lib/email-templates.ts")).toContain('tipo: "OS_LINK"');
  });

  it("o Link de Assinatura manda por um canal só quando a janela pede (?canal=)", () => {
    expect(fonte("app/api/ordens/[id]/aceite/enviar/route.ts")).toContain('canal === "email" || canal === "whatsapp"');
    const servidor = fonte("lib/os/aceite-server.ts");
    expect(servidor).toContain('so === "email" ? null : destino?.whatsapp ?? null');
    expect(servidor).toContain('so === "whatsapp" ? { motivo: "só pelo WhatsApp" } : await destinatariosDaOs(os)');
  });
});

describe("Arquivar atividades (Mais opções)", () => {
  it("só o que mudou: marcar arquiva, desmarcar desarquiva", () => {
    const ativs = [
      { id: "a1", titulo: "A", status: "AGENDADA", arquivadaEm: null },
      { id: "a2", titulo: "B", status: "CONCLUIDA", arquivadaEm: "2026-12-01T00:00:00Z" },
      { id: "a3", titulo: "C", status: "CONCLUIDA", arquivadaEm: null },
    ];
    expect(mudancasDoArquivo(ativs, new Set(["a1", "a2"]))).toEqual([{ id: "a1", arquivar: true }]);
    expect(mudancasDoArquivo(ativs, new Set(["a3"]))).toEqual([{ id: "a2", arquivar: false }, { id: "a3", arquivar: true }]);
    expect(mudancasDoArquivo(ativs, new Set(["a2"]))).toEqual([]);
  });
});

describe("Relatório do cliente sem os formulários marcados Privado", () => {
  const os = {
    atividades: [{
      id: "at1",
      respostas: [{ formularioId: "f1", v: 1 }, { formularioId: "f2", v: 2 }, { formularioId: null, v: 3 }],
      respostasEquipamento: [{ formularioId: "f3", equipamentoId: "e1" }, { formularioId: "f3", equipamentoId: "e2" }],
      checklistRespostas: [{ equipamentoId: "e1" }, { equipamentoId: "e2" }],
      fotosAtendimento: [{ equipamentoId: "e1", item: { texto: "Filtro" } }, { equipamentoId: "e1", item: null }, { equipamentoId: "e2", item: { texto: "x" } }],
    }],
  };

  it("tira o formulário da atividade, o do equipamento e o checklist marcados; o resto fica", () => {
    const r = semFormulariosPrivados(os, new Set(["fat:at1:f2", "feq:at1:e2:f3", "chk:at1:e1"]));
    const a = r.atividades[0];
    expect(a.respostas.map((x) => x.v)).toEqual([1, 3]);
    expect(a.respostasEquipamento.map((x) => x.equipamentoId)).toEqual(["e1"]);
    expect(a.checklistRespostas.map((x) => x.equipamentoId)).toEqual(["e2"]);
    expect(a.fotosAtendimento.map((x) => `${x.equipamentoId}:${!!x.item}`)).toEqual(["e1:false", "e2:true"]);
  });

  it("sem privado, nada muda; relatório único (21/12): o formulário Privado não entra no relatório para ninguém", () => {
    expect(semFormulariosPrivados(os, new Set())).toBe(os);
    const dados = fonte("lib/relatorio-os/dados.ts");
    expect(dados).toContain("const os = semFormulariosPrivados(carregada, await chavesPrivadas(osId, empresaId));");
    expect(dados).toContain("const os = semFormulariosPrivados(carregada, await chavesPrivadas(rel.ordemServicoId, rel.empresaId));");
    expect(dados).not.toContain("op.cliente");
    expect(fonte("app/(impressao)/ordens/[id]/relatorio/page.tsx")).not.toContain("searchParams.versao");
    expect(fonte("app/(publico)/relatorio/aceite/[token]/page.tsx")).not.toContain("cliente: true");
    expect(fonte("lib/relatorio-server.ts").match(/semFormulariosPrivados\(/g)?.length).toBe(2);
  });
});
