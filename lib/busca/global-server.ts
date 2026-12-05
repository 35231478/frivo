/**
 * Busca do topo no servidor (auditoria 05/12, D1). Empresa sempre da sessão; cada grupo passa pela regra de
 * acesso da lista dele (lib/busca/global › gruposDaBusca) e pela sugestão da lista (lib/listas/sugestoes), com o
 * escopo "Ver só os próprios" de OS e orçamentos. A OS é achada em qualquer período (a lista abre no mês).
 */
import type { Permissoes } from "@/lib/permissoes";
import { MIN_LETRAS_BUSCA } from "@/lib/listagem";
import { sugerir } from "@/lib/listas/sugestoes";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { LIMITE_POR_GRUPO, gruposDaBusca, tituloDoGrupo, type GrupoResultado } from "./global";

export interface QuemBuscaNoTopo { id: string; empresaId: string; permissoes: Permissoes | null | undefined; role?: string | null }

export async function buscarNoTopo(u: QuemBuscaNoTopo, q: string): Promise<GrupoResultado[]> {
  const termo = q.trim();
  if (termo.length < MIN_LETRAS_BUSCA || !u.empresaId) return [];
  const grupos = gruposDaBusca(u, await modulosDesligados(u.empresaId));
  const quem = { permissoes: u.permissoes, role: u.role ?? undefined, id: u.id };
  const achados = await Promise.all(grupos.map(async (g) => {
    const itens = (await sugerir(g, u.empresaId, termo, quem, { todoPeriodo: true }))
      // sem link não entra: a busca do topo só leva a uma ficha que existe e que a pessoa pode abrir
      .filter((s): s is typeof s & { href: string } => !!s.href)
      .slice(0, LIMITE_POR_GRUPO);
    return { id: g, titulo: tituloDoGrupo(g), itens };
  }));
  return achados.filter((g) => g.itens.length > 0);
}
