"use client";

/**
 * Faturar o mês (docs/faturar-o-mes.md): a tela "A faturar" da competência. Por cliente, o que há para cobrar
 * (mensalidade dos contratos, OS concluídas, orçamentos executados), tudo marcado; desmarcar deixa para o próximo
 * faturamento. "Gerar faturas" faz uma fatura por cliente e mostra o resumo (faturas, notas, o que ficou de fora).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { plural } from "@/lib/texto/plural";
import { numeroFatura } from "@/lib/faturamento/fatura";
import {
  abrirAFaturar, aConferirMarcadas, chaveCompetencia, chavesValidas, clientesDaPagina, competenciaVizinha, CONFERIR_ANTES_DO_FRIVO, marcacaoCompleta, marcacaoInicial, podeMarcar, POR_PAGINA_FATURAR, rotuloCompetencia,
  selecaoDaPagina, totaisDeTudo, totaisDoCliente, totaisGerais,
  type AFaturar, type ClienteAFaturar, type FaturaGerada, type LinhaAFaturar, type ResumoFaturamento,
} from "@/lib/faturamento/faturar-mes";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

const ROTULO_TIPO: Record<LinhaAFaturar["tipo"], string> = { contrato: "Contrato", os: "OS", orcamento: "Orçamento" };

const hrefCompetencia = (c: { ano: number; mes: number }) => `/financeiro/faturar?competencia=${chaveCompetencia(c)}`;

function Caixa({ marcada, parcial = false, desabilitada = false, onChange, rotulo, ...dados }: {
  marcada: boolean; parcial?: boolean; desabilitada?: boolean; onChange: () => void; rotulo: string;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <input
      type="checkbox" aria-label={rotulo} checked={marcada} disabled={desabilitada} onChange={onChange} {...dados}
      ref={(el) => { if (el) el.indeterminate = parcial; }}
      className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
    />
  );
}

/** No celular a coluna Retenções não cabe: quando há retenção, ela vai para baixo do valor */
function RetencaoNoCelular({ valor }: { valor: number }) {
  if (!(valor > 0)) return null;
  return <span className="md:hidden block whitespace-normal text-[11px] font-normal text-ink-muted" data-retencao-celular>Retenções {formatarMoeda(valor)}</span>;
}

function LinhaOrigem({ linha, marcada, habilitada, alternar }: { linha: LinhaAFaturar; marcada: boolean; habilitada: boolean; alternar: () => void }) {
  const ativa = marcada && habilitada;
  return (
    <tr className={cn("border-t border-surface-border", !ativa && "text-ink-muted")} data-linha-a-faturar={linha.chave} data-marcada={ativa ? "1" : "0"}>
      <td className={cn("py-2.5 pr-3 w-10", linha.dentroDe ? "pl-10" : "pl-4")}>
        <Caixa marcada={ativa} desabilitada={!habilitada} onChange={alternar} rotulo={`${linha.titulo}: cobrar nesta fatura`} />
      </td>
      {/* Celular: sem as colunas do tipo e das retenções (vão para baixo do título e do valor) e os valores sem largura fixa,
          para a linha caber mesmo com o aviso do bloqueio */}
      <td className="py-2.5 pr-3 w-28 text-xs text-ink-muted max-md:hidden">{linha.dentroDe ? "OS do contrato" : ROTULO_TIPO[linha.tipo]}</td>
      <td className="py-2.5 pr-3">
        <span className="md:hidden block text-[11px] text-ink-muted" data-tipo-celular>{linha.dentroDe ? "OS do contrato" : ROTULO_TIPO[linha.tipo]}</span>
        <LinkSePode href={linha.href} className="font-medium text-ink hover:text-primary-600 hover:underline" target="_blank">{linha.titulo}</LinkSePode>
        {linha.detalhe && <span className="text-ink-muted"> · {linha.detalhe}</span>}
        {linha.bloqueio && (
          <span className="md:ml-2 inline-flex align-middle" data-bloqueio>
            <StatusPill tom="atencao" tamanho="sm">Não pode ser cobrada agora</StatusPill>
            <Dica rotulo="Por quê" texto={linha.bloqueio} />
          </span>
        )}
        {linha.conferir && (
          <span className="md:ml-2 inline-flex align-middle" data-conferir>
            <StatusPill tom="atencao" tamanho="sm">Conferir no sistema anterior</StatusPill>
            <Dica rotulo="Por quê" texto={CONFERIR_ANTES_DO_FRIVO} />
          </span>
        )}
      </td>
      <td className="py-2.5 pr-3 md:w-36 2xl:w-48 text-right tabular-nums whitespace-nowrap max-md:hidden">{linha.retencoes > 0 ? formatarMoeda(linha.retencoes) : "—"}</td>
      <td className="py-2.5 pr-4 md:w-36 2xl:w-[26rem] text-right tabular-nums font-medium whitespace-nowrap">
        {formatarMoeda(linha.valor)}
        <RetencaoNoCelular valor={linha.retencoes} />
      </td>
    </tr>
  );
}

function BlocoCliente({ cliente, marcadas, setMarcadas }: {
  cliente: ClienteAFaturar; marcadas: Set<string>; setMarcadas: (f: (s: Set<string>) => Set<string>) => void;
}) {
  const livres = cliente.linhas.filter((l) => !l.bloqueio);
  const validas = chavesValidas(cliente, marcadas);
  const t = totaisDoCliente(cliente, marcadas);
  const todas = livres.length > 0 && livres.every((l) => marcadas.has(l.chave));
  const algumas = validas.length > 0;
  const resumoTexto = validas.length ? `${plural(validas.length, "item", "itens")} nesta fatura` : "Nada marcado: fica para o próximo faturamento";
  const nome = (
    <span className="inline-flex items-center gap-2 flex-wrap">
      {cliente.nome}
      {cliente.comAprovacao && (
        <span className="inline-flex items-center" data-com-aprovacao>
          <StatusPill tom="acento" tamanho="sm">Com aprovação</StatusPill>
          <Dica rotulo="Com aprovação" texto="A fatura vai antes para o cliente aprovar, pelo link. Aprovada, a nota sai." />
        </span>
      )}
      {cliente.porContrato && <StatusPill tom="previsto" tamanho="sm" data-por-contrato>Uma fatura por contrato</StatusPill>}
    </span>
  );
  function alternarCliente() {
    setMarcadas((s) => {
      const n = new Set(s);
      for (const l of livres) (todas ? n.delete(l.chave) : n.add(l.chave));
      return n;
    });
  }
  function alternar(chave: string) {
    setMarcadas((s) => {
      const n = new Set(s);
      if (n.has(chave)) n.delete(chave); else n.add(chave);
      return n;
    });
  }
  return (
    <section className="overflow-hidden" data-cliente-a-faturar={cliente.id}>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-surface-alt">
            <th className="py-3 pl-4 pr-3 w-10 text-left">
              <Caixa marcada={todas} parcial={!todas && algumas} desabilitada={!livres.length} onChange={alternarCliente} rotulo={`${cliente.nome}: marcar tudo`} data-marcar-cliente />
            </th>
            {/* O nome do cliente ocupa o tipo e o título; no celular, sem a coluna do tipo, só o título */}
            <th className="py-3 pr-3 text-left font-semibold text-ink max-md:hidden" colSpan={2}>{nome}</th>
            <th className="py-3 pr-3 text-left font-semibold text-ink md:hidden">{nome}</th>
            <th className="py-3 pr-3 md:w-36 2xl:w-48 text-right text-xs font-medium text-ink-muted max-md:hidden">Retenções</th>
            <th className="py-3 pr-4 md:w-36 2xl:w-[26rem] text-right text-xs font-medium text-ink-muted">Valor</th>
          </tr>
        </thead>
        <tbody>
          {cliente.linhas.map((l) => (
            <LinhaOrigem key={l.chave} linha={l} marcada={marcadas.has(l.chave)} habilitada={podeMarcar(l, marcadas)} alternar={() => alternar(l.chave)} />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-surface-border bg-surface-alt/50">
            <td />
            <td colSpan={2} className="py-2.5 pr-3 text-xs text-ink-muted max-md:hidden" data-resumo-cliente>{resumoTexto}</td>
            <td className="py-2.5 pr-3 text-xs text-ink-muted md:hidden">{resumoTexto}</td>
            <td className="py-2.5 pr-3 text-right tabular-nums text-ink-muted max-md:hidden">{t.retencoes > 0 ? formatarMoeda(t.retencoes) : "—"}</td>
            <td className="py-2.5 pr-4 text-right tabular-nums font-semibold text-ink" data-total-cliente>
              {formatarMoeda(t.bruto)}
              <RetencaoNoCelular valor={t.retencoes} />
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function textoNota(f: FaturaGerada) {
  if (f.caminho === "aprovacao") return "Enviada para o cliente aprovar";
  if (f.nota === "autorizada") return "Nota emitida";
  if (f.nota === "enviada") return "Nota enviada à prefeitura";
  return "Nota não emitida";
}

function ResumoGerado({ resumo, onFechar }: { resumo: ResumoFaturamento; onFechar: () => void }) {
  const { faturas, fora } = resumo;
  return (
    <Modal aberto onFechar={onFechar} titulo="Faturas geradas" tamanho="xl">
      <div className="space-y-5 text-sm" data-resumo-faturar>
        {faturas.length ? (
          <p className="text-ink" data-resumo-total>
            {plural(faturas.length, "fatura gerada", "faturas geradas")}, total de <strong>{formatarMoeda(resumo.total)}</strong>.
          </p>
        ) : <PrimeiraVez compacto frase="Nenhuma fatura gerada." />}
        {faturas.length > 0 && (
          <table className="w-full">
            <thead>
              <tr className="text-xs text-ink-muted text-left">
                <th className="pb-2 pr-3 font-medium">Fatura</th>
                <th className="pb-2 pr-3 font-medium">Cliente</th>
                <th className="pb-2 pr-3 font-medium">Situação</th>
                <th className="pb-2 font-medium text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {faturas.map((f) => (
                <tr key={f.id} className="border-t border-surface-border align-top" data-fatura-gerada={f.id}>
                  <td className="py-2 pr-3"><Link href={`/financeiro/faturas/${f.id}`} className="font-medium text-primary-600 hover:underline">{numeroFatura(f.numero)}</Link></td>
                  <td className="py-2 pr-3">{f.cliente}</td>
                  <td className="py-2 pr-3">
                    {textoNota(f)}
                    {f.pendencias.map((p) => <span key={p} className="block text-xs text-atencao-texto mt-0.5" data-pendencia>{p}</span>)}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatarMoeda(f.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {fora.length > 0 && (
          <div data-ficou-de-fora>
            <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Ficou de fora</h3>
            <ul className="space-y-1">
              {fora.map((x, i) => <li key={i} className="text-ink-muted"><span className="text-ink">{x.cliente}</span> · {x.item}: {x.motivo}</li>)}
            </ul>
          </div>
        )}
        <p className="text-xs text-ink-muted">O boleto sai pela fatura depois da nota autorizada.</p>
        <div className="flex justify-end gap-2">
          <Link href="/financeiro/contas-receber?fatura=1" className="btn-secondary" data-ver-faturas>Ver as faturas</Link>
          <button type="button" className="btn-primary" onClick={onFechar} data-fechar-resumo>Concluir</button>
        </div>
      </div>
    </Modal>
  );
}

/** "1.248 clientes": a contagem com o ponto de milhar (a tela em páginas mostra o total de todas) */
const qtd = (n: number, um: string, varios: string) => plural(n, um, varios).replace(/^\d+/, n.toLocaleString("pt-BR"));

/** "Gerar faturas" também emite a NFS-e (módulo fiscal e permissão) */
interface OpcoesFaturar { notaJunto?: boolean }

/** A página manda os dados compactos (lib/faturamento/faturar-mes › compactarAFaturar); a tela é a de sempre */
export function FaturarMesTela({ compacto, ...opcoes }: { compacto: string } & OpcoesFaturar) {
  const dados = useMemo(() => abrirAFaturar(compacto), [compacto]);
  return <FaturarMesView dados={dados} {...opcoes} />;
}

export function FaturarMesView({ dados, notaJunto = false }: { dados: AFaturar } & OpcoesFaturar) {
  const router = useRouter();
  const [marcadas, setMarcadas] = useState<Set<string>>(() => marcacaoInicial(dados));
  // Depois do "Gerar faturas" (ou outra competência) a lista é outra: volta a marcação inicial dela
  useEffect(() => { setMarcadas(marcacaoInicial(dados)); }, [dados]);
  const [gerando, setGerando] = useState(false);
  const [resumo, setResumo] = useState<ResumoFaturamento | null>(null);
  const t = useMemo(() => totaisGerais(dados, marcadas), [dados, marcadas]);
  const comp = dados.competencia;
  // Em páginas, como as listas (50 clientes por página): só a página aparece; a marcação vale para todas
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(POR_PAGINA_FATURAR);
  useEffect(() => { setPagina(1); }, [dados]);
  const topo = useRef<HTMLDivElement>(null);
  const daPagina = useMemo(() => clientesDaPagina(dados, pagina, porPagina), [dados, pagina, porPagina]);
  const tudo = useMemo(() => totaisDeTudo(dados), [dados]);
  const sel = useMemo(() => selecaoDaPagina(dados, daPagina, marcadas), [dados, daPagina, marcadas]);
  const nClientes = dados.clientes.length;
  const variasPaginas = nClientes > porPagina;
  function navegar(m: Record<string, string | null>) {
    if ("por" in m) { setPorPagina(Number(m.por ?? POR_PAGINA_FATURAR)); setPagina(1); }
    else setPagina(Number(m.pagina ?? 1));
    topo.current?.scrollIntoView({ block: "start" });
  }
  function alternarPagina() {
    setMarcadas((s) => {
      const n = new Set(s);
      for (const k of sel.livresDaPagina) (sel.pagina ? n.delete(k) : n.add(k));
      return n;
    });
  }

  async function gerar() {
    if (!t.clientes || gerando) return;
    // A nota não tem volta simples: a confirmação diz que ela também sai
    const avisoNota = notaJunto ? " As NFS-e são emitidas junto." : "";
    const anteriores = aConferirMarcadas(dados, marcadas);
    const mensalidades = plural(anteriores, "mensalidade anterior", "mensalidades anteriores");
    const avisoAnteriores = anteriores ? [` ${mensalidades} à entrada do contrato no Frivo:`, "conferir se o sistema anterior já cobrou."].join(" ") : "";
    const ok = await confirmar({
      titulo: "Gerar faturas",
      // Quem tem "Com aprovação" recebe o boletim de medição; os outros, a nota (a etiqueta e a dica do cliente dizem)
      mensagem: `Faturas de ${plural(t.clientes, "cliente", "clientes")}, total de ${formatarMoeda(t.bruto)}.${avisoNota}` + avisoAnteriores,
      confirmarTexto: "Gerar faturas",
    });
    if (!ok) return;
    setGerando(true);
    try {
      const clientes = dados.clientes.map((c) => ({ clienteId: c.id, chaves: chavesValidas(c, marcadas) })).filter((c) => c.chaves.length);
      const r = await fetch("/api/faturar-mes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia: chaveCompetencia(comp), clientes }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível gerar as faturas. Tente de novo.", "erro"); return; }
      setResumo(d as ResumoFaturamento);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setGerando(false); }
  }

  return (
    <div className="space-y-4 pb-24" data-tela-a-faturar>
      <div className="flex items-center gap-2">
        <h1 className="page-title">Faturar o mês</h1>
        <Dica rotulo="Faturar o mês" texto="Mensalidades, OS concluídas e orçamentos executados da competência, com uma fatura por cliente (serviços com retenções diferentes saem em faturas separadas). Desmarque o que fica para depois." />
      </div>

      <PainelDaLista>
      <div className="p-3 space-y-1" data-competencia={chaveCompetencia(comp)}>
        <p className="text-xs font-medium text-ink-muted">Competência</p>
        <div className="inline-flex items-center rounded-lg border border-surface-border bg-white">
          <Link href={hrefCompetencia(competenciaVizinha(comp, -1))} className="p-2 text-ink-muted hover:text-ink" aria-label="Mês anterior" data-mes-anterior><ChevronLeft className="w-4 h-4" /></Link>
          <span className="px-2 text-sm font-medium text-ink min-w-40 text-center first-letter:uppercase">{rotuloCompetencia(comp)}</span>
          <Link href={hrefCompetencia(competenciaVizinha(comp, 1))} className="p-2 text-ink-muted hover:text-ink" aria-label="Próximo mês" data-mes-seguinte><ChevronRight className="w-4 h-4" /></Link>
        </div>
      </div>

      {nClientes > 0 && (
        <div ref={topo} className="flex items-center justify-between gap-x-6 gap-y-2 flex-wrap px-4 py-3 scroll-mt-20" data-topo-a-faturar>
          <div className="flex items-center gap-3">
            <Caixa
              marcada={sel.pagina} parcial={!sel.pagina && sel.alguma} desabilitada={!sel.livresDaPagina.length} onChange={alternarPagina}
              rotulo={variasPaginas ? "Marcar os clientes desta página" : "Marcar tudo"} data-marcar-pagina
            />
            {/* O que há para faturar em TODAS as páginas (o marcado fica no rodapé) */}
            <p className="text-sm text-ink-muted" data-tudo-a-faturar>
              <span className="font-semibold text-ink">{qtd(nClientes, "cliente", "clientes")}</span>
              {" · "}{qtd(tudo.itens, "item", "itens")}{" · "}
              <span className="font-semibold text-ink tabular-nums" data-tudo-total>{formatarMoeda(tudo.bruto)}</span> a faturar
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm" data-selecao-todas>
            {sel.tudo ? (
              <>
                <span className="text-ink-muted">{nClientes > 1 ? `Todos os ${nClientes.toLocaleString("pt-BR")} clientes estão marcados.` : "Tudo marcado."}</span>
                <button type="button" className="text-acento hover:text-acento-hover underline underline-offset-2" onClick={() => setMarcadas(new Set())} data-desmarcar-todos>Desmarcar todos</button>
              </>
            ) : (
              <>
                {sel.pagina && variasPaginas && <span className="text-ink-muted">Os {daPagina.length.toLocaleString("pt-BR")} clientes desta página estão marcados.</span>}
                <button type="button" className="text-acento hover:text-acento-hover underline underline-offset-2" onClick={() => setMarcadas(marcacaoCompleta(dados))} data-selecionar-todos>
                  {nClientes > 1 ? `Selecionar todos os ${nClientes.toLocaleString("pt-BR")} clientes` : "Selecionar tudo"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {dados.clientes.length === 0 ? (
        <div>
          <SemResultado periodo frase={`Nada a faturar em ${rotuloCompetencia(comp)}.`} texto="Nenhuma mensalidade, OS concluída ou orçamento executado a cobrar. Contrato suspenso não entra." data-nada-a-faturar />
        </div>
      ) : (
        daPagina.map((c) => <BlocoCliente key={c.id} cliente={c} marcadas={marcadas} setMarcadas={setMarcadas} />)
      )}

      <div className="px-4 py-3 empty:hidden"><Paginacao total={nClientes} pagina={pagina} porPagina={porPagina} rotulo="clientes" padrao={POR_PAGINA_FATURAR} onNavegar={navegar} /></div>
      </PainelDaLista>

      {dados.clientes.length > 0 && (
        <div className="sticky bottom-0 z-10 -mx-1 px-1" data-rodape-a-faturar>
          {/* Celular: quebra linha, e o Gerar faturas vai para baixo, na largura toda (antes ficava fora da tela) */}
          <div className="card flex items-center justify-between gap-6 px-5 py-3 shadow-lg max-md:flex-wrap max-md:gap-3 max-md:px-4">
            <div className="flex items-center gap-4">
              <Link href="/financeiro/contas-receber" className="btn-secondary" data-voltar-receber>Voltar</Link>
              <p className="text-sm text-ink-muted" data-contagem>
                {t.itens ? `${qtd(t.clientes, "cliente", "clientes")} · ${qtd(t.itens, "item marcado", "itens marcados")}` : "Nada marcado"}
              </p>
            </div>
            <div className="flex items-center gap-8 max-md:w-full max-md:flex-wrap max-md:gap-x-4 max-md:gap-y-2 max-md:justify-between">
              <div className="text-right"><p className="text-xs text-ink-muted">Total bruto</p><p className="text-sm font-semibold tabular-nums" data-total-bruto>{formatarMoeda(t.bruto)}</p></div>
              <div className="text-right"><p className="text-xs text-ink-muted inline-flex items-center gap-1">Retenções previstas <Dica rotulo="Retenções previstas" texto="As retenções dos serviços de cada item (ISS retido e federais), pelo cadastro do serviço. O valor final sai na fatura." /></p><p className="text-sm font-semibold tabular-nums" data-total-retencoes>{formatarMoeda(t.retencoes)}</p></div>
              <div className="text-right"><p className="text-xs text-ink-muted">Total líquido</p><p className="text-base font-bold tabular-nums text-ink" data-total-liquido>{formatarMoeda(t.liquido)}</p></div>
              <button type="button" className="btn-primary inline-flex items-center gap-2 max-md:w-full max-md:justify-center" onClick={gerar} disabled={!t.clientes || gerando} data-gerar-faturas>
                <Receipt className="w-4 h-4" /> {gerando ? "Gerando…" : "Gerar faturas"}
              </button>
            </div>
          </div>
        </div>
      )}

      {resumo && <ResumoGerado resumo={resumo} onFechar={() => { setResumo(null); router.refresh(); }} />}
    </div>
  );
}
