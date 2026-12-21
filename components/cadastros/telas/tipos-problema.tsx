"use client";

import { useState } from "react";
import { ListPlus } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { plural } from "@/lib/texto/plural";

/**
 * Tipos de problema do portal no padrão. Rodada 2 (B): cada tipo sugere a urgência e o tipo de OS; a lista padrão de
 * climatização nasce na 1ª leitura de quem não tem nenhum, e quem já tem completa pelo botão (nada existente muda).
 */
export function TiposProblemaTela() {
  const { pode } = usePermissoes();
  return (
    <CadastroPadrao
      entidade="tipos-problema"
      ajuda="As opções que o cliente escolhe ao abrir um chamado pelo portal, na ordem da lista. A urgência sugerida vem marcada no formulário (o cliente pode trocar); o tipo de OS sugerido entra no aceite do chamado. Inativar uma opção a retira do portal; os chamados já abertos não mudam."
      aviso={pode("configuracoes", "gerenciar") ? (recarregar) => <CompletarPadrao aoCompletar={recarregar} /> : undefined}
      celula={(coluna, item) => (coluna === "tipoOs" ? <TipoOsSugerido tipo={item.tipoOs as { nome: string; cor?: string } | null} /> : undefined)}
    />
  );
}

/** O tipo de OS sugerido (a relação vem inteira do servidor): bolinha da cor e o nome; sem sugestão, "—" */
function TipoOsSugerido({ tipo }: { tipo: { nome: string; cor?: string } | null }) {
  if (!tipo?.nome) return <span className="text-ink-muted">—</span>;
  return (
    <span className="flex items-center gap-2 min-w-0" data-tipo-os-sugerido>
      {tipo.cor && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tipo.cor }} aria-hidden />}
      <span className="truncate">{tipo.nome}</span>
    </span>
  );
}

function CompletarPadrao({ aoCompletar }: { aoCompletar: () => void }) {
  const [enviando, setEnviando] = useState(false);
  async function completar() {
    setEnviando(true);
    try {
      const r = await fetch("/api/tipos-problema/padrao", { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível completar a lista.", "erro"); return; }
      toast(d.criados ? `${plural(d.criados, "tipo da lista padrão acrescentado", "tipos da lista padrão acrescentados")}.` : "A lista já tem todos os tipos padrão.");
      aoCompletar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface-alt/50 px-3 py-2 text-sm" data-completar-padrao>
      <span className="text-ink-muted">Lista padrão de climatização: acrescenta os tipos que faltam (os seus não mudam).</span>
      <button type="button" onClick={completar} disabled={enviando} className="btn-secondary shrink-0" data-completar-padrao-botao>
        <ListPlus className="w-4 h-4" aria-hidden /> {enviando ? "Completando…" : "Completar com a lista padrão"}
      </button>
    </div>
  );
}
