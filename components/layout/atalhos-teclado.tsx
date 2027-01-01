"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { ATALHOS_NOVO, ESPERA_ATALHO_MS, itensNovoPermitidos, lerTecla, podeTransferir, TECLA_NOVO, TECLA_TRANSFERENCIA, teclaDaTela } from "@/lib/atalhos/novo";

const Tecla = ({ children }: { children: React.ReactNode }) => (
  <kbd className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 text-xs font-semibold text-ink bg-surface-alt border border-surface-border rounded">{children}</kbd>
);

/**
 * A escuta dos atalhos do menu Novo (lib/atalhos/novo), montada uma vez no layout do painel: Alt+letra (ou N e a letra)
 * abre o cadastro; enquanto o N espera, uma faixa no canto mostra as letras; "?" abre a lista de atalhos.
 */
export function AtalhosTeclado() {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const permitidos = useMemo(() => itensNovoPermitidos(pode, tem), [pode, tem]);
  const esperando = useRef<number | null>(null);
  const [aguardando, setAguardando] = useState(false);
  const [ajuda, setAjuda] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function aoTeclar(e: KeyboardEvent) {
      // Num campo de texto ou com uma janela aberta (modal, gaveta, confirmação), a tecla é deles
      if (teclaDaTela(e, document)) return;
      const r = lerTecla(e, esperando.current, Date.now(), permitidos);
      esperando.current = r.esperando;
      clearTimeout(timer);
      setAguardando(r.esperando !== null);
      if (r.esperando !== null) timer = setTimeout(() => { esperando.current = null; setAguardando(false); }, ESPERA_ATALHO_MS);
      if (!r.acao) return;
      e.preventDefault();
      if (r.acao.tipo === "novo") router.push(r.acao.href);
      else setAjuda(true);
    }
    window.addEventListener("keydown", aoTeclar);
    return () => { window.removeEventListener("keydown", aoTeclar); clearTimeout(timer); };
  }, [permitidos, router]);

  const meus = ATALHOS_NOVO.filter((a) => permitidos.includes(a.item));
  return (
    <>
      {aguardando && (
        <div role="status" aria-live="polite" data-atalho-aguardando
          className="hidden md:flex fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-max max-w-[min(60rem,calc(100vw-2rem))] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-surface-border bg-surface px-3 py-2 shadow-lg text-sm text-ink">
          <span className="font-medium">Novo:</span>
          {meus.map((a) => <span key={a.item} className="inline-flex items-center gap-1.5 whitespace-nowrap"><Tecla>{a.tecla.toUpperCase()}</Tecla> {a.rotulo}</span>)}
        </div>
      )}
      <Modal aberto={ajuda} onFechar={() => setAjuda(false)} titulo="Atalhos de teclado" tamanho="md">
        <div className="space-y-4 text-sm" data-atalhos-lista>
          {meus.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Novo</h3>
              <ul className="divide-y divide-surface-border">
                {meus.map((a) => (
                  <li key={a.item} className="flex items-center justify-between py-2" data-atalho={a.item}>
                    <span className="text-ink">{a.rotulo}</span>
                    <span className="inline-flex items-center gap-1 text-ink-muted">
                      <Tecla>Alt</Tecla>+<Tecla>{a.tecla.toUpperCase()}</Tecla>
                      <span className="ml-2">ou</span> <Tecla>{TECLA_NOVO.toUpperCase()}</Tecla> depois <Tecla>{a.tecla.toUpperCase()}</Tecla>
                    </span>
                  </li>
                ))}
                {podeTransferir(pode, tem) && (
                  <li className="flex items-center justify-between py-2" data-atalho="transferencia">
                    <span className="text-ink">Transferência</span>
                    <span className="inline-flex items-center gap-1 text-ink-muted"><Tecla>Alt</Tecla>+<Tecla>{TECLA_TRANSFERENCIA.toUpperCase()}</Tecla></span>
                  </li>
                )}
              </ul>
            </section>
          )}
          <section>
            <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Pesquisa e listas</h3>
            <ul className="divide-y divide-surface-border">
              <li className="flex items-center justify-between py-2" data-atalho-busca><span className="text-ink">Pesquisar no sistema</span><span className="inline-flex items-center gap-1"><Tecla>Ctrl</Tecla>+<Tecla>K</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Ir para a busca da lista</span><Tecla>/</Tecla></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Da busca para as linhas da lista</span><span className="inline-flex items-center gap-1"><Tecla>↓</Tecla><Tecla>↑</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Esta lista de atalhos</span><Tecla>?</Tecla></li>
            </ul>
          </section>
          <section data-atalhos-janelas>
            <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Janelas e formulários</h3>
            <ul className="divide-y divide-surface-border">
              <li className="flex items-center justify-between py-2"><span className="text-ink">Próximo campo / campo anterior</span><span className="inline-flex items-center gap-1"><Tecla>Tab</Tecla> / <Tecla>Shift</Tecla>+<Tecla>Tab</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Ajuda do campo</span><Tecla>F1</Tecla></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Confirmar a janela</span><Tecla>Enter</Tecla></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Salvar de qualquer campo</span><span className="inline-flex items-center gap-1"><Tecla>Ctrl</Tecla>+<Tecla>Enter</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Salvar e criar outro</span><span className="inline-flex items-center gap-1"><Tecla>Ctrl</Tecla>+<Tecla>Shift</Tecla>+<Tecla>Enter</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Fechar ou cancelar</span><Tecla>Esc</Tecla></li>
            </ul>
          </section>
          <section data-atalhos-campos>
            <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Data</h3>
            <ul className="divide-y divide-surface-border">
              <li className="flex items-center justify-between py-2"><span className="text-ink">Data de hoje</span><Tecla>H</Tecla></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Um dia a mais / a menos</span><span className="inline-flex items-center gap-1"><Tecla>↑</Tecla> / <Tecla>↓</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Abrir o calendário</span><span className="inline-flex items-center gap-1"><Tecla>Alt</Tecla>+<Tecla>↓</Tecla></span></li>
              <li className="flex items-center justify-between py-2"><span className="text-ink">Data pela metade (5, 0503)</span><span className="text-ink-muted">completa este mês e este ano</span></li>
            </ul>
          </section>
          <p className="text-xs text-ink-muted">Os atalhos de Novo e de lista não valem com o cursor num campo. No Mac, o Alt é a tecla Option (⌥) e o Ctrl é a tecla Command (⌘).{meus.length ? " No menu Novo, cada item mostra o seu." : ""}</p>
        </div>
      </Modal>
    </>
  );
}
