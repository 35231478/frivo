"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCheck, Clock, FileText, Mail, Percent, TrendingUp } from "lucide-react";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { JanelaAceite, JanelaCarta, JanelaPercentual } from "@/components/contratos/reajuste-janelas";
import { ReajustesAplicados } from "@/components/contratos/reajustes-aplicados";
import { aplicavelNoLote, linhasDoLote, TEXTO_FALTA, textoConfirmacaoLote, textoResultadoLote } from "@/lib/contratos/reajuste-lote";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { valorSemMoeda } from "@/lib/planilha";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { textoCompetencia, textoIndice, textoJaCobradas, textoPercentual, textoSemReajusteParaDecidir, textoSugestao, type ResumoReajustesLigados } from "@/lib/contratos/reajuste";
import type { LinhaAplicado, LinhaReajuste } from "@/lib/contratos/reajuste-server";

/** O "ocupado" do lote (o da linha é o id do contrato) */
const LOTE = "lote";
const ROTULO: Record<LinhaReajuste["situacao"], string> = { PENDENTE: "Para aplicar", ADIADO: "Adiado", EM_BREVE: "Em breve" };
const TOM: Record<LinhaReajuste["situacao"], TomStatus> = { PENDENTE: "atencao", ADIADO: "previsto", EM_BREVE: "acento" };

const mesAntes = (c: LinhaReajuste["aniversario"]) => (c.mes === 1 ? { ano: c.ano - 1, mes: 12 } : { ano: c.ano, mes: c.mes - 1 });

/** As colunas da planilha: a elástica é "Cliente · contrato"; o resto tem largura fixa. */
const COLUNAS: ColunaPro[] = [
  { id: "cliente", titulo: "Cliente · contrato", minimo: 160, obrigatoria: true, classe: "truncate" },
  { id: "aniversario", titulo: "Aniversário", largura: 112 },
  { id: "indice", titulo: "Índice", largura: 136 },
  { id: "valorAtual", titulo: "Hoje (R$)", largura: 112, alinhar: "direita" },
  { id: "valorNovo", titulo: "Novo (R$)", largura: 112, alinhar: "direita" },
  { id: "situacao", titulo: "Situação", largura: 176 },
  { id: "decidir", titulo: "Decidir", largura: 240, fixa: true },
];

const NOTA = "text-[11px] text-ink-subtle";

/** A situação e o que está pronto: o "até" do adiamento, a carta e o aceite */
function Situacao({ l }: { l: LinhaReajuste }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusPill tom={TOM[l.situacao]} tamanho="sm" data-situacao={l.situacao}>{ROTULO[l.situacao]}</StatusPill>
      {l.situacao === "ADIADO" && l.adiadoAte && <span className={NOTA}>até {formatarData(l.adiadoAte)}</span>}
      {l.falta && <span className="text-[11px] text-atencao-texto" data-falta={l.falta}>{TEXTO_FALTA[l.falta]}</span>}
      {l.carta && <span className={NOTA} data-carta={l.contratoId}>{l.carta.email ? "Carta enviada" : "Carta gerada"} em {formatarData(l.carta.em)}</span>}
      {l.aceite && <span className={NOTA} data-aceite={l.contratoId}>Aceite em {formatarData(l.aceite.em)}</span>}
    </span>
  );
}

/** O índice e o percentual; sem reajuste no cadastro, diz isso */
function Indice({ l }: { l: LinhaReajuste }) {
  return (
    <span className="inline-flex flex-col">
      <span>{textoIndice(l.indice) ?? <span className="text-ink-muted" data-sem-regra={l.contratoId}>Sem reajuste</span>}</span>
      {l.percentual > 0 && <span className="font-medium text-ink tabular-nums" data-percentual>{textoPercentual(l.percentual)}</span>}
    </span>
  );
}

/** A 1ª cobrança com o valor novo (quando não é a do aniversário) e o que já foi cobrado no valor antigo */
function Vigencia({ l }: { l: LinhaReajuste }) {
  const outra = l.valeDesde && (l.valeDesde.ano !== l.aniversario.ano || l.valeDesde.mes !== l.aniversario.mes);
  return (
    <>
      {outra && <p className={NOTA} data-vale-desde={l.contratoId}>Novo valor na cobrança de {textoCompetencia(l.valeDesde!)}</p>}
      {l.jaCobradas.length > 0 && <p className={`${NOTA} whitespace-normal`} data-ja-cobradas={l.contratoId}>{textoJaCobradas(l)}</p>}
    </>
  );
}

/**
 * "Reajustes a aplicar" (PR4, D8): os contratos que fazem aniversário, por qualquer índice (o que está sem reajuste no
 * cadastro também aparece, para ninguém ficar esquecido). Nada aplica sozinho: a pessoa informa o percentual do índice,
 * confere o valor antigo e o novo, manda a carta, registra o aceite de quem precisa e aplica só nos marcados. O valor novo
 * vai só às cobranças previstas do aniversário em diante. Também adia por 30 dias, dispensa o do ano ou desfaz.
 */
export function ReajustesView({ linhas, ligados = null, aplicados = [] }: { linhas: LinhaReajuste[]; ligados?: ResumoReajustesLigados | null; aplicados?: LinhaAplicado[] }) {
  // Aplicar/adiar/dispensar mexem no valor do contrato: POST /api/contratos/[id]/reajuste exige
  // "Contratos › editar". Sem a permissão a decisão não aparece — e o servidor recusa de todo modo.
  const { pode } = usePermissoes();
  const podeDecidir = pode("contratos", "editar");
  // O filtro dos cartões fica aqui: a seleção do lote é só do que está na tela (o Aplicar deixa de fora o que ainda falta algo)
  const [situacao, setSituacao] = useState<LinhaReajuste["situacao"] | null>(null);
  const mostradas = situacao ? linhas.filter((l) => l.situacao === situacao) : linhas;
  // Em ordem fixa: informar o percentual pode mudar a linha de lugar, e isso não desmarca ninguém
  const marcaveis = podeDecidir ? mostradas.map((l) => l.contratoId).sort() : [];
  return (
    <div className="space-y-4">
    <SelecaoLinhasProvider idsPagina={marcaveis}>
      <ReajustesCorpo linhas={linhas} ligados={ligados} podeDecidir={podeDecidir} situacao={situacao} setSituacao={setSituacao} mostradas={mostradas} />
    </SelecaoLinhasProvider>
    {podeDecidir && <ReajustesAplicados aplicados={aplicados} />}
    </div>
  );
}

function ReajustesCorpo({ linhas, ligados, podeDecidir, situacao, setSituacao, mostradas }: {
  linhas: LinhaReajuste[]; ligados: ResumoReajustesLigados | null; podeDecidir: boolean;
  situacao: LinhaReajuste["situacao"] | null; setSituacao: (s: LinhaReajuste["situacao"] | null) => void; mostradas: LinhaReajuste[];
}) {
  const router = useRouter();
  const { selecionados, limpar, idsPagina } = useSelecaoLinhas();
  const comLote = podeDecidir && idsPagina.length > 0;
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [dispensar, setDispensar] = useState<LinhaReajuste | null>(null);
  const [motivo, setMotivo] = useState("");
  // As janelas: o percentual e a carta valem para um ou vários; o aceite, para um
  const [percentual, setPercentual] = useState<LinhaReajuste[] | null>(null);
  const [carta, setCarta] = useState<LinhaReajuste[] | null>(null);
  const [aceite, setAceite] = useState<LinhaReajuste | null>(null);
  const fechar = () => { setPercentual(null); setCarta(null); setAceite(null); };
  const feito = () => { fechar(); router.refresh(); };

  const soma = (s: LinhaReajuste["situacao"]) => {
    const ls = linhas.filter((l) => l.situacao === s);
    return { q: ls.length, v: ls.reduce((t, l) => t + (l.valorNovo - l.valorAtual), 0) };
  };
  // Os cartões de resumo viram contadores (quantidade e o aumento por mês somado); o clique mostra só aquela situação
  const CONTADORES: { id: string; s: LinhaReajuste["situacao"]; rotulo: string; icone: Contador["icone"]; cor: string; dica?: string }[] = [
    { id: "pendentes", s: "PENDENTE", rotulo: "Para aplicar", icone: TrendingUp, cor: "text-atencao", dica: "O aumento por mês, somado, se todos forem aplicados." },
    { id: "adiados", s: "ADIADO", rotulo: "Adiados", icone: Clock, cor: "text-ink-muted" },
    { id: "em-breve", s: "EM_BREVE", rotulo: "Em breve", icone: CalendarClock, cor: "text-acento", dica: "O aniversário é no mês que vem (ou está no “Avisar antes”). Aplicado agora, vale só da cobrança do aniversário em diante." },
  ];
  const contadores: Contador[] = CONTADORES.map((c, i) => {
    const { q, v } = soma(c.s);
    return {
      id: c.id, rotulo: `${c.rotulo} · ${formatarMoeda(v)}`, valor: q, icone: c.icone, cor: c.cor, dica: c.dica, principal: i === 0,
      ativo: situacao === c.s, onClick: () => setSituacao(situacao === c.s ? null : c.s),
    };
  });
  const marcados = mostradas.filter((l) => selecionados.has(l.contratoId));
  const lote = linhasDoLote(mostradas, selecionados);
  const comValorNovo = marcados.filter((l) => l.percentual > 0 && l.valeDesde);
  const contadoresUi = (
    <span className="flex flex-wrap items-center gap-3">
      <ContadoresLista contadores={contadores} className="max-md:flex-wrap max-md:overflow-visible" />
      {marcados.length > 0 && (
        <Button type="button" variant="outline" size="sm" onClick={() => setPercentual(marcados)} data-percentual-lote={marcados.length}>
          <Percent className="w-4 h-4" aria-hidden /> Informar percentual
        </Button>
      )}
      {comValorNovo.length > 0 && (
        <Button type="button" variant="outline" size="sm" onClick={() => setCarta(comValorNovo)} data-carta-lote={comValorNovo.length}>
          <Mail className="w-4 h-4" aria-hidden /> Carta
        </Button>
      )}
      {lote.length > 0 && (
        <Button type="button" variant="primary" size="sm" onClick={aplicarLote} loading={ocupado === LOTE} data-aplicar-lote={lote.length}>
          <CheckCheck className="w-4 h-4" aria-hidden /> Aplicar {lote.length === 1 ? "1 selecionado" : `${lote.length} selecionados`}
        </Button>
      )}
    </span>
  );
  const rotuloSituacao = CONTADORES.find((c) => c.s === situacao)?.rotulo;

  async function decidir(l: LinhaReajuste, corpo: Record<string, unknown>, sucesso: string) {
    setOcupado(l.contratoId);
    try {
      const r = await fetch(`/api/contratos/${l.contratoId}/reajuste`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano: l.aniversario.ano, ...corpo }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return false; }
      toast(d.texto ?? sucesso);
      router.refresh();
      return true;
    } catch { toast("Sem conexão. Tente de novo.", "erro"); return false; } finally { setOcupado(null); }
  }

  async function aplicar(l: LinhaReajuste) {
    const ok = await confirmar({
      titulo: "Aplicar reajuste",
      mensagem: `${textoSugestao(l.numero, l)} O valor novo vale só para as cobranças futuras; o já cobrado não muda.`,
      confirmarTexto: "Aplicar",
    });
    if (ok) await decidir(l, { acao: "APLICAR", valorEsperado: l.valorAtual, valorNovoEsperado: l.valorNovo }, "Reajuste aplicado.");
  }
  // O lote: um contrato por vez, pela mesma rota do "Aplicar" da linha; o que falhar fica marcado, com o motivo
  async function aplicarLote() {
    const alvo = lote;
    if (!alvo.length) return;
    const ok = await confirmar({ titulo: "Aplicar os reajustes selecionados", mensagem: textoConfirmacaoLote(alvo, marcados.length - alvo.length), confirmarTexto: "Aplicar todos" });
    if (!ok) return;
    setOcupado(LOTE);
    let aplicados = 0;
    const falhas: string[] = [];
    try {
      for (const l of alvo) {
        try {
          const r = await fetch(`/api/contratos/${l.contratoId}/reajuste`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ano: l.aniversario.ano, acao: "APLICAR", valorEsperado: l.valorAtual, valorNovoEsperado: l.valorNovo }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) aplicados++;
          else falhas.push(`${l.numero}: ${d.erro ?? "não foi possível aplicar"}`);
        } catch { falhas.push(`${l.numero}: erro de conexão`); }
      }
    } finally { setOcupado(null); }
    toast(textoResultadoLote(aplicados, falhas.length), falhas.length && !aplicados ? "erro" : undefined);
    for (const f of falhas.slice(0, 3)) toast(f, "erro");
    limpar();
    router.refresh();
  }
  const adiar = (l: LinhaReajuste) => decidir(l, { acao: "ADIAR", dias: 30 }, "Reajuste adiado por 30 dias.");
  async function confirmarDispensa() {
    if (!dispensar) return;
    if (await decidir(dispensar, { acao: "DISPENSAR", motivo }, `Reajuste de ${dispensar.aniversario.ano} dispensado.`)) { setDispensar(null); setMotivo(""); }
  }

  const LINK = "text-xs font-semibold text-acento hover:underline disabled:opacity-50";
  const Acoes = ({ l }: { l: LinhaReajuste }) => {
    if (!podeDecidir) return <span className={NOTA} data-sem-permissao={l.contratoId}>Só quem edita contratos decide</span>;
    const parado = ocupado === l.contratoId;
    return (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-acoes={l.contratoId}>
        {l.aplicavel && <button type="button" onClick={() => aplicar(l)} disabled={parado} className={LINK} data-aplicar={l.contratoId}>Aplicar</button>}
        {l.falta === "PERCENTUAL" && <button type="button" onClick={() => setPercentual([l])} className={LINK} data-informar={l.contratoId}>Informar percentual</button>}
        {l.falta === "RENOVACAO" && <Link prefetch={false} href={`/contratos/${l.contratoId}?acao=renovar`} className={LINK} data-renovar={l.contratoId}>Renovar</Link>}
        {l.exigeAceite && l.falta !== "PERCENTUAL" && l.falta !== "RENOVACAO" && (
          <button type="button" onClick={() => setAceite(l)} className={l.aceite ? "text-xs text-ink-muted hover:text-ink hover:underline" : LINK} data-registrar-aceite={l.contratoId}>{l.aceite ? "Aceite" : "Registrar aceite"}</button>
        )}
        {!l.falta && !l.aplicavel && <span className={NOTA}>Aplica a partir de {textoCompetencia(mesAntes(l.aniversario))}</span>}
        {l.situacao === "PENDENTE" && <button type="button" onClick={() => adiar(l)} disabled={parado} className="text-xs text-ink-muted hover:text-ink hover:underline disabled:opacity-50" data-adiar={l.contratoId}>Adiar 30 dias</button>}
        <button type="button" onClick={() => { setMotivo(""); setDispensar(l); }} disabled={parado} className="text-xs text-ink-muted hover:text-atrasado-texto hover:underline disabled:opacity-50" data-dispensar={l.contratoId}>Dispensar</button>
      </span>
    );
  };

  return (
    <div className="space-y-3" data-tela-reajustes>
      <CabecalhoLista
        titulo="Reajustes a aplicar" total={linhas.length}
        ajuda={<Dica rotulo="Reajustes a aplicar" texto="Contratos que fazem aniversário neste mês ou no próximo, e os que já fizeram e ninguém decidiu. Nada aplica sozinho. Aplicado, vale da cobrança do aniversário em diante; o já cobrado não muda." />}
        maisAcoes={<MaisAcoes acoes={[{ id: "contratos", rotulo: "Ver contratos", icone: FileText, href: "/contratos", dados: { "data-ir-contratos": "" } }]} />}
      />
      {rotuloSituacao && (
        <FiltrosAplicados filtros={[]} navegar={() => {}} extras={[{ id: "situacao", texto: `Situação: ${rotuloSituacao}`, remover: () => setSituacao(null) }]} />
      )}

      {linhas.length === 0 ? (
        <div className="card overflow-hidden">
        <BarraDaLista esquerda={contadoresUi} />
        <div className="flex flex-col items-center gap-2 py-10 px-4 text-center" data-lista-vazia>
          <TrendingUp className="w-6 h-6 text-ink-subtle" />
          <p className="text-sm font-medium text-ink">Nenhum reajuste para decidir</p>
          <p className="text-xs text-ink-muted max-w-sm" data-reajustes-ligados={ligados?.ligados ?? 0}>{textoSemReajusteParaDecidir(ligados ?? { ligados: 0, proximo: null })}</p>
        </div>
        </div>
      ) : (
        <TabelaPro
          tela="contratos-reajustes"
          atributos={{ "data-reajustes-lista": true }}
          colunas={comLote ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }, ...COLUNAS] : COLUNAS}
          linhas={mostradas.map((l) => ({
            id: l.contratoId,
            atributos: { "data-linha-reajuste": l.contratoId },
            titulos: { cliente: l.cliente },
            classe: "align-top",
            celulas: {
              sel: <CheckboxSelecao id={l.contratoId} rotulo={l.numero} />,
              cliente: (
                <>
                  <p className="font-medium text-ink truncate">{l.cliente}</p>
                  <p className="text-[11px] text-ink-subtle truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link></p>
                  <Vigencia l={l} />
                </>
              ),
              aniversario: <span data-aniversario>{textoCompetencia(l.aniversario)}</span>,
              indice: <Indice l={l} />,
              valorAtual: <span className="text-ink-muted" data-valor-atual>{valorSemMoeda(l.valorAtual)}</span>,
              valorNovo: <span className="font-semibold text-ink" data-valor-novo>{l.percentual > 0 ? valorSemMoeda(l.valorNovo) : "—"}</span>,
              situacao: <Situacao l={l} />,
              decidir: <Acoes l={l} />,
            },
          }))}
          cartoes={
            <ul className="divide-y divide-surface-border">
              <li><BarraDaLista esquerda={contadoresUi} /></li>
              {mostradas.map((l) => (
                <li key={l.contratoId} className="px-4 py-3 space-y-1.5" data-linha-reajuste={l.contratoId}>
                  <div className="flex items-start justify-between gap-2">
                    {comLote && <span className="pt-0.5"><CheckboxSelecao id={l.contratoId} rotulo={l.numero} /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink truncate">{l.cliente}</p>
                      <p className="text-xs text-ink-muted truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link> · aniversário {textoCompetencia(l.aniversario)}</p>
                    </div>
                    <Situacao l={l} />
                  </div>
                  <p className="text-sm text-ink tabular-nums" data-de-para>
                    {formatarMoeda(l.valorAtual)}
                    {l.percentual > 0 && <> → <span className="font-semibold">{formatarMoeda(l.valorNovo)}</span></>}
                    <span className="text-ink-muted"> · {[textoIndice(l.indice) ?? "Sem reajuste", l.percentual > 0 ? textoPercentual(l.percentual) : ""].filter(Boolean).join(" ")}</span>
                  </p>
                  <Vigencia l={l} />
                  <Acoes l={l} />
                </li>
              ))}
            </ul>
          }
          barra={contadoresUi}
        />
      )}

      {/* Fora do espaçamento da tela: a margem do space-y descia o fundo escuro da janela */}
      <div className="contents">
      <JanelaPercentual alvo={percentual} onFechar={fechar} onFeito={feito} />
      <JanelaCarta alvo={carta} onFechar={fechar} onFeito={feito} />
      <JanelaAceite alvo={aceite} onFechar={fechar} onFeito={feito} />
      <Modal aberto={!!dispensar} onFechar={() => setDispensar(null)} titulo="Dispensar o reajuste" tamanho="sm">
        {dispensar && (
          <div className="space-y-3" data-modal-dispensar>
            <p className="text-sm text-ink">
              O contrato {dispensar.numero} fica em {formatarMoeda(dispensar.valorAtual)} até o aniversário de {dispensar.aniversario.ano + 1}.
            </p>
            <label className="block text-sm font-medium text-ink" htmlFor="motivo-dispensa">Motivo (opcional)</label>
            <Textarea id="motivo-dispensa" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente negociou manter o valor" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDispensar(null)}>Voltar</Button>
              <Button variant="danger" loading={ocupado === dispensar.contratoId} onClick={confirmarDispensa} data-confirmar-dispensa>Dispensar</Button>
            </div>
          </div>
        )}
      </Modal>
      </div>
    </div>
  );
}
