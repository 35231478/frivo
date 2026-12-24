"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { buscarNoItem } from "@/lib/navegacao/busca-config";
import { hrefSecaoConfig, type ItemConfig, type SecaoConfig } from "@/lib/navegacao/configuracoes";
import { blocosDaGaveta } from "@/lib/navegacao/configuracoes-modulo";

const LINHA = "flex items-center gap-3 w-full min-h-11 px-2 -mx-2 py-2 rounded-md text-left text-sm text-ink hover:bg-surface-alt";

/**
 * Configurações sem sair da tela (como a gaveta do Conta Azul): abre nos links mais usados, em blocos, e "Mais
 * configurações" troca a lista dentro da MESMA gaveta por todas, separadas por grupo. A tela de trás continua até um
 * item ser aberto. Quem não tem nenhum dos links mais usados já vê todas. A página de Configurações segue igual.
 */
export function GavetaConfiguracoes({ aberto, onFechar, secoes, titulo = "Configurações" }: { aberto: boolean; onFechar: () => void; secoes: SecaoConfig[]; titulo?: string }) {
  const [todas, setTodas] = useState(false);
  const [busca, setBusca] = useState("");
  const blocos = blocosDaGaveta(secoes);
  const nosBlocos = blocos.reduce((n, b) => n + b.length, 0);
  const noTotal = secoes.reduce((n, s) => n + s.subgrupos.reduce((m, g) => m + g.itens.length, 0), 0);
  const mostraTodas = todas || nosBlocos === 0;
  const achados = busca.trim() ? secoes.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.flatMap((i) => {
    const a = buscarNoItem(i, busca, s.label);
    return a ? [{ i, ordem: a.ordem }] : [];
  }))).sort((x, y) => x.ordem - y.ordem).map((x) => x.i) : null;
  function fechar() { onFechar(); setTodas(false); setBusca(""); }

  const item = (i: ItemConfig) => (
    <li key={i.id}>
      <Link href={i.pagina ? i.href : hrefSecaoConfig(i.id)} onClick={fechar} className={LINHA} data-item-gaveta-config={i.id}>
        <i.icone className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{i.label}</span>
      </Link>
    </li>
  );

  return (
    <Drawer aberto={aberto} onFechar={fechar} titulo={mostraTodas && nosBlocos > 0 ? "Mais configurações" : titulo} largura="w-full sm:max-w-md" alteracoesNaoSalvas={false}>
      <div className="space-y-4" data-gaveta-atalhos-config={mostraTodas ? "todas" : "blocos"}>
        {mostraTodas && nosBlocos > 0 && (
          <button type="button" onClick={() => { setTodas(false); setBusca(""); }} data-voltar-gaveta-config
            className="inline-flex items-center gap-1 min-h-9 text-sm font-semibold text-primary-600 hover:text-primary-700">
            <ChevronLeft className="w-4 h-4" aria-hidden /> Voltar
          </button>
        )}
        <Input type="text" role="searchbox" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar configuração" aria-label="Pesquisar configuração" />
        {achados ? (
          achados.length ? <ul>{achados.map(item)}</ul> : <p className="py-6 text-center text-sm text-ink-muted">Nenhuma configuração encontrada.</p>
        ) : mostraTodas ? (
          secoes.map((s) => (
            <section key={s.id} data-grupo-gaveta-config={s.id}>
              <h3 className="text-xs font-semibold text-ink-muted mb-1">{s.label}</h3>
              <ul>{s.subgrupos.flatMap((g) => g.itens).map(item)}</ul>
            </section>
          ))
        ) : (
          <div className="divide-y divide-surface-border">
            {blocos.map((b) => <ul key={b[0].id} className="py-3 first:pt-0" data-bloco-gaveta-config>{b.map(item)}</ul>)}
            {noTotal > nosBlocos && (
              <div className="pt-3">
                <button type="button" onClick={() => setTodas(true)} className={LINHA} data-mais-configuracoes>
                  <Settings className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> <span className="min-w-0 flex-1">Mais configurações</span>
                  <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
