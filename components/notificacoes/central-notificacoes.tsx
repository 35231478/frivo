"use client";

import { useState } from "react";
import { CheckCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { ListaNotificacoes } from "@/components/notificacoes/lista-notificacoes";
import { useNotificacoes } from "@/components/notificacoes/use-notificacoes";
import type { AbaNotificacoes, PaginaNotificacoes } from "@/lib/notificacoes/regras";

const VAZIO: Record<AbaNotificacoes, string> = {
  todas: "Nenhuma notificação.", "nao-lidas": "Nenhuma notificação por ler.", favoritas: "Nenhuma notificação favorita.",
};

/** A Central de notificações: a lista inteira do sino, com Todas, Não lidas e Favoritas. */
export function CentralNotificacoes({ inicial }: { inicial: PaginaNotificacoes }) {
  const [aba, setAba] = useState<AbaNotificacoes>("todas");
  const { pagina, erro, carregandoMais, recarregar, carregarMais, marcar, marcarTodas } = useNotificacoes(aba, inicial);
  // Em Não lidas a linha marcada fica, apagada, até a próxima leitura: some só ao sair da aba
  const itens = (pagina?.itens ?? []).filter((i) => aba !== "favoritas" || i.favorita);
  return (
    <div className="space-y-4" data-central-notificacoes>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Notificações</h1>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => void recarregar()} data-atualizar><RefreshCw className="w-4 h-4" aria-hidden /> Atualizar</Button>
          <Button type="button" variant="outline" onClick={marcarTodas} disabled={!pagina?.naoLidas} data-marcar-todas><CheckCheck className="w-4 h-4" aria-hidden /> Marcar todas como lidas</Button>
        </div>
      </div>
      <div className="card overflow-hidden">
        <Tabs active={aba} onChange={(id) => setAba(id as AbaNotificacoes)} tabs={[
          { id: "todas", label: "Todas", badge: pagina?.total },
          { id: "nao-lidas", label: "Não lidas", badge: pagina?.naoLidas },
          { id: "favoritas", label: "Favoritas", badge: pagina?.favoritas },
        ]}>
          {() => (
            <div>
              {erro && <p className="px-4 py-3 text-sm text-atrasado" role="alert">{erro}</p>}
              {!pagina ? (!erro && <p className="text-sm text-ink-muted text-center py-10">Carregando...</p>)
                : itens.length === 0 ? <p className="text-sm text-ink-muted text-center py-10" data-sem-notificacoes>{VAZIO[aba]}</p>
                : <ListaNotificacoes itens={itens} onMarcar={marcar} />}
              {pagina?.temMais && (
                <div className="p-4 text-center border-t border-surface-linha">
                  <Button type="button" variant="outline" onClick={() => void carregarMais()} disabled={carregandoMais} data-carregar-mais>{carregandoMais ? "Carregando..." : "Carregar mais"}</Button>
                </div>
              )}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
