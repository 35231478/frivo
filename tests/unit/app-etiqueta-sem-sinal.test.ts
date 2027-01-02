/**
 * A23 (segunda rodada, item 10): a etiqueta SEM SINAL — as regras puras (o "só preenche o vazio", o mesmo no aparelho e
 * no servidor), a gravação "etiquetaLida" na fila (não trava o serviço) e as fotos guardadas no aparelho, lidas quando
 * há sinal (IndexedDB de verdade via fake-indexeddb, a rota da leitura simulada). Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MSG_SEM_SINAL_ETIQUETA, SUGESTOES_SEM_LEITURA, TENTATIVAS_LEITURA, algoParaPreencher, avisoEtiquetaLida, camposDoPreenchimento, camposPreenchiveis,
  capacidadeGravada, etiquetaLidaSchema, preenchimentoDaEtiqueta, textoCampos,
} from "@/lib/tecnico/etiqueta-sem-sinal";
import {
  CHAVE_ETIQUETAS_GUARDADAS, etiquetasGuardadas, guardarEtiqueta, lerGuardadas, lerImagemDaEtiqueta, opEtiquetaLida, type LeituraImagem,
} from "@/lib/tecnico/offline/etiqueta-guardada";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { NAO_TRAVAM, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { decidirTipo, lerRegrasTipo, SUGESTOES_PADRAO } from "@/lib/tecnico/tipo-sugestao";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const LIDOS = { numero_serie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade_valor: "12000", capacidade_unidade: "BTU/h", tensao: "220V", tipo: "CASSETE" };
const VAZIO = { numeroSerie: null, marca: "", modelo: "", capacidade: null, externa: { numeroSerie: null, marca: null, modelo: null } };

describe("A23 — o que a etiqueta preenche (só o vazio)", () => {
  it("cadastro vazio: série, marca, modelo e capacidade; o resto da leitura (tensão, tipo) não entra", () => {
    const p = preenchimentoDaEtiqueta(LIDOS, "INTERNA", "equipamento", false, VAZIO);
    expect(p).toEqual({ destino: "equipamento", numeroSerie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade: { valor: "12000", unidade: "BTU/h" } });
    expect(camposDoPreenchimento(p)).toEqual(["numeroSerie", "marca", "modelo", "capacidade"]);
    expect(capacidadeGravada(p.capacidade!)).toBe("12000 BTU/h");
  });

  it("o que o técnico digitou nunca é trocado (espaços contam como vazio)", () => {
    const p = preenchimentoDaEtiqueta(LIDOS, null, "equipamento", false, { ...VAZIO, marca: "Marca Digitada", capacidade: "9000 BTU/h", numeroSerie: "  " });
    expect(p).toEqual({ destino: "equipamento", numeroSerie: "FIC-0001", modelo: "MF-12" });
  });

  it("capacidade sem unidade válida: o número entra e a unidade fica a de sempre (BTU/h)", () => {
    const p = preenchimentoDaEtiqueta({ capacidade_valor: "5", capacidade_unidade: "kcal/h" }, null, "equipamento", false, VAZIO);
    expect(p.capacidade).toEqual({ valor: "5", unidade: null });
    expect(capacidadeGravada(p.capacidade!)).toBe("5 BTU/h");
    expect(capacidadeGravada({ valor: "5", unidade: "TR" })).toBe("5 TR");
    expect(preenchimentoDaEtiqueta({ capacidade_valor: "28", capacidade_unidade: "kW" }, null, "equipamento", false, VAZIO).capacidade).toEqual({ valor: "28", unidade: "kW" });
  });

  it("etiqueta da EXTERNA: vai para a seção da externa (só o vazio); sem a seção (ligado a uma condensadora), nada", () => {
    const p = preenchimentoDaEtiqueta(LIDOS, "EXTERNA", "equipamento", false, { ...VAZIO, externa: { numeroSerie: null, marca: "Já Tinha", modelo: "" } });
    expect(p).toEqual({ destino: "externa", numeroSerie: "FIC-0001", modelo: "MF-12" });
    expect(preenchimentoDaEtiqueta(LIDOS, "EXTERNA", "equipamento", false, { ...VAZIO, externa: null })).toEqual({ destino: "externa" });
  });

  it("o equipamento que JÁ É a externa: a etiqueta vai para os campos dele", () => {
    expect(preenchimentoDaEtiqueta(LIDOS, "EXTERNA", "externa", true, VAZIO).destino).toBe("equipamento");
  });

  it("a série que já é a do outro lado (equipamento × externa) não é repetida", () => {
    expect(preenchimentoDaEtiqueta(LIDOS, "INTERNA", "equipamento", false, { ...VAZIO, externa: { numeroSerie: "fic-0001" } }).numeroSerie).toBeUndefined();
    expect(preenchimentoDaEtiqueta(LIDOS, "EXTERNA", "equipamento", false, { ...VAZIO, numeroSerie: "FIC-0001" }).numeroSerie).toBeUndefined();
  });

  it("algo para preencher? Só se ainda há campo vazio que a etiqueta preencheria", () => {
    const cheio = { numeroSerie: "S", marca: "M", modelo: "X", capacidade: "9000 BTU/h" };
    expect(algoParaPreencher({ ...cheio, externa: null })).toBe(false);
    expect(algoParaPreencher({ ...cheio, externa: { numeroSerie: "E", marca: "M", modelo: "" } })).toBe(true);
    expect(algoParaPreencher({ ...cheio, marca: "", externa: null })).toBe(true);
  });

  it("o aviso ao técnico e o texto dos campos", () => {
    expect(textoCampos(["marca"])).toBe("marca");
    expect(textoCampos(["numeroSerie", "marca", "modelo"])).toBe("nº de série, marca e modelo");
    expect(avisoEtiquetaLida("Sala 201", { destino: "equipamento", marca: "M", modelo: "X" })).toBe("Etiqueta lida: marca e modelo de Sala 201.");
    expect(avisoEtiquetaLida("Sala 201", { destino: "externa", numeroSerie: "E" })).toBe("Etiqueta lida: nº de série da unidade externa de Sala 201.");
    expect(avisoEtiquetaLida("Sala 201", { destino: "equipamento" })).toBeNull();
  });

  it("a frase de sem sinal segue o padrão do app (\"Sem sinal: ...\"), curta, sem parágrafo", () => {
    expect(MSG_SEM_SINAL_ETIQUETA).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect(MSG_SEM_SINAL_ETIQUETA.length).toBeLessThan(70);
  });
});

describe("A23 — tipo sem leitura: 4 botões dos mais usados (a regra do A16)", () => {
  const tipos = ["AR_CONDICIONADO_SPLIT", "CASSETE", "CONDENSADORA", "PISO_TETO", "CHILLER"].map((valor) => ({ valor }));
  const c = { regras: lerRegrasTipo(null), uso: { AR_CONDICIONADO_SPLIT: 40, CONDENSADORA: 22, CASSETE: 12, PISO_TETO: 3 }, modelos: [] };
  it("sem nada: 3 na dúvida comum, 4 sem a leitura da etiqueta; a ordem é a do uso", () => {
    expect(SUGESTOES_PADRAO).toBe(3);
    expect(SUGESTOES_SEM_LEITURA).toBe(4);
    expect(decidirTipo(tipos, c, {}).sugestoes).toEqual(["AR_CONDICIONADO_SPLIT", "CONDENSADORA", "CASSETE"]);
    expect(decidirTipo(tipos, c, {}, { max: SUGESTOES_SEM_LEITURA }).sugestoes).toEqual(["AR_CONDICIONADO_SPLIT", "CONDENSADORA", "CASSETE", "PISO_TETO"]);
  });
  it("empresa que desliga o A16: nenhum botão, com ou sem leitura", () => {
    expect(decidirTipo(tipos, { ...c, regras: { ...c.regras, ligado: false } }, {}, { max: SUGESTOES_SEM_LEITURA }).sugestoes).toEqual([]);
  });
});

describe("A23 — a gravação 'etiquetaLida' na fila", () => {
  const op = { id: "00000000-0000-4000-8000-000000000001", tipo: "etiquetaLida", atividadeId: "a1", equipamentoId: "e1", dados: { campos: { marca: "M", modelo: "X" }, unidade: "INTERNA", onde: "equipamento" } };
  it("o servidor aceita a gravação; campo a mais ou lugar inválido é recusado", () => {
    expect(operacaoSchema.safeParse(op).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...op, dados: { ...op.dados, campos: { tensao: "220V" } } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...op, dados: { ...op.dados, onde: "telhado" } }).success).toBe(false);
    expect(etiquetaLidaSchema.safeParse({ campos: {}, onde: "externa" }).success).toBe(true);
  });
  it("recusada, não trava o serviço (NAO_TRAVAM); espera a recusada anterior da mesma OS (ex.: o cadastro)", () => {
    expect(NAO_TRAVAM.has("etiquetaLida")).toBe(true);
    expect(esperaRecusada("etiquetaLida")).toBe(true);
  });
  it("só os campos que o cadastro usa sobem; sem nenhum, nada é gravado", () => {
    const lida: Extract<LeituraImagem, { tipo: "lida" }> = { tipo: "lida", campos: LIDOS, unidade: "INTERNA" };
    expect(opEtiquetaLida({ atividadeId: "a1", equipamentoId: "e1", onde: "equipamento" }, lida)).toEqual({
      tipo: "etiquetaLida", atividadeId: "a1", equipamentoId: "e1",
      dados: { campos: { numero_serie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade_valor: "12000", capacidade_unidade: "BTU/h" }, unidade: "INTERNA", onde: "equipamento" },
    });
    expect(opEtiquetaLida({ atividadeId: "a1", equipamentoId: "e1", onde: "equipamento" }, { tipo: "lida", campos: { tensao: "220V" }, unidade: null })).toBeNull();
    expect(camposPreenchiveis({ marca: "  ", modelo: 3 as unknown as string })).toEqual({});
  });

  it("na tela, sem esperar o servidor: preenche só o vazio do equipamento da OS", () => {
    const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
    const eq = { id: "e1", titulo: "Sala 201", descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: { id: "t", nome: "Split" }, marca: "Digitada", modelo: null, capacidade: null, tipoChave: "AR_CONDICIONADO_SPLIT", externa: null };
    const r = {
      execucao: {
        atividade: { id: "a1", titulo: "", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1", status: "ABERTA", clienteId: "c", unidadeId: "u" }, bloqueada: false, adicionais: [],
        equipamentos: [{ vinculoId: "v", feito: false, observacao: null, equipamento: eq, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
        conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
      },
      equipamentosUnidade: [], checklistsPorTipo: {},
    } as unknown as RetratoAtividade;
    const fila = [{ ...op, seq: 1, criadoEm: "", estado: "pendente", tentativas: 0, dados: { campos: LIDOS, unidade: "INTERNA", onde: "equipamento" } }] as unknown as OperacaoFila[];
    const e = estadoDaAtividade(r, fila).equipamentos[0].equipamento;
    expect([e.marca, e.modelo, e.numeroSerie, e.capacidade]).toEqual(["Digitada", "MF-12", "FIC-0001", "12000 BTU/h"]);
  });
});

/* ───────── as fotos guardadas no aparelho ───────── */
let banco: BancoTecnico;
const cadastroNaFila = (equipamentoId: string, atividadeId = "a1") => ({
  id: `op-${equipamentoId}`, tipo: "cadastrarEquipamento", atividadeId, dados: { id: equipamentoId, tipo: "CASSETE" }, criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0,
}) as unknown as OperacaoFila;

describe("A23 — a foto guardada é lida quando há sinal", () => {
  beforeEach(async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uA23");
  });
  const guardar = (equipamentoId = "e1", onde: "equipamento" | "externa" = "equipamento") =>
    guardarEtiqueta(banco, { atividadeId: "a1", equipamentoId, onde, imagem: `data:image/jpeg;base64,/9j/${equipamentoId}-${onde}` });

  it("leu: a gravação vai para a fila e a foto sai do aparelho; a mesma foto não é guardada duas vezes", async () => {
    await banco.enfileirar(cadastroNaFila("e1"));
    await guardar(); await guardar();
    expect(await etiquetasGuardadas(banco)).toHaveLength(1);
    const ler = vi.fn(async (): Promise<LeituraImagem> => ({ tipo: "lida", campos: { marca: "M", tensao: "220V" }, unidade: "INTERNA" }));
    const registrar = vi.fn(async () => undefined);
    expect(await lerGuardadas({ banco, registrar, ler, online: () => true })).toEqual({ lidas: 1, restam: 0 });
    expect(ler).toHaveBeenCalledWith("a1", "data:image/jpeg;base64,/9j/e1-equipamento");
    expect(registrar).toHaveBeenCalledWith([{ tipo: "etiquetaLida", atividadeId: "a1", equipamentoId: "e1", dados: { campos: { marca: "M" }, unidade: "INTERNA", onde: "equipamento" } }]);
    expect(await banco.ler(CHAVE_ETIQUETAS_GUARDADAS)).toEqual([]);
  });

  it("sem sinal: nada é tentado, a foto fica", async () => {
    await banco.enfileirar(cadastroNaFila("e1"));
    await guardar();
    const ler = vi.fn();
    expect(await lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => false })).toEqual({ lidas: 0, restam: 1 });
    expect(ler).not.toHaveBeenCalled();
  });

  it("a rede cai no meio (ou a sessão acabou): para e a foto fica para a próxima vez", async () => {
    await banco.enfileirar(cadastroNaFila("e1")); await banco.enfileirar(cadastroNaFila("e2"));
    await guardar("e1"); await guardar("e2");
    const ler = vi.fn(async (): Promise<LeituraImagem> => ({ tipo: "semSinal" }));
    expect(await lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => true })).toEqual({ lidas: 0, restam: 2 });
    expect(ler).toHaveBeenCalledTimes(1);
    const sessao = vi.fn(async (): Promise<LeituraImagem> => ({ tipo: "recusada", status: 401 }));
    expect((await lerGuardadas({ banco, registrar: vi.fn(), ler: sessao, online: () => true })).restam).toBe(2);
    expect((await etiquetasGuardadas(banco)).map((e) => e.tentativas)).toEqual([0, 0]);
  });

  it("a foto não deu para ler, ou o servidor recusou (cadastro desligado): sai sem gravar nada", async () => {
    await banco.enfileirar(cadastroNaFila("e1")); await banco.enfileirar(cadastroNaFila("e2"));
    await guardar("e1"); await guardar("e2");
    const registrar = vi.fn();
    const ler = vi.fn(async (_a: string, i: string): Promise<LeituraImagem> => (i.includes("e1") ? { tipo: "naoLeu" } : { tipo: "recusada", status: 403 }));
    expect(await lerGuardadas({ banco, registrar, ler, online: () => true })).toEqual({ lidas: 0, restam: 0 });
    expect(registrar).not.toHaveBeenCalled();
  });

  it(`erro do servidor (IA fora do ar): tenta de novo depois, até ${TENTATIVAS_LEITURA} vezes`, async () => {
    await banco.enfileirar(cadastroNaFila("e1"));
    await guardar();
    const ler = vi.fn(async (): Promise<LeituraImagem> => ({ tipo: "recusada", status: 502 }));
    for (let i = 1; i < TENTATIVAS_LEITURA; i++) {
      expect((await lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => true })).restam).toBe(1);
      expect((await etiquetasGuardadas(banco))[0].tentativas).toBe(i);
    }
    expect((await lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => true })).restam).toBe(0);
  });

  it("o equipamento saiu (cadastro desfeito ou descartado): a foto sai sem ser lida", async () => {
    await guardar("eSumiu");
    await banco.enfileirar(cadastroNaFila("eDesfeito"));
    await banco.enfileirar({ id: "op-desf", tipo: "desfazerCadastroEquipamento", atividadeId: "a1", dados: { equipamentoId: "eDesfeito" }, criadoEm: "", estado: "pendente", tentativas: 0 } as unknown as OperacaoFila);
    await guardar("eDesfeito");
    const ler = vi.fn();
    expect(await lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => true })).toEqual({ lidas: 0, restam: 0 });
    expect(ler).not.toHaveBeenCalled();
  });

  it("o cadastro já subiu e saiu da fila: o equipamento está na cópia da OS e a foto é lida", async () => {
    await banco.guardarRetrato({ execucao: { atividade: { id: "a1" }, equipamentos: [{ equipamento: { id: "e1" } }] } } as unknown as RetratoAtividade, Date.now());
    await guardar();
    const registrar = vi.fn(async () => undefined);
    const ler = vi.fn(async (): Promise<LeituraImagem> => ({ tipo: "lida", campos: { modelo: "X" }, unidade: null }));
    expect((await lerGuardadas({ banco, registrar, ler, online: () => true })).lidas).toBe(1);
  });

  it("duas chamadas ao mesmo tempo: uma leitura só (o sinal volta e o app volta para a frente juntos)", async () => {
    await banco.enfileirar(cadastroNaFila("e1"));
    await guardar();
    let soltar: () => void = () => {};
    const segura = new Promise<void>((ok) => { soltar = ok; });
    const ler = vi.fn(async (): Promise<LeituraImagem> => { await segura; return { tipo: "lida", campos: { modelo: "X" }, unidade: null }; });
    const registrar = vi.fn(async () => undefined);
    const a = lerGuardadas({ banco, registrar, ler, online: () => true });
    const b = lerGuardadas({ banco, registrar, ler, online: () => true });
    soltar();
    expect(await a).toEqual(await b);
    expect(ler).toHaveBeenCalledTimes(1);
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it("a foto guardada enquanto a leitura roda não se perde", async () => {
    await banco.enfileirar(cadastroNaFila("e1")); await banco.enfileirar(cadastroNaFila("e2"));
    await guardar("e1");
    let soltar: () => void = () => {};
    const segura = new Promise<void>((ok) => { soltar = ok; });
    const ler = vi.fn(async (): Promise<LeituraImagem> => { await segura; return { tipo: "naoLeu" }; });
    const rodada = lerGuardadas({ banco, registrar: vi.fn(), ler, online: () => true });
    await new Promise((r) => setTimeout(r, 5));
    await guardar("e2");
    soltar();
    expect((await rodada).restam).toBe(1);
    expect((await etiquetasGuardadas(banco)).map((e) => e.equipamentoId)).toEqual(["e2"]);
  });
});

describe("A23 — a leitura na rota do app (um caminho só)", () => {
  const resposta = (status: number, corpo: unknown) => vi.fn(async () => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));
  it("lida, não deu, recusada e sem sinal", async () => {
    const ok = resposta(200, { legivel: true, unidade: "EXTERNA", campos: { marca: "M" }, duvidosos: ["marca", 3] });
    expect(await lerImagemDaEtiqueta("a 1", "data:x", ok as unknown as typeof fetch)).toEqual({ tipo: "lida", campos: { marca: "M" }, unidade: "EXTERNA", duvidosos: ["marca"] });
    expect(ok).toHaveBeenCalledWith("/api/tecnico/atividades/a%201/etiqueta", expect.objectContaining({ method: "POST", body: JSON.stringify({ imagem: "data:x" }) }));
    expect(await lerImagemDaEtiqueta("a1", "data:x", resposta(200, { legivel: false }) as unknown as typeof fetch)).toEqual({ tipo: "naoLeu" });
    expect(await lerImagemDaEtiqueta("a1", "data:x", resposta(403, { erro: "desligado" }) as unknown as typeof fetch)).toEqual({ tipo: "recusada", status: 403 });
    expect(await lerImagemDaEtiqueta("a1", "data:x", vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch)).toEqual({ tipo: "semSinal" });
  });
});
