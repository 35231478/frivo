"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { MSG_PERSONALIZADO, urlParaSalvar } from "@/lib/financeiro/relatorios-personalizados";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";

/** O que a barra guarda enquanto a pessoa ajusta os filtros (as telas trocam a consulta e podem tirar os parâmetros) */
interface Sessao { id: string; relatorioId: string; nome: string; periodoAtual: boolean; caminho: string }
const CHAVE = "frivo:relatorio-personalizado";

function lerSessao(): Sessao | null {
  try { return JSON.parse(sessionStorage.getItem(CHAVE) ?? "null"); } catch { return null; }
}

/**
 * A barra "Salvar relatório" do relatório personalizado (lacunas do Conta Azul, 22/12). Aparece só quando o relatório
 * foi aberto pelo "Novo relatório personalizado" ou pelo "Alterar os filtros" da aba Personalizados (`?personalizar=`),
 * e fica enquanto a pessoa está na tela desse relatório: ela ajusta os filtros da própria tela e salva o endereço.
 * Não muda nada na tela do relatório.
 */
export function BarraRelatorioPersonalizado() {
  const sp = useSearchParams();
  const caminho = usePathname();
  const router = useRouter();
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const id = sp.get("personalizar");
    const relatorioId = sp.get("prel");
    if (id && relatorioId) {
      const s: Sessao = { id, relatorioId, nome: sp.get("pnome") ?? "", periodoAtual: sp.get("patual") !== "0", caminho };
      sessionStorage.setItem(CHAVE, JSON.stringify(s));
      setSessao(s);
      return;
    }
    // Saiu da tela do relatório: o fluxo acaba (voltar depois à tela não reabre a barra)
    const s = lerSessao();
    if (s && s.caminho !== caminho) sessionStorage.removeItem(CHAVE);
    setSessao(s && s.caminho === caminho ? s : null);
  }, [sp, caminho]);

  if (!sessao || sessao.caminho !== caminho) return null;

  function encerrar() {
    sessionStorage.removeItem(CHAVE);
    setSessao(null);
  }

  async function salvar() {
    if (!sessao) return;
    setSalvando(true);
    const url = urlParaSalvar(caminho, window.location.search, sessao.periodoAtual);
    try {
      const novo = sessao.id === "novo";
      const r = await fetch(novo ? "/api/financeiro/relatorios/personalizados" : `/api/financeiro/relatorios/personalizados/${encodeURIComponent(sessao.id)}`, {
        method: novo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novo ? { nome: sessao.nome, relatorioId: sessao.relatorioId, url, periodoAtual: sessao.periodoAtual } : { url, periodoAtual: sessao.periodoAtual }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar o relatório. Tente de novo.", "erro"); return; }
      encerrar();
      toast(novo ? MSG_PERSONALIZADO.salvo : MSG_PERSONALIZADO.atualizado);
      router.push(`${URL_RELATORIOS}?aba=personalizados`);
    } catch { toast("Sem conexão. Tente novamente.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <div role="region" aria-label="Relatório personalizado" data-barra-personalizado
      className="fixed inset-x-2 bottom-20 sm:bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-[60] sm:w-[min(44rem,calc(100vw-2rem))] rounded-card border border-surface-border bg-white shadow-card-hover px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink truncate">Relatório personalizado: {sessao.nome}</p>
        <p className="text-sm text-ink-muted">
          {MSG_PERSONALIZADO.barra} {sessao.periodoAtual ? "O período não fica salvo: o relatório abre no período atual." : "O período escolhido fica salvo."}
        </p>
      </div>
      <div className="flex gap-2 shrink-0">
        <Button variant="secondary" size="sm" onClick={encerrar} disabled={salvando} data-personalizado-cancelar><X className="w-4 h-4" /> Cancelar</Button>
        <Button size="sm" onClick={salvar} loading={salvando} data-personalizado-salvar><Save className="w-4 h-4" /> {MSG_PERSONALIZADO.salvar}</Button>
      </div>
    </div>
  );
}
