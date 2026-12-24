/**
 * QUEM USOU O VEÍCULO, e quem estava com ele num dia e hora (a multa, a avaria). Regra pura, sobre o que o app já grava:
 * o checklist de saída e a atividade executada com o veículo. Nada é presumido em silêncio: a resposta diz de onde veio.
 */
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { formatarData, formatarDataHora } from "@/lib/utils";

export interface UsoDoVeiculo {
  tecnicoId: string;
  nome: string;
  origem: "atividade" | "checklist";
  inicio: Date;
  /** Na atividade, a conclusão. No checklist, a passagem do veículo (fimDoChecklist) */
  fim: Date | null;
  /** O número da OS */
  os?: string | null;
  km?: number | null;
}
export interface QuemEstava {
  tecnicoId: string | null;
  nome: string;
  /** `uso`: há registro no dia. `varios`: a dupla que saiu junta, sem como saber quem dirigia. `ultimo`: ninguém registrou uso no dia. `cadastro`: só o responsável do cadastro */
  certeza: "uso" | "varios" | "ultimo" | "cadastro";
  motivo: string;
}
/** O uso mais antigo que ainda serve de indício ("último a usar") */
const DIAS_DO_ULTIMO = 15;
const DIA_MS = 86_400_000;
/** Dois checklists do mesmo veículo dentro deste tempo são da dupla que saiu junta, não a passagem de um para o outro */
const DUPLA_MS = 2 * 3_600_000;

export function quemEstava(usos: readonly UsoDoVeiculo[], quando: Date, responsavel: { id: string; nome: string } | null): QuemEstava | null {
  const dia = chaveDiaBR(quando), t = quando.getTime();
  const doDia = usos.filter((u) => chaveDiaBR(u.inicio) === dia).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  const resposta = (u: UsoDoVeiculo, certeza: QuemEstava["certeza"], motivo: string): QuemEstava => ({ tecnicoId: u.tecnicoId, nome: u.nome, certeza, motivo });
  const contem = (u: UsoDoVeiculo) => u.inicio.getTime() <= t && (!u.fim || t <= u.fim.getTime());

  const checklists = doDia.filter((u) => u.origem === "checklist");
  const comEle = checklists.filter(contem);
  const saida = comEle.length ? comEle : checklists.filter((u, _, l) => u.inicio.getTime() - l[0].inicio.getTime() < DUPLA_MS && l[0].inicio.getTime() > t);
  const pessoas = new Map(saida.map((u) => [u.tecnicoId, u.nome]));
  const emServico = doDia.filter((u) => u.origem === "atividade" && u.fim && contem(u)).at(-1);
  if (pessoas.size > 1 && (!emServico || pessoas.has(emServico.tecnicoId)))
    return { tecnicoId: null, nome: new Intl.ListFormat("pt-BR").format([...pessoas.values()]), certeza: "varios", motivo: "Mais de uma pessoa com o checklist do dia" };
  if (emServico) return resposta(emServico, "uso", `${emServico.os ?? "Atividade"}, das ${horaBR(emServico.inicio)} às ${horaBR(emServico.fim!)}`);
  const saiu = saida.at(-1) ?? checklists.find((u) => u.inicio.getTime() > t);
  if (saiu) return resposta(saiu, "uso", `Checklist do dia, às ${horaBR(saiu.inicio)}`);
  const atividade = doDia.filter((u) => u.origem === "atividade").sort((a, b) => Math.abs(a.inicio.getTime() - t) - Math.abs(b.inicio.getTime() - t))[0];
  if (atividade) return resposta(atividade, "uso", `${atividade.os ?? "Atividade"} do dia, às ${horaBR(atividade.inicio)}`);

  const ultimo = usos.filter((u) => u.inicio.getTime() < t && t - u.inicio.getTime() <= DIAS_DO_ULTIMO * DIA_MS).sort((a, b) => b.inicio.getTime() - a.inicio.getTime())[0];
  if (ultimo) return resposta(ultimo, "ultimo", `Sem uso registrado em ${formatarData(quando)}. Último uso: ${formatarDataHora(ultimo.inicio)}`);
  return responsavel ? { tecnicoId: responsavel.id, nome: responsavel.nome, certeza: "cadastro", motivo: "Sem uso registrado. Responsável no cadastro" } : null;
}

/** O checklist vale, no mesmo dia, até a pessoa fazer o de outro veículo ou outra pessoa fazer o deste (a dupla que sai junta não conta) */
export function fimDoChecklist(c: { veiculoId: string; colaboradorId: string | null; criadoEm: Date }, doDia: readonly { veiculoId: string; colaboradorId: string | null; criadoEm: Date }[]): Date | null {
  const dia = chaveDiaBR(c.criadoEm);
  const depois = doDia.filter((o) => o.criadoEm > c.criadoEm && chaveDiaBR(o.criadoEm) === dia && (o.veiculoId === c.veiculoId
    ? o.colaboradorId !== c.colaboradorId && o.criadoEm.getTime() - c.criadoEm.getTime() >= DUPLA_MS
    : o.colaboradorId === c.colaboradorId));
  return depois.sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime())[0]?.criadoEm ?? null;
}

export interface DiaDeUso { id: string; dia: string; tecnicoId: string; nome: string; das: string; ate: string | null; km: number | null; os: string[] }
/** Uma linha por pessoa e dia, da mais recente para a mais antiga. `ate`: a última conclusão ou a passagem do veículo */
export function usoPorDia(usos: readonly UsoDoVeiculo[]): DiaDeUso[] {
  const linhas = new Map<string, { inicio: Date; fim: Date | null; l: DiaDeUso }>();
  for (const u of [...usos].sort((a, b) => a.inicio.getTime() - b.inicio.getTime())) {
    const dia = chaveDiaBR(u.inicio), id = `${dia}:${u.tecnicoId}`;
    const g = linhas.get(id) ?? { inicio: u.inicio, fim: null, l: { id, dia, tecnicoId: u.tecnicoId, nome: u.nome, das: horaBR(u.inicio), ate: null, km: null, os: [] } };
    if (u.fim && chaveDiaBR(u.fim) === dia && (!g.fim || u.fim > g.fim)) { g.fim = u.fim; g.l.ate = horaBR(u.fim); }
    g.l.km ??= u.km ?? null;
    if (u.os && !g.l.os.includes(u.os)) g.l.os.push(u.os);
    linhas.set(id, g);
  }
  return [...linhas.values()].sort((a, b) => b.l.dia.localeCompare(a.l.dia) || b.inicio.getTime() - a.inicio.getTime()).map((x) => x.l);
}
