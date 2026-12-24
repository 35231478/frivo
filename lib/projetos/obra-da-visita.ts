/**
 * D-58: a obra e a etapa de uma visita, para a Linha do tempo e as listas de Atividades e de OS. Numa obra de seis andares,
 * o cliente e o serviço são os mesmos em todas as visitas: é a etapa que diz qual é qual.
 */
export interface ObraDaVisita { id: string; numero: string; titulo: string; /** null = OS ligada à obra sem etapa */ etapa: string | null }

/** O que o banco traz em `ordemServico.projetoVinculo` */
export const SELECT_OBRA_DA_OS = {
  select: { projeto: { select: { id: true, numero: true, titulo: true } }, etapa: { select: { nome: true } } },
} as const;

type VinculoDaObra = { projeto: { id: string; numero: string; titulo: string }; etapa: { nome: string } | null } | null | undefined;

export function obraDaVisita(v: VinculoDaObra): ObraDaVisita | null {
  return v ? { id: v.projeto.id, numero: v.projeto.numero, titulo: v.projeto.titulo, etapa: v.etapa?.nome ?? null } : null;
}

/** "OBR-6 · 3º andar: evaporadoras"; sem etapa, a obra e o título */
export function textoObraEtapa(o: ObraDaVisita): string {
  return `${o.numero} · ${o.etapa ?? o.titulo}`;
}

/** O título completo, ao passar o mouse: "OBR-6 Edifício Mirante · 3º andar: evaporadoras" */
export function textoObraCompleto(o: ObraDaVisita): string {
  return `${o.numero} ${o.titulo}${o.etapa ? ` · ${o.etapa}` : ""}`;
}

/** O texto da barra: na OS de obra, a etapa vem antes do cliente, porque é o que muda de uma barra para outra */
export function textoDaBarra(a: { cliente: string; obra?: ObraDaVisita | null }): string {
  return a.obra?.etapa ? `${a.obra.etapa} · ${a.cliente}` : a.cliente;
}

/** As obras que têm visita na tela, para o filtro "Obra" */
export function obrasDasVisitas(visitas: { obra?: ObraDaVisita | null }[]): { id: string; nome: string }[] {
  const obras = new Map(visitas.flatMap((v) => (v.obra ? [[v.obra.id, { id: v.obra.id, nome: `${v.obra.numero} ${v.obra.titulo}` }] as const] : [])));
  return [...obras.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}
