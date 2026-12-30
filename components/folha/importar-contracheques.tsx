"use client";

/**
 * Importar contracheques (docs/folha-no-financeiro.md): enviar o PDF do contador, conferir ao lado do Frivo e confirmar, na
 * mesma janela em etapas da importação de receitas e despesas. Cada escolha refaz a conferência no servidor; nada é gravado
 * antes de Importar.
 */
import { useRef, useState, type ReactNode } from "react";
import { AlertCircle, FileText, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { MAX_BYTES_CONTRACHEQUES, type EscolhaDaPagina, type Escolhas, type PaginaDaPrevia, type PreviaContracheques } from "@/lib/folha/contracheque/previa";
import { plural } from "@/lib/texto/plural";
import { cn, formatarMoeda } from "@/lib/utils";

const API = "/api/folha/contracheques";
const ETAPAS = ["Arquivo", "Conferência"] as const;
const ACAO = "text-xs font-medium text-primary-600 hover:underline disabled:opacity-50";
const COLUNAS = "md:grid md:grid-cols-[minmax(0,1fr)_120px_120px_120px] md:gap-4";

export function ImportarContracheques({ competencia, aoFechar, aoFeito }: { competencia: string; aoFechar: () => void; aoFeito: () => void }) {
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [previa, setPrevia] = useState<PreviaContracheques | null>(null);
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const [manter, setManter] = useState(true);
  const [ocupado, setOcupado] = useState<"" | "lendo" | "gravando">("");
  const [erro, setErro] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function enviar(etapa: "previa" | "confirmar", o: { arquivos: File[]; escolhas: Escolhas; manter: boolean; total?: number }) {
    const fd = new FormData();
    for (const a of o.arquivos) fd.append("arquivo", a);
    fd.append("etapa", etapa);
    fd.append("pedido", JSON.stringify({ competencia, escolhas: o.escolhas, manterAnteriores: o.manter, ...(o.total !== undefined && { total: o.total }) }));
    const r = await fetch(API, { method: "POST", body: fd });
    return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) };
  }
  async function conferir(o: { arquivos?: File[]; escolhas?: Escolhas; manter?: boolean } = {}) {
    const p = { arquivos: o.arquivos ?? arquivos, escolhas: o.escolhas ?? escolhas, manter: o.manter ?? manter };
    setErro(""); setOcupado("lendo");
    try {
      const { ok, d } = await enviar("previa", p);
      if (!ok) { setErro(d.erro ?? "Não foi possível ler o PDF. Tente de novo."); return; }
      setPrevia(d.previa); setEscolhas(p.escolhas); setManter(p.manter);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(""); }
  }
  function escolher(lista: FileList | null | undefined) {
    const fs = [...(lista ?? [])];
    if (inputRef.current) inputRef.current.value = "";
    if (!fs.length) return;
    setArquivos(fs); setPrevia(null);
    if (fs.some((f) => !/\.pdf$/i.test(f.name))) { setErro("Envie o arquivo em PDF."); return; }
    if (fs.reduce((s, f) => s + f.size, 0) > MAX_BYTES_CONTRACHEQUES) { setErro("Os arquivos passam de 4 MB. Envie em partes."); return; }
    void conferir({ arquivos: fs, escolhas: {}, manter: true });
  }
  const mudar = (chave: string, e: EscolhaDaPagina) => void conferir({ escolhas: { ...escolhas, [chave]: { ...escolhas[chave], ...e } } });
  async function importar() {
    if (!previa) return;
    setErro(""); setOcupado("gravando");
    try {
      const { ok, status, d } = await enviar("confirmar", { arquivos, escolhas, manter, total: previa.resumo.total });
      if (ok) { toast(`${plural(d.importados, "contracheque importado", "contracheques importados")}: ${formatarMoeda(d.total)} a pagar.`); aoFeito(); return; }
      if (status === 409) await conferir();
      setErro(d.erro ?? "Não foi possível importar. Tente de novo.");
    } catch { setErro("Sem conexão. Veja na Folha do mês se entrou antes de tentar de novo."); } finally { setOcupado(""); }
  }

  const r = previa?.resumo;
  const fora = r ? previa.paginas.length - r.entram : 0;
  return (
    <Modal aberto onFechar={aoFechar} titulo={`Importar contracheques: ${rotuloCompetencia(competencia, true)}`} telaCheia>
      <div className="flex-1 flex flex-col gap-5" data-importar-contracheques={previa ? "conferencia" : "arquivo"}>
        <ol className="flex flex-wrap items-center gap-x-6 gap-y-2" data-passos>
          {ETAPAS.map((e, i) => {
            const atual = i === (previa ? 1 : 0);
            return (
              <li key={e} aria-current={atual ? "step" : undefined} className={cn("flex items-center gap-2 text-sm", atual ? "font-semibold text-ink" : "text-ink-muted")}>
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs tabular-nums", atual ? "bg-primary-600 border-primary-600 text-white" : "border-surface-border")}>{i + 1}</span>{e}
              </li>
            );
          })}
        </ol>
        {!previa && (
          <section className="rounded-card border border-dashed border-surface-border px-4 py-6 flex flex-col items-center gap-2 text-center"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!ocupado) escolher(e.dataTransfer.files); }} data-solte-aqui>
            <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => escolher(e.target.files)} data-campo="arquivo" />
            {arquivos.length
              ? <p className="flex max-w-full min-w-0 items-center gap-1.5 text-sm font-medium text-ink" /* largura-propria: diálogo: o nome do arquivo não passa da caixa */><FileText className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /><span className="truncate">{arquivos.length > 1 ? plural(arquivos.length, "arquivo", "arquivos") : arquivos[0].name}</span></p>
              : <p className="text-sm text-ink">Arraste o PDF para cá ou escolha no aparelho.</p>}
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={!!ocupado}><Upload className="w-4 h-4" /> {arquivos.length ? "Trocar arquivo" : "Escolher arquivo"}</Button>
            <p className="text-xs text-ink-muted">Folha Mensal do contador em PDF, até 4 MB.</p>
            {ocupado === "lendo" && <p className="flex items-center gap-1.5 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Lendo o PDF…</p>}
          </section>
        )}
        {previa && <Conferencia p={previa} ocupado={!!ocupado} manter={manter} aoMudar={mudar} aoManter={(v) => void conferir({ manter: v })} />}
        {erro && <p className="flex items-start gap-2 text-sm text-atrasado" role="alert" data-erro-contracheques><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {erro}</p>}
        <RodapeJanela className="mt-auto max-md:flex-wrap">
          {r && <p className="mr-auto text-sm text-ink max-md:order-first max-md:w-full" data-resumo-contracheques><span className="font-semibold tabular-nums">{formatarMoeda(r.total)}</span> a pagar{fora > 0 && <span className="text-atencao-texto"> · {plural(fora, "fica de fora", "ficam de fora")}</span>}</p>}
          <Button type="button" variant="outline" onClick={aoFechar} disabled={ocupado === "gravando"} data-cancelar-janela="">Cancelar</Button>
          {previa && <Button type="button" variant="outline" onClick={() => { setPrevia(null); setArquivos([]); setErro(""); }} disabled={!!ocupado} data-voltar-etapa>Voltar</Button>}
          {r && <Button type="button" onClick={importar} disabled={!r.entram || ocupado === "lendo"} loading={ocupado === "gravando"} data-confirmar-contracheques><span className="md:hidden">Importar {r.entram}</span><span className="max-md:hidden">Importar {plural(r.entram, "contracheque", "contracheques")}</span></Button>}
        </RodapeJanela>
      </div>
    </Modal>
  );
}

const Secao = ({ titulo, id, colunas, children }: { titulo: string; id: string; colunas?: boolean; children: ReactNode }) => (
  <section className="overflow-hidden rounded-card border border-surface-border" data-secao={id}>
    <div className={cn("bg-surface-alt px-4 py-3 text-xs font-medium text-ink-muted", COLUNAS)}>
      <h2 className="text-sm font-semibold text-ink">{titulo}</h2>
      {colunas && ["Contador", "Frivo", "A pagar"].map((c) => <span key={c} className="self-center text-right max-md:hidden">{c}</span>)}
    </div>
    <ul className="divide-y divide-surface-border">{children}</ul>
  </section>
);
const Valor = ({ rotulo, v, forte, ...dados }: { rotulo: string; v: number | null; forte?: boolean } & Record<`data-${string}`, string>) => (
  <span className={cn("block text-sm tabular-nums text-ink md:text-right", forte && "font-semibold")} {...dados}><span className="block text-xs font-normal text-ink-muted md:hidden">{rotulo}</span>{v === null ? "—" : formatarMoeda(v)}</span>
);

function Conferencia({ p, ocupado, manter, aoMudar, aoManter }: { p: PreviaContracheques; ocupado: boolean; manter: boolean; aoMudar: (chave: string, e: EscolhaDaPagina) => void; aoManter: (v: boolean) => void }) {
  const casadas = p.paginas.filter((x) => x.colaboradorId), soNoArquivo = p.paginas.filter((x) => !x.colaboradorId);
  const linha = (x: PaginaDaPrevia) => <Pagina key={x.chave} x={x} pessoas={p.pessoas} ocupado={ocupado} aoMudar={(e) => aoMudar(x.chave, e)} />;
  return (
    <div className={cn("space-y-5", ocupado && "opacity-60")} aria-busy={ocupado}>
      {soNoArquivo.length > 0 && <Secao titulo="Só no arquivo" id="so-no-arquivo" colunas>{soNoArquivo.map(linha)}</Secao>}
      {casadas.length > 0 && <Secao titulo="Colaboradores" id="colaboradores" colunas>{casadas.map(linha)}</Secao>}
      {p.soNoFrivo.length > 0 && (
        <Secao titulo="Sem contracheque" id="sem-contracheque">
          {p.soNoFrivo.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-ink"><span className="min-w-0">{x.nome}</span><span className="tabular-nums">{formatarMoeda(x.valor)}</span></li>)}
        </Secao>
      )}
      {p.guias.length > 0 && (
        <Secao titulo="Guias" id="guias">
          {p.guias.map((g) => (
            <li key={g.nome} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-ink" data-guia={g.nome}>
              <span>{g.nome}</span><span className="tabular-nums">{g.antes !== g.depois && <span className="mr-3 text-ink-muted line-through">{formatarMoeda(g.antes)}</span>}{formatarMoeda(g.depois)}</span>
            </li>
          ))}
        </Secao>
      )}
      {p.anteriores.length > 0 && (
        <label className="flex items-start gap-2 text-sm text-ink" data-manter-anteriores>
          <input type="checkbox" checked={manter} disabled={ocupado} onChange={(e) => aoManter(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary-600" />
          <span>Manter o contracheque já importado de {p.anteriores.map((a) => a.nome).join(", ")}</span>
        </label>
      )}
      {p.semContracheque.length > 0 && <p className="text-xs text-ink-muted" data-sem-contracheque>{plural(p.semContracheque.length, "página", "páginas")} sem contracheque: {p.semContracheque.join(", ")}</p>}
    </div>
  );
}

/** Uma página do arquivo: de quem é, os valores lado a lado e o que está diferente */
function Pagina({ x, pessoas, ocupado, aoMudar }: { x: PaginaDaPrevia; pessoas: PreviaContracheques["pessoas"]; ocupado: boolean; aoMudar: (e: EscolhaDaPagina) => void }) {
  const [trocando, setTrocando] = useState(false);
  const nome = pessoas.find((c) => c.id === x.colaboradorId)?.nome;
  const parecidas = pessoas.filter((c) => x.parecidos.includes(c.id)), outras = pessoas.filter((c) => !x.parecidos.includes(c.id));
  const opcao = (c: { id: string; nome: string }) => <option key={c.id} value={c.id}>{c.nome}</option>;
  const classe = "text-xs text-atencao-texto";
  return (
    <li className={cn("space-y-2 px-4 py-3 md:space-y-0", COLUNAS)} data-contracheque={x.chave} data-entra={x.entra ? "1" : "0"}>
      <div className="min-w-0 space-y-1">
        {nome && !trocando
          ? <p className="flex flex-wrap items-baseline gap-x-3 text-sm font-medium text-ink"><span className="min-w-0">{nome}</span><button type="button" className={ACAO} disabled={ocupado} onClick={() => setTrocando(true)} data-trocar-colaborador>Trocar</button></p>
          : !x.recusa && (
            <Select value={x.colaboradorId ?? (x.pulada ? "pular" : "")} disabled={ocupado} aria-label={`Colaborador de ${x.nome}`} data-colaborador className="md:max-w-sm" /* largura-propria: lista curta de nomes */
              onChange={(e) => { setTrocando(false); aoMudar({ colaboradorId: e.target.value === "pular" ? "" : e.target.value, mesmoAssim: false }); }}>
              <option value="" disabled>Escolha o colaborador</option>
              {parecidas.map(opcao)}
              <option value="pular">Não importar</option>
              {outras.map(opcao)}
            </Select>
          )}
        <p className="text-xs text-ink-muted">{[x.nome, x.codigo && `código ${x.codigo}`, `página ${x.pagina}`].filter(Boolean).join(" · ")}</p>
        {x.recusa && <p className="text-xs text-atrasado" data-recusa>{x.recusa}</p>}
        {x.problemas.map((t) => <p key={t} className="text-xs text-atrasado" data-problema>{t}</p>)}
        {x.aceitaMesmoAssim && (
          <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" className="h-4 w-4 accent-primary-600" checked={x.entra} disabled={ocupado} onChange={(e) => aoMudar({ mesmoAssim: e.target.checked })} data-mesmo-assim /> Importar mesmo assim</label>
        )}
        {x.diferencas.map((t) => <p key={t} className={classe} data-diferenca>{t}</p>)}
        {(x.somam.length > 0 || x.adiantamento > 0) && (
          <p className="text-xs text-ink-muted" data-composicao-a-pagar>{[...x.somam.map((s) => `+ ${s.nome} ${formatarMoeda(s.valor)}`), x.adiantamento > 0 && `− Adiantamento de salário ${formatarMoeda(x.adiantamento)}`].filter(Boolean).join(" ")}</p>
        )}
      </div>
      <div className="max-md:grid max-md:grid-cols-3 max-md:gap-2 md:contents">
        <Valor rotulo="Contador" v={x.liquido} data-liquido="" /><Valor rotulo="Frivo" v={x.frivo} data-frivo="" /><Valor rotulo="A pagar" v={x.aPagar} forte data-a-pagar="" />
      </div>
    </li>
  );
}
