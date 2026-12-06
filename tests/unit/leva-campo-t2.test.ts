/**
 * Leva de campo 05/12, T2 (fotos, checklist e abas por tipo de OS): as regras puras de cada item.
 */
import { describe, expect, it } from "vitest";
import { depoisDaFoto, textoFotos } from "@/components/tecnico/camera-sequencia";
import { ETAPAS_EQUIPAMENTO, etapaInicial, etapasDoTipo, etapasFeitas, etiquetaDaResposta, proximaEtapa } from "@/lib/tecnico/etapas-equipamento";
import { ehItemFotoAntesDepois, itensDoPerfil, PERFIL_PADRAO, perfilDoTipoOs, sugestaoPorNome } from "@/lib/os/perfil-tipo-os";
import { ABAS_OS, abaValida, abasDaOs } from "@/lib/tecnico/abas-os";
import { CADASTROS } from "@/lib/cadastros/registro";
import { paraBanco, planejarChecklist, tipoDoItem, TIPOS_RESPOSTA } from "@/lib/checklist/tipo";
import { faltasEquipamento, respondido } from "@/lib/execucao/pendencias";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("T2: sem borda tracejada nas telas desta frente", () => {
  it("os botões de foto, câmera, fotos da OS, assinatura e cadastro ficam sem border-dashed", () => {
    const telas = [
      "components/tecnico/camera-sequencia.tsx", "components/tecnico/captura.tsx", "components/tecnico/camera-rapida.tsx",
      "components/tecnico/execucao.tsx", "components/tecnico/equipamento.tsx", "components/tecnico/fotos-os.tsx",
      "components/tecnico/abas-os.tsx", "components/tecnico/minha-assinatura.tsx", "components/cadastros/telas/tipos-os.tsx",
      "components/os/linha-da-galeria.tsx",
    ];
    for (const t of telas) expect(readFileSync(path.resolve(__dirname, "../..", t), "utf8"), t).not.toMatch(/border-dashed/);
  });
  it("fotos gerais da OS: nada do fluxo antigo (o texto 'Para adicionar…' e o botão 'Adicionar à OS' que esperava a referência)", () => {
    const ler = (t: string) => readFileSync(path.resolve(__dirname, "../..", t), "utf8");
    expect(ler("components/tecnico/fotos-os.tsx")).not.toMatch(/Para adicionar|Adicionar à OS|Escolha…/);
    // Em execucao.tsx, "Adicionar à OS" é do serviço extra (outro modal); o das fotos saiu
    expect(ler("components/tecnico/execucao.tsx")).not.toMatch(/Para adicionar|ModalFotoServico|ModalLoteFotos/);
  });
});

describe("T2 (9): o estado do item numa etiqueta discreta", () => {
  it("OK, Atenção e Não se aplica no tom do estado; sem resposta, nada", () => {
    expect(etiquetaDaResposta("OK")).toEqual({ rotulo: "OK", tom: "concluida" });
    expect(etiquetaDaResposta("ATENCAO")).toEqual({ rotulo: "Atenção", tom: "andamento" });
    expect(etiquetaDaResposta("NAO_SE_APLICA")).toEqual({ rotulo: "Não se aplica", tom: "a-fazer" });
    expect(etiquetaDaResposta(null)).toBeNull();
    expect(etiquetaDaResposta(undefined)).toBeNull();
  });
});

describe("T2 (13): o perfil do tipo de OS", () => {
  it("o tipo que já existia (ou a OS sem tipo, ou o retrato antigo) fica como hoje", () => {
    expect(perfilDoTipoOs(null)).toEqual(PERFIL_PADRAO);
    expect(perfilDoTipoOs({ etapasEquipamento: "QUALQUER", abaMateriais: "sim" })).toEqual(PERFIL_PADRAO);
    expect(PERFIL_PADRAO).toEqual({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true });
    expect(perfilDoTipoOs({ etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false })).toEqual({ etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false });
  });
  it("a sugestão pelo nome (só no formulário de um tipo novo)", () => {
    expect(sugestaoPorNome("Vistoria")).toEqual({ etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false });
    expect(sugestaoPorNome("HIGIENIZAÇÃO de splits")).toEqual({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true });
    expect(sugestaoPorNome("Manutenção preventiva")).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS", checklistGeral: true });
    expect(sugestaoPorNome("Instalação")).toEqual({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: false });
  });
  it("as etapas do equipamento: vistoria = Fotos › Checklist; em abas = Antes › Checklist › Depois; o padrão (A1) = Fotos (antes e depois automático) › Checklist", () => {
    expect(etapasDoTipo("FOTOS").map((e) => e.rotulo)).toEqual(["Fotos", "Checklist e medições"]);
    expect(etapasDoTipo("ANTES_DEPOIS_ABAS")).toBe(ETAPAS_EQUIPAMENTO);
    expect(etapasDoTipo("ANTES_DEPOIS").map((e) => e.id)).toEqual(["antesDepois", "checklist"]);
    expect(etapasDoTipo(undefined)).toBe(etapasDoTipo("ANTES_DEPOIS"));
    const v = etapasDoTipo("FOTOS");
    const q = { fotosAntes: 0, fotosDepois: 0, fotosGerais: 0, respondidos: 0, completo: false };
    expect(etapaInicial(q, v)).toBe("fotos");
    expect(etapaInicial({ ...q, fotosGerais: 2 }, v)).toBe("checklist");
    expect(etapaInicial({ ...q, completo: true }, v)).toBe("checklist");
    expect([proximaEtapa("fotos", v), proximaEtapa("checklist", v)]).toEqual(["checklist", null]);
    expect(etapasFeitas({ ...q, fotosGerais: 1 }).fotos).toBe(true);
  });
  it("as abas da OS: sem Materiais quando o tipo desliga; a lembrada que sumiu volta a Equipamentos", () => {
    expect(abasDaOs({ abaMateriais: true })).toBe(ABAS_OS);
    expect(abasDaOs({ abaMateriais: false }).map((a) => a.id)).toEqual(["equipamentos", "fotos", "extras"]);
    expect(abaValida("materiais", abasDaOs({ abaMateriais: false }))).toBe("equipamentos");
    expect(abaValida("fotos", abasDaOs({ abaMateriais: false }))).toBe("fotos");
  });
  it("o cadastro (por empresa) valida o texto; vazio = o de sempre; editar não mexe no que não veio", () => {
    const d = CADASTROS["tipos-os"];
    expect(d.schemaCriar.parse({ nome: "Vistoria", etapasEquipamento: "FOTOS", abaMateriais: "false", checklistGeral: "false" }))
      .toMatchObject({ etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false });
    expect(d.schemaCriar.parse({ nome: "Instalação" })).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true });
    expect(d.schemaCriar.safeParse({ nome: "X", etapasEquipamento: "OUTRA" }).success).toBe(false);
    expect(d.schemaEditar.parse({ nome: "Outro nome" })).toEqual({ nome: "Outro nome" });
  });
});

describe("T2 (8): com as abas Antes/Depois, o checklist não pede 'Foto antes'/'Foto depois'", () => {
  it("reconhece o item de foto antes/depois pelo texto (sem acento, sem caixa); medição nunca", () => {
    for (const t of ["Foto antes", "FOTOS DEPOIS", "Foto antes do serviço", "Foto do equipamento depois", "Foto após a limpeza", "Registro fotográfico antes", "Fotografia depois"])
      expect(ehItemFotoAntesDepois({ texto: t }), t).toBe(true);
    for (const t of ["Foto da placa", "Limpeza antes do teste", "Fotocélula", "Depois de ligar, conferir ruído", "Foto do defeito"])
      expect(ehItemFotoAntesDepois({ texto: t }), t).toBe(false);
    expect(ehItemFotoAntesDepois({ texto: "Foto antes", tipoResposta: "MEDICAO" })).toBe(false);
  });
  it("sai do checklist com Antes/Depois (o de sempre); fica na vistoria", () => {
    const itens = [{ texto: "Foto antes" }, { texto: "Dreno" }, { texto: "Foto depois" }];
    expect(itensDoPerfil(itens, PERFIL_PADRAO).map((i) => i.texto)).toEqual(["Dreno"]);
    expect(itensDoPerfil(itens, { ...PERFIL_PADRAO, etapasEquipamento: "FOTOS" }).map((i) => i.texto)).toEqual(["Foto antes", "Dreno", "Foto depois"]);
  });
});

describe("T2 (12): texto longo sem enum novo", () => {
  it("no banco: o enum de sempre + o formato em texto; lido de volta como TEXTO_LONGO", () => {
    expect(paraBanco("TEXTO_LONGO")).toEqual({ tipoResposta: "OK_ATENCAO_NA", formatoResposta: "TEXTO_LONGO" });
    expect(paraBanco("MEDICAO")).toEqual({ tipoResposta: "MEDICAO", formatoResposta: null });
    expect(tipoDoItem({ tipoResposta: "OK_ATENCAO_NA", formatoResposta: "TEXTO_LONGO" })).toBe("TEXTO_LONGO");
    expect(tipoDoItem({ tipoResposta: "OK_ATENCAO_NA", formatoResposta: null })).toBe("OK_ATENCAO_NA");
    expect(tipoDoItem({ tipoResposta: "MEDICAO" })).toBe("MEDICAO");
    expect(TIPOS_RESPOSTA).toContain("TEXTO_LONGO");
  });
  it("o cadastro: texto longo não pede a observação à parte; trocar de tipo vira item novo", () => {
    const r = planejarChecklist([{ id: "a", texto: "Condição", pedirFoto: false, pedirObservacao: false, ordem: 1, tipoResposta: "OK_ATENCAO_NA", unidade: null }],
      [{ id: "a", texto: "Condição", tipoResposta: "TEXTO_LONGO", pedirFoto: false, pedirObservacao: true }]);
    expect(r.ok && r.plano).toEqual({ atualizar: [], criar: [{ texto: "Condição", pedirFoto: false, pedirObservacao: false, ordem: 1, tipoResposta: "OK_ATENCAO_NA", formatoResposta: "TEXTO_LONGO", unidade: null }], inativar: ["a"] });
    // o item comum não leva o formato (fica nulo no banco, como sempre)
    const c = planejarChecklist([], [{ texto: "Dreno", tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: true }]);
    expect(c.ok && c.plano.criar[0]).not.toHaveProperty("formatoResposta");
  });
  it("respondido = o texto escrito (ou Não se aplica); sem 'Pede observação' à parte", () => {
    const it = { id: "t", texto: "Condição", pedirFoto: false, pedirObservacao: true, ativo: true, tipoResposta: "TEXTO_LONGO" as const, unidade: null };
    const r = (o: Partial<{ status: "OK" | "NAO_SE_APLICA" | null; observacao: string | null }>) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, ...o });
    expect(respondido(it, r({}))).toBe(false);
    expect(respondido(it, r({ observacao: "  " }))).toBe(false);
    expect(respondido(it, r({ status: "OK" }))).toBe(false);
    expect(respondido(it, r({ observacao: "Piso úmido" }))).toBe(true);
    expect(respondido(it, r({ status: "NAO_SE_APLICA" }))).toBe(true);
    const faltas = (resp: ReturnType<typeof r> | undefined) => faltasEquipamento({ equipamentoId: "e", titulo: "E", feito: true, itens: [it], respostas: resp ? { t: resp } : {}, fotosPorItem: {}, formulario: null });
    expect(faltas(undefined).semResposta).toEqual(["Condição"]);
    expect(faltas(r({ observacao: "Piso úmido" }))).toEqual({ semResposta: [], semFoto: [], semObservacao: [], formulario: null });
  });
});

describe("T2 (5): câmera em sequência", () => {
  it("no passo de várias fotos a câmera fica; na foto pedida segue sozinha; a última pedida fecha", () => {
    const passos = [{ varias: false }, { varias: false }, { varias: true }];
    expect(depoisDaFoto(passos, 0)).toBe("segue");
    expect(depoisDaFoto(passos, 1)).toBe("segue");
    expect(depoisDaFoto(passos, 2)).toBe("fica");
    expect(depoisDaFoto([{ varias: true }], 0)).toBe("fica");
    expect(depoisDaFoto([{}], 0)).toBe("fecha");
    expect(depoisDaFoto([{}, { varias: false }], 1)).toBe("fecha");
  });
  it("a contagem do passo em texto", () => {
    expect(textoFotos(1)).toBe("1 foto");
    expect(textoFotos(4)).toBe("4 fotos");
  });
});
