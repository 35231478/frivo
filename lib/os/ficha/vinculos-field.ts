/**
 * A ABA VÍNCULOS DA OS (OS igual ao Field, parte 4) — regra pura (sem React).
 *
 * Como no Field: "Filtrar por" e "Adicionar vínculo" no topo e uma linha por vínculo, com o ícone do tipo, o nome e
 * um detalhe. O Frivo já sabe boa parte dos vínculos da OS (o contrato, o PMOC, a obra, o orçamento que gerou a OS e
 * os orçamentos ligados a ela): esses entram sozinhos e não se desfazem aqui. As OS ligadas à mão (os_vinculos) valem
 * nos dois sentidos e podem ser desfeitas.
 */

import { LABELS_STATUS_ORCAMENTO, LABELS_STATUS_OS } from "@/lib/utils";

export type TipoVinculo = "contrato" | "pmoc" | "obra" | "orcamento" | "os";

export const ROTULO_TIPO_VINCULO: Record<TipoVinculo, string> = {
  contrato: "Contrato",
  pmoc: "PMOC",
  obra: "Obra",
  orcamento: "Orçamento",
  os: "Ordem de serviço",
};

export interface VinculoDaOs {
  /** Único na lista ("contrato:<id>", "os:<id>"…) */
  chave: string;
  tipo: TipoVinculo;
  nome: string;
  detalhe: string;
  /** Para onde a linha leva */
  href: string;
  /** Só a OS ligada à mão se desfaz (o id do vínculo) */
  vinculoId: string | null;
}

/** Uma OS ligada à mão, como o servidor manda (de qualquer um dos dois lados) */
export interface OsLigada {
  vinculoId: string;
  id: string;
  numero: string;
  status: string;
  titulo: string | null;
  cliente: string | null;
}

/** O que a OS já traz da tela (o mesmo objeto da OS aberta) */
export interface OsParaVinculos {
  contrato?: { id: string; numero: string | null } | null;
  pmoc?: { id: string; nome: string } | null;
  obra?: { projetoId: string; numero: string | number | null; titulo: string; etapa?: string | null } | null;
  orcamentoOrigem?: { id: string; codigo: string | null } | null;
  orcamentos?: { orcamento: { id: string; codigo: string | null; nome?: string | null; status?: string | null } }[] | null;
}

/** O número já vem com "OS-" na maioria das empresas: não repete */
export const nomeDaOs = (numero: string) => (/^os\b/i.test(numero.trim()) ? numero.trim() : `OS ${numero}`);

const juntar = (...partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join(" · ");

/** A lista da aba: primeiro o que a OS já tem (contrato, PMOC, obra, orçamentos), depois as OS ligadas à mão */
export function vinculosDaOs(os: OsParaVinculos, ligadas: readonly OsLigada[] = []): VinculoDaOs[] {
  const lista: VinculoDaOs[] = [];
  if (os.contrato) {
    lista.push({ chave: `contrato:${os.contrato.id}`, tipo: "contrato", nome: `Contrato ${os.contrato.numero ?? ""}`.trim(), detalhe: "Contrato da OS", href: `/contratos/${os.contrato.id}`, vinculoId: null });
  }
  if (os.pmoc) {
    lista.push({ chave: `pmoc:${os.pmoc.id}`, tipo: "pmoc", nome: os.pmoc.nome, detalhe: "Gerada pelo cronograma do PMOC", href: `/pmoc/${os.pmoc.id}`, vinculoId: null });
  }
  if (os.obra) {
    const numero = os.obra.numero != null && os.obra.numero !== "" ? `Obra ${os.obra.numero}` : "Obra";
    lista.push({ chave: `obra:${os.obra.projetoId}`, tipo: "obra", nome: juntar(numero, os.obra.titulo), detalhe: os.obra.etapa ? `Etapa: ${os.obra.etapa}` : "Projeto da OS", href: `/projetos/${os.obra.projetoId}`, vinculoId: null });
  }
  const vistos = new Set<string>();
  if (os.orcamentoOrigem) {
    vistos.add(os.orcamentoOrigem.id);
    lista.push({ chave: `orcamento:${os.orcamentoOrigem.id}`, tipo: "orcamento", nome: `Orçamento ${os.orcamentoOrigem.codigo ?? ""}`.trim(), detalhe: "Orçamento que gerou a OS", href: `/orcamentos/${os.orcamentoOrigem.id}`, vinculoId: null });
  }
  for (const { orcamento: o } of os.orcamentos ?? []) {
    if (vistos.has(o.id)) continue;
    vistos.add(o.id);
    lista.push({ chave: `orcamento:${o.id}`, tipo: "orcamento", nome: `Orçamento ${o.codigo ?? ""}`.trim(), detalhe: juntar(o.nome, o.status && (LABELS_STATUS_ORCAMENTO[o.status] ?? o.status)) || "Orçamento ligado à OS", href: `/orcamentos/${o.id}`, vinculoId: null });
  }
  const osVistas = new Set<string>();
  for (const l of ligadas) {
    if (osVistas.has(l.id)) continue;
    osVistas.add(l.id);
    lista.push({ chave: `os:${l.id}`, tipo: "os", nome: nomeDaOs(l.numero), detalhe: juntar(l.titulo, l.cliente, LABELS_STATUS_OS[l.status] ?? l.status), href: `/ordens/${l.id}`, vinculoId: l.vinculoId });
  }
  return lista;
}

/** "Filtrar por": "Todos os vínculos" e só os tipos que aparecem na lista */
export function tiposDeVinculo(lista: readonly VinculoDaOs[]): TipoVinculo[] {
  const tipos = new Set(lista.map((v) => v.tipo));
  return (Object.keys(ROTULO_TIPO_VINCULO) as TipoVinculo[]).filter((t) => tipos.has(t));
}

export function filtrarVinculos(lista: readonly VinculoDaOs[], tipo: TipoVinculo | "todos"): VinculoDaOs[] {
  return tipo === "todos" ? [...lista] : lista.filter((v) => v.tipo === tipo);
}

/** O par (sem ordem) de um vínculo: a OS A ligada à B é o mesmo vínculo da B ligada à A */
export function mesmoPar(a: { ordemServicoId: string; vinculadaId: string }, osId: string, outraId: string): boolean {
  return (a.ordemServicoId === osId && a.vinculadaId === outraId) || (a.ordemServicoId === outraId && a.vinculadaId === osId);
}
