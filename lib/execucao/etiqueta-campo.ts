/**
 * A23 (item 10) — a leitura da etiqueta que chegou DEPOIS do cadastro (sem sinal na hora, ou o técnico salvou sem
 * esperar), o lado do SERVIDOR. O aparelho leu a foto quando o sinal voltou e manda o que ela trouxe (gravação
 * "etiquetaLida"). Regras (conferidas de novo aqui, na sincronização):
 *  - só equipamento DESTA empresa e vinculado à atividade (o contexto já confere o vínculo);
 *  - SÓ preenche o que está vazio: nunca troca o que o técnico digitou nem o que o escritório preencheu nesse
 *    meio-tempo (cada campo é gravado com a condição "ainda vazio"); o tipo nunca muda;
 *  - quem pode: a mesma regra do cadastro em campo (módulo Equipamentos + "Permitir cadastrar equipamento em campo");
 *  - vale também com a atividade já concluída (a leitura é do cadastro, feita na visita): só a cancelada recusa;
 *  - fica no histórico da OS, com quem gravou, e o técnico recebe o aviso do que entrou.
 */
import { fecharAvisoDeEtiqueta } from "@/lib/equipamento/etiqueta-ilegivel-server";
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import {
  avisoEtiquetaLida, camposDoPreenchimento, capacidadeGravada, preenchimentoDaEtiqueta, textoCampos, type EtiquetaLida, type Preenchimento,
} from "@/lib/tecnico/etiqueta-sem-sinal";
import { registrarEtiquetaDeCampo } from "@/lib/equipamento/alteracoes-campo-server";
import type { CampoCorrigivel } from "@/lib/equipamento/alteracoes-campo";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

export const ACAO_ETIQUETA_CAMPO = "Etiqueta lida em campo";
export const MSG_ATIVIDADE_CANCELADA_ETIQUETA = "Atividade cancelada: a leitura da etiqueta não entra mais.";

export interface ResultadoEtiquetaCampo {
  equipamentoId: string;
  destino: Preenchimento["destino"];
  /** Os campos que entraram (vazio = nada estava vazio, ou a leitura não trouxe nada do que faltava) */
  preenchidos: string[];
  aviso: string | null;
}

/** marca/modelo nascem "" (não nulos); o resto é nulo quando vazio */
const vazioTexto = (campo: "marca" | "modelo") => ({ [campo]: "" });
const vazioNulo = (campo: string) => ({ OR: [{ [campo]: null }, { [campo]: "" }] });

export async function preencherPelaEtiqueta(ctx: ContextoExecucao, equipamentoId: string, d: EtiquetaLida): Promise<ResultadoAcao<ResultadoEtiquetaCampo>> {
  const { empresaId, usuarioId } = ctx;
  if (ctx.atividade.status === "CANCELADA") return { ok: false, status: 409, erro: MSG_ATIVIDADE_CANCELADA_ETIQUETA };
  if (!(await temModulo(empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  if (!(await carregarConfigApp(empresaId)).cadastrarEquipamento) return { ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO };

  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId },
    select: {
      id: true, nome: true, tipo: true, marca: true, modelo: true, numeroSerie: true, capacidade: true, setor: true, localizacao: true,
      externaMarca: true, externaModelo: true, externaNumeroSerie: true, ligadaAId: true, tipoEquipamento: { select: { nome: true } },
    },
  });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };

  const ehExterno = ehUnidadeExterna({ chave: eq.tipo, nome: eq.tipoEquipamento?.nome });
  // A seção da externa só existe no cadastro que não é a externa e não está ligado a uma condensadora
  const temExterna = !ehExterno && !eq.ligadaAId;
  const p = preenchimentoDaEtiqueta(d.campos, d.unidade ?? null, d.onde, ehExterno, {
    numeroSerie: eq.numeroSerie, marca: eq.marca, modelo: eq.modelo, capacidade: eq.capacidade,
    externa: temExterna ? { numeroSerie: eq.externaNumeroSerie, marca: eq.externaMarca, modelo: eq.externaModelo } : null,
  });

  // Cada campo com a condição "ainda vazio": o que alguém preencheu entre a leitura e aqui fica como está
  const tentativas: { campo: string; where: object; data: object }[] = p.destino === "externa"
    ? [
      ...(p.numeroSerie ? [{ campo: "numeroSerie", where: vazioNulo("externaNumeroSerie"), data: { externaNumeroSerie: p.numeroSerie } }] : []),
      ...(p.marca ? [{ campo: "marca", where: vazioNulo("externaMarca"), data: { externaMarca: p.marca } }] : []),
      ...(p.modelo ? [{ campo: "modelo", where: vazioNulo("externaModelo"), data: { externaModelo: p.modelo } }] : []),
    ]
    : [
      ...(p.numeroSerie ? [{ campo: "numeroSerie", where: vazioNulo("numeroSerie"), data: { numeroSerie: p.numeroSerie } }] : []),
      ...(p.marca ? [{ campo: "marca", where: vazioTexto("marca"), data: { marca: p.marca } }] : []),
      ...(p.modelo ? [{ campo: "modelo", where: vazioTexto("modelo"), data: { modelo: p.modelo } }] : []),
      ...(p.capacidade ? [{ campo: "capacidade", where: vazioNulo("capacidade"), data: { capacidade: capacidadeGravada(p.capacidade) } }] : []),
    ];
  const entraram = new Set<string>();
  await prisma.$transaction(async (tx) => {
    for (const t of tentativas) {
      const r = await tx.equipamento.updateMany({ where: { id: eq.id, empresaId, ...t.where }, data: t.data });
      if (r.count) entraram.add(t.campo);
    }
  });
  const efetivo: Preenchimento = { destino: p.destino, ...Object.fromEntries(Object.entries(p).filter(([k]) => entraram.has(k))) };
  const campos = camposDoPreenchimento(efetivo);
  if (!campos.length) return { ok: true, status: 200, dados: { equipamentoId: eq.id, destino: p.destino, preenchidos: [], aviso: null } };

  // A24/A30: o que entrou vai para Equipamentos › Conferir cadastro › Alterados em campo (o escritório mantém ou volta)
  const CAMPO_NA_FICHA: Record<string, CampoCorrigivel> = p.destino === "externa"
    ? { numeroSerie: "externaNumeroSerie", marca: "externaMarca", modelo: "externaModelo" }
    : { numeroSerie: "numeroSerie", marca: "marca", modelo: "modelo", capacidade: "capacidade" };
  await registrarEtiquetaDeCampo({
    empresaId, equipamentoId: eq.id, porId: usuarioId, ordemServicoId: ctx.atividade.ordemServico.id,
    campos: campos.filter((c) => CAMPO_NA_FICHA[c]).map((c) => ({ campo: CAMPO_NA_FICHA[c], valor: c === "capacidade" ? capacidadeGravada(efetivo.capacidade!) : String(efetivo[c]) })),
  });

  await fecharAvisoDeEtiqueta(empresaId, eq.id, usuarioId);

  const titulo = (eq.nome ?? "").trim() || (eq.localizacao ?? "").trim() || [eq.marca || efetivo.marca, eq.modelo || efetivo.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";
  const valores = campos.map((c) => (c === "capacidade" ? capacidadeGravada(efetivo.capacidade!) : efetivo[c] as string));
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: ctx.atividade.ordemServico.id, usuarioId, acao: ACAO_ETIQUETA_CAMPO, criadoEm: horaDaGravacao(ctx),
      detalhes: `${titulo}: ${textoCampos(campos)}${p.destino === "externa" ? " da unidade externa" : ""} (${valores.join(", ")}), lidos da etiqueta depois do cadastro ${DO_APP}.`,
    },
  });
  return { ok: true, status: 200, dados: { equipamentoId: eq.id, destino: p.destino, preenchidos: campos, aviso: avisoEtiquetaLida(titulo, efetivo) } };
}
