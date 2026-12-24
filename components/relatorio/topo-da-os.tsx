import { AlertTriangle, ListChecks } from "lucide-react";
import { MAX_ITENS_TOPO, type ItemTopo, type TopoDaOs } from "@/lib/relatorio-os/topo-os";
import { ManterAncora } from "@/components/relatorio/manter-ancora";
import { EtiquetaSituacao } from "@/components/relatorio/relatorio-os-documento";
import { PRESO_AO_SEGUINTE, SEM_QUEBRA } from "@/components/relatorio/fotos-relatorio";
import { palavraNoIdioma, textosRelatorio, type IdiomaRelatorio } from "@/lib/relatorio-os/idioma";
import { ROTULO_SITUACAO } from "@/lib/relatorio-os/situacao";

/** O id da lista de equipamentos no alto do relatório */
export const ANCORA_INDICE = "equipamentos-da-os";
/** O toque com 44 px de altura no celular; no papel, a linha normal */
const TOQUE = "max-md:min-h-[44px] print:min-h-0";

/** "Secretaria" com a etiqueta e o texto; na tela, o toque leva ao equipamento */
function Linha({ item, idioma, children }: { item: Pick<ItemTopo, "id" | "onde"> & { situacao?: ItemTopo["situacao"] }; idioma: IdiomaRelatorio; children?: React.ReactNode }) {
  return (
    <li style={SEM_QUEBRA}>
      <a href={`#equipamento-${item.id}`} className={`group flex flex-col justify-center py-1.5 print:py-1 ${TOQUE}`} data-ir-equipamento={item.id}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-ink group-hover:underline">{item.onde}</span>
          {item.situacao && <EtiquetaSituacao situacao={item.situacao} idioma={idioma} />}
        </span>
        {children && <span className="text-sm text-ink break-words">{children}</span>}
      </a>
    </li>
  );
}

/** A lista do alto tem teto: o resto está na lista de equipamentos, logo abaixo */
function Mais({ n, texto }: { n: number; texto: string }) {
  return n > 0 ? <li><a href={`#${ANCORA_INDICE}`} className={`flex items-center text-sm font-semibold text-primary-700 hover:underline ${TOQUE}`} data-mais-no-indice>{texto.replace("{n}", String(n))}</a></li> : null;
}

/** A contagem por situação ("14 Normal", "3 Atenção"...), logo abaixo do texto do resumo */
export function ContagemDaOs({ topo, idioma }: { topo: TopoDaOs; idioma: IdiomaRelatorio }) {
  const t = textosRelatorio(idioma), nao = topo.naoAtendidos.length;
  if (!topo.contagem.length) return null;
  const COR = { FUNCIONANDO: "text-ok-texto", COM_RESTRICAO: "text-atencao-texto", PARADO: "text-atrasado-texto" };
  return (
    <ul className="mt-2 flex flex-wrap gap-2 text-sm" data-contagem-situacao>
      {topo.contagem.map((c) => (
        <li key={c.situacao} className={`rounded border border-surface-border bg-white px-2 py-0.5 ${COR[c.situacao]}`} data-situacao-contada={c.situacao}>
          <span className="font-bold tabular-nums">{c.n}</span> {palavraNoIdioma(ROTULO_SITUACAO[c.situacao], idioma)}
        </li>
      ))}
      {nao > 0 && <li className="rounded border border-surface-border bg-white px-2 py-0.5 text-ink-muted" data-situacao-contada="NAO_ATENDIDO"><span className="font-bold tabular-nums">{nao}</span> {nao === 1 ? t.naoAtendidoUm : t.naoAtendidoVarios}</li>}
    </ul>
  );
}

/** "Fora do normal" e "Para decidir", lado a lado; sem nada fora do normal e sem nada a decidir, não aparece */
export function ForaDoNormal({ topo, idioma }: { topo: TopoDaOs; idioma: IdiomaRelatorio }) {
  const t = textosRelatorio(idioma);
  const { foraDoNormal: fora, decidir, proximosPassos: passos } = topo;
  const nao = topo.contagem.length || fora.length ? topo.naoAtendidos : [];
  const temFora = fora.length + nao.length > 0, temDecidir = decidir.length + passos.length > 0;
  if (!temFora && !temDecidir) return null;
  const titulo = "flex items-center gap-1.5 text-sm font-semibold";
  return (
    <section className={`mt-3 grid grid-cols-1 gap-3 ${temFora && temDecidir ? "sm:grid-cols-2" : ""}`} data-secao="foraDoNormal">
      {temFora && (
        <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-4 py-3" data-fora-do-normal>
          <h2 className={`${titulo} text-atencao-texto`} style={PRESO_AO_SEGUINTE}><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {t.foraDoNormal}</h2>
          <ul className="mt-1 divide-y divide-atencao/20">
            {fora.slice(0, MAX_ITENS_TOPO).map((l) => <Linha key={l.id} item={l} idioma={idioma}>{l.textos.map((x, i) => <span key={i} className="block whitespace-pre-wrap">{x}</span>)}</Linha>)}
            <Mais n={fora.length - MAX_ITENS_TOPO} texto={t.maisNaLista} />
            {nao.length > 0 && (
              <li className="py-1.5 text-sm text-ink" data-nao-atendidos-topo>
                <span className="font-semibold">{t.naoAtendidos}:</span> {nao.slice(0, MAX_ITENS_TOPO).map((n) => n.onde).join("; ")}{nao.length > MAX_ITENS_TOPO ? ` +${nao.length - MAX_ITENS_TOPO}` : ""}
              </li>
            )}
          </ul>
        </div>
      )}
      {temDecidir && (
        <div className="rounded-lg border border-acento/30 bg-white px-4 py-3" data-para-decidir>
          <h2 className={`${titulo} text-primary-700`} style={PRESO_AO_SEGUINTE}><ListChecks className="w-4 h-4 shrink-0" aria-hidden /> {t.paraDecidir}</h2>
          <ul className="mt-1 divide-y divide-surface-border">
            {decidir.slice(0, MAX_ITENS_TOPO).map((l) => <Linha key={l.id} item={l} idioma={idioma}>{l.texto}</Linha>)}
            <Mais n={decidir.length - MAX_ITENS_TOPO} texto={t.maisNaLista} />
            {passos.map((p) => <li key={p} className="py-1.5 text-sm text-ink whitespace-pre-wrap" data-passo-topo><span className="font-semibold">{t.proximoPasso}:</span> {p}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Todos os equipamentos, com a situação; o toque leva ao equipamento. Só com mais de um */
export function IndiceDaOs({ topo, idioma }: { topo: TopoDaOs; idioma: IdiomaRelatorio }) {
  const t = textosRelatorio(idioma);
  if (!topo.indice) return null;
  const total = topo.indice.reduce((n, g) => n + g.linhas.length, 0);
  return (
    <nav id={ANCORA_INDICE} aria-label={t.equipamentos} className="mt-4 scroll-mt-4" data-secao="indice">
      <ManterAncora noToque />
      <h2 className="text-xs uppercase tracking-wider font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>{t.equipamentos} ({total})</h2>
      {topo.indice.map((g) => (
        <div key={g.setor ?? ""} className="mt-1" data-setor-indice={g.setor ?? ""}>
          {topo.indice!.length > 1 && <p className="pt-2 text-xs font-semibold text-ink" style={PRESO_AO_SEGUINTE}>{g.setor ?? t.semSetor}</p>}
          <ul className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-6">
            {g.linhas.map((l) => (
              <li key={l.id} className="border-b border-surface-border" style={SEM_QUEBRA}>
                <a href={`#equipamento-${l.id}`} className={`group flex items-center justify-between gap-3 py-1 ${TOQUE}`} data-ir-equipamento={l.id}>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink break-words group-hover:underline">{l.onde}</span>
                    <span className="block text-xs text-ink-muted break-words">{l.equipamento.split(" · ").map((p, i) => <span key={i}>{i > 0 && " · "}<span className="inline-block max-w-full">{p}</span></span>)}</span>
                  </span>
                  {l.situacao && <EtiquetaSituacao situacao={l.situacao} idioma={idioma} />}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
