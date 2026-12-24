"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { buscarNoItem } from "@/lib/navegacao/busca-config";
import { blocosDaGaveta, hrefSecaoConfig, type ItemConfig, type SecaoConfig, type SecaoConfigId } from "@/lib/navegacao/configuracoes";

/**
 * Configurações sem sair da tela (como a gaveta do Conta Azul): os links do dia a dia em três blocos e, em Mais
 * configurações, todos os grupos. A lista troca dentro da MESMA gaveta. A tela de trás continua até um item ser aberto. A página de Configurações segue igual.
 */
export function GavetaConfiguracoes({ aberto, onFechar, secoes }: { aberto: boolean; onFechar: () => void; secoes: SecaoConfig[] }) {
  const [grupo, setGrupo] = useState<SecaoConfigId | null>(null);
  const [mais, setMais] = useState(false);
  const [busca, setBusca] = useState("");
  const blocos = blocosDaGaveta(secoes);
  const nosBlocos = !mais && blocos.length > 0;
  const atual = secoes.find((s) => s.id === grupo) ?? null;
  const achados = busca.trim() ? secoes.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.flatMap((i) => {
    const a = buscarNoItem(i, busca, s.label);
    return a ? [{ i, ordem: a.ordem }] : [];
  }))).sort((x, y) => x.ordem - y.ordem).map((x) => x.i) : null;
  function fechar() { onFechar(); setGrupo(null); setMais(false); setBusca(""); }

  const linha = "flex items-center gap-3 w-full min-h-11 px-2 -mx-2 py-2 rounded-md text-left text-sm text-ink hover:bg-surface-alt";
  const item = (i: ItemConfig) => (
    <li key={i.id}>
      <Link href={i.pagina ? i.href : hrefSecaoConfig(i.id)} onClick={fechar} className={linha} data-item-gaveta-config={i.id}>
        <i.icone className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{i.label}</span>
      </Link>
    </li>
  );

  return (
    <Drawer aberto={aberto} onFechar={fechar} titulo={atual ? atual.label : nosBlocos ? "Configurações" : "Mais configurações"} largura="w-full sm:max-w-md" alteracoesNaoSalvas={false}>
      <div className="space-y-4" data-gaveta-atalhos-config={atual?.id ?? (nosBlocos ? "blocos" : "grupos")}>
        {atual && !achados ? (
          <>
            <button type="button" onClick={() => setGrupo(null)} data-voltar-gaveta-config
              className="inline-flex items-center gap-1 min-h-9 text-sm font-semibold text-primary-600 hover:text-primary-700">
              <ChevronLeft className="w-4 h-4" aria-hidden /> Todos os grupos
            </button>
            {atual.subgrupos.map((g) => (
              <section key={g.titulo || "principal"}>
                {g.titulo && <h3 className="text-xs font-semibold text-ink-muted mb-1">{g.titulo}</h3>}
                <ul>{g.itens.map(item)}</ul>
              </section>
            ))}
          </>
        ) : (
          <>
            {mais && !achados && (
              <button type="button" onClick={() => setMais(false)} data-voltar-blocos-config
                className="inline-flex items-center gap-1 min-h-9 text-sm font-semibold text-primary-600 hover:text-primary-700">
                <ChevronLeft className="w-4 h-4" aria-hidden /> Voltar
              </button>
            )}
            <Input type="text" role="searchbox" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar configuração" aria-label="Pesquisar configuração" />
            {achados ? (
              achados.length ? <ul>{achados.map(item)}</ul> : <p className="py-6 text-center text-sm text-ink-muted">Nenhuma configuração encontrada.</p>
            ) : nosBlocos ? (
              <>
                {blocos.map((b) => (
                  <section key={b.titulo} className="border-b border-surface-linha pb-3" data-bloco-gaveta-config={b.titulo}>
                    <h3 className="text-xs font-semibold text-ink-muted mb-1">{b.titulo}</h3>
                    <ul>{b.itens.map(item)}</ul>
                  </section>
                ))}
                <button type="button" onClick={() => setMais(true)} className={cn(linha, "font-semibold text-primary-600 hover:text-primary-700")} data-mais-configuracoes>
                  <span className="min-w-0 flex-1">Mais configurações</span> <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
                </button>
              </>
            ) : (
              <ul>
                {secoes.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setGrupo(s.id)} className={linha} data-grupo-gaveta-config={s.id}>
                      <s.icone className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{s.label}</span>
                      <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
