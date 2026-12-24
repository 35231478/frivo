"use client";

import { aVista } from "@/components/ui/a-vista";
import { useEffect, useMemo, useState } from "react";
import { FileText, Handshake } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { JanelaCheia } from "@/components/ui/janela-cheia";
import { ParcelasDaRenegociacao, refazerParcelas } from "@/components/financeiro/renegociar-parcelas";
import { ConcluirRenegociacao, type CobrancaCriada, type ContextoReneg } from "@/components/financeiro/renegociar-concluir";
import { cn, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { chaveHojeBR } from "@/lib/fuso";
import { MIN_PARCELAS, rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import {
  avisoMesFechado, descontoDaConta, DIAS_LEMBRETE, encargosPeloTotal, motivoDescontoInvalido, motivoEncargosInvalidos, motivoParcelasInvalidas,
  motivoPlanoRenegociacao, rotuloLembrete, somarEncargos, totalRenegociacao, valorDaParcela, venceDepoisDeHoje,
  type DescontoAntecipado, type ParcelaRenegociada,
} from "@/lib/financeiro/renegociacao";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que GET /api/contas-receber/renegociar?clienteId= devolve */
export interface CobrancaRenegociavel {
  id: string; numero: string; descricao: string; status: string; dataVencimento: string | null;
  valor: number; recebido: number; saldo: number; parcelaNumero: number | null; parcelaTotal: number | null;
  formaPagamento?: string | null; contaBancariaId?: string | null;
  /** Tem boleto emitido: ele é cancelado no banco depois da confirmação */
  boletoEmitido?: boolean; boletoVencimento?: string | null;
  /** O mês da competência original já fechado (AAAA-MM): ela não muda, e a tela diz */
  mesFechado?: string | null;
  /** Por que não pode entrar (null = pode) */
  motivo: string | null;
}

const PASSOS = [
  { id: "pagamento", rotulo: "Forma de pagamento" }, { id: "lembrete", rotulo: "Lembrete" },
  { id: "emitir", rotulo: "Emitir" }, { id: "concluir", rotulo: "Concluir" },
];
const TEXTO = {
  dica: "As contas escolhidas viram uma conta nova e ficam como “Renegociada”. O que já foi recebido nelas continua recebido. Juros e multa são receita financeira; o desconto é desconto concedido. Nada disso entra no faturamento.",
  total: "Mudar o total ajusta o desconto ou os juros sozinho.",
  desconto: "Vale para quem paga até o vencimento. Vai no boleto e já vem preenchido ao informar o recebimento.",
  venceHoje: "Vencendo hoje, não há desconto antecipado nem lembrete.",
  observacao: "Fica na conta nova e no histórico dela.",
  boletoDepois: "O boleto antigo só é cancelado depois da confirmação.",
} as const;
const CARTAO = "bg-white border border-surface-border rounded-card p-4 sm:p-5 space-y-4";

/** O total digitado: vale ao sair do campo ou com Enter (a cada tecla, os juros e o desconto pulariam) */
function CampoTotal({ total, onChange, desabilitado }: { total: number; onChange: (v: number) => void; desabilitado: boolean }) {
  const [v, setV] = useState<number | null>(total);
  useEffect(() => { setV(total); }, [total]);
  const valer = () => { if (v && v > 0 && v !== total) onChange(v); else setV(total); };
  // O Enter aplica o total e fica no passo: sem o preventDefault, a tela o usaria para Continuar (e o Ctrl+Enter segue)
  return <InputDinheiro valor={v} onChange={setV} onBlur={valer} onKeyDown={(e) => { if (e.key !== "Enter") return; valer(); if (!e.ctrlKey && !e.metaKey) e.preventDefault(); }} disabled={desabilitado} aria-label="Total renegociado" data-total-renegociado />;
}

const textoCancelarBoletos = (numeros: string[]) =>
  `${numeros.join(", ")}: o cliente deixa de conseguir pagar ${numeros.length === 1 ? "por ele" : "por eles"}.`;

/**
 * Renegociar, na tela toda e em quatro passos como no Conta Azul: forma de pagamento (contas, total, parcelas), lembrete
 * (e o desconto de quem paga antes), emitir (a conferência) e concluir (emitir e enviar as cobranças novas). Só o
 * saldo de cada conta entra. O boleto antigo é cancelado depois da confirmação, pelo mesmo caminho do cancelar da conta.
 */
export function RenegociarCobrancas({ clienteId, clienteNome, iniciais, onPronto, onCancelar }: {
  clienteId: string; clienteNome: string; iniciais: string[]; onPronto: () => void; onCancelar: () => void;
}) {
  const hoje = chaveHojeBR();
  const [passo, setPasso] = useState(0);
  const [lista, setLista] = useState<CobrancaRenegociavel[] | null>(null);
  const [ctx, setCtx] = useState<ContextoReneg | null>(null);
  const [escolhidas, setEscolhidas] = useState<Set<string>>(new Set());
  const [enc, setEnc] = useState({ juros: 0, multa: 0, desconto: 0 });
  const [parcelado, setParcelado] = useState(true);
  const [vencimento, setVencimento] = useState(chaveHojeBR(30));
  const [qtd, setQtd] = useState(MIN_PARCELAS + 1);
  const [primeiro, setPrimeiro] = useState(chaveHojeBR(30));
  // As parcelas e o total para o qual foram montadas
  const [montado, setMontado] = useState<{ total: number; parcelas: ParcelaRenegociada[] }>({ total: 0, parcelas: [] });
  const [forma, setForma] = useState("");
  const [contaBancariaId, setContaBancariaId] = useState("");
  const [antecipado, setAntecipado] = useState<DescontoAntecipado | null>(null);
  const [lembrete, setLembrete] = useState<number | null>(null);
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState<"" | "renegociar" | "emitir">("");
  const [erro, setErro] = useState("");
  const [criada, setCriada] = useState<{ numero: string; cobrancas: CobrancaCriada[]; emitir: boolean } | null>(null);
  const [falhou, setFalhou] = useState(false);

  const url = `/api/contas-receber/renegociar`;
  const carregar = async (marcar: string[]) => {
    setFalhou(false);
    const d: CobrancaRenegociavel[] | null = await fetch(`${url}?clienteId=${encodeURIComponent(clienteId)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!d) { setFalhou(true); setLista([]); return; }
    setLista(d);
    setEscolhidas(new Set(d.filter((c) => !c.motivo && marcar.includes(c.id)).map((c) => c.id)));
  };
  useEffect(() => {
    void carregar(iniciais);
    fetch(`${url}/contexto?clienteId=${encodeURIComponent(clienteId)}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.boleto) setCtx(d); }).catch(() => {});
  }, [clienteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const marcadas = useMemo(() => (lista ?? []).filter((c) => escolhidas.has(c.id)), [lista, escolhidas]);
  const { saldo, total } = totalRenegociacao(marcadas.map((c) => c.saldo), enc);
  // Mudou o total: os valores se refazem na hora (num efeito, o plano ficava um instante inválido, o Continuar apagava no
  // meio do clique e o clique se perdia), e o que cada parcela tem de próprio fica
  const plano = montado.total === total || !(total > 0) || !primeiro ? montado.parcelas : refazerParcelas(montado.parcelas, total, qtd, primeiro, false);
  const mudarPlano = (parcelas: ParcelaRenegociada[]) => setMontado({ total, parcelas });
  const refazer = (n: number, d: string) => { if (total > 0 && d) mudarPlano(refazerParcelas(plano, total, n, d, true)); };

  const planoFinal: ParcelaRenegociada[] = parcelado ? plano : [{ vencimento, valor: total }];
  const somas = somarEncargos(enc, planoFinal);
  const invalido = !marcadas.length ? "Escolha pelo menos uma conta."
    : motivoEncargosInvalidos(saldo, enc) ?? motivoPlanoRenegociacao(total, planoFinal) ?? motivoParcelasInvalidas(planoFinal)
      ?? (planoFinal.some((p) => p.vencimento < hoje) ? "O vencimento não pode ser antes de hoje. Informe hoje ou um dia depois." : null);
  // Quem vence hoje não tem "pagar antes" nem lembrete
  const adiante = planoFinal.filter((p) => venceDepoisDeHoje(p.vencimento, hoje));
  const semAdiante = adiante.length === 0;
  const antecipadoVale = semAdiante ? null : antecipado;
  const lembreteVale = semAdiante ? null : lembrete;
  const invDesconto = motivoDescontoInvalido(antecipadoVale, adiante.map(valorDaParcela));
  const comBoleto = marcadas.filter((c) => c.boletoEmitido);
  const mesFechado = avisoMesFechado(marcadas);
  const semBoleto = ctx?.boleto.bloqueio ?? null;

  const alternar = (id: string) => setEscolhidas((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const corpo = () => ({
    contaIds: marcadas.map((c) => c.id), ...enc,
    parcelas: planoFinal.map((p) => ({
      vencimento: p.vencimento, valor: p.valor,
      ...(p.juros ? { juros: p.juros } : {}), ...(p.multa ? { multa: p.multa } : {}), ...(p.desconto ? { desconto: p.desconto } : {}),
      ...(p.formaPagamento ? { formaPagamento: p.formaPagamento } : {}), ...(p.contaBancariaId ? { contaBancariaId: p.contaBancariaId } : {}),
      ...(p.descricao?.trim() ? { descricao: p.descricao.trim() } : {}),
    })),
    formaPagamento: forma || null, observacao: observacao.trim() || null,
    ...(contaBancariaId ? { contaBancariaId } : {}),
    ...(antecipadoVale ? { descontoAntecipado: antecipadoVale } : {}), ...(lembreteVale != null ? { lembreteDiasAntes: lembreteVale } : {}),
  });
  const postar = async (extra: object = {}) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo(), ...extra }) });
    return { ok: res.ok, d: await res.json().catch(() => ({})) };
  };

  /** Os boletos antigos saem pelo cancelar de sempre, um a um; o que o banco recusar para tudo. Devolve o erro */
  async function cancelarBoletos(): Promise<string | null> {
    const feitos: string[] = [];
    for (const c of comBoleto) {
      const res = await fetch(`/api/contas-receber/${c.id}/boleto`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const antes = feitos.length ? ` Já cancelados: ${feitos.join(", ")}.` : "";
        await carregar(marcadas.map((m) => m.id));
        return `${c.numero}: ${d.erro ?? "o banco não cancelou o boleto."} Nada foi renegociado.${antes}`;
      }
      feitos.push(c.numero);
    }
    return null;
  }

  async function renegociar(emitir: boolean) {
    if (invalido) { setErro(invalido); return; }
    if (comBoleto.length && !(await confirmar({
      titulo: comBoleto.length === 1 ? "Cancelar o boleto antigo?" : `Cancelar os ${comBoleto.length} boletos antigos?`,
      mensagem: textoCancelarBoletos(comBoleto.map((c) => c.numero)),
      perigo: true, confirmarTexto: "Cancelar e renegociar", cancelarTexto: "Voltar",
    }))) return;
    setErro(""); setSalvando(emitir ? "emitir" : "renegociar");
    try {
      if (comBoleto.length) {
        // Confere a renegociação inteira antes de mexer no banco: não se cancela um boleto à toa
        const e = await postar({ ensaio: true });
        if (!e.ok) { setErro(e.d.erro ?? "Não foi possível renegociar. Tente de novo."); return; }
        const falhou = await cancelarBoletos();
        if (falhou) { setErro(falhou); return; }
      }
      const { ok, d } = await postar();
      if (!ok) {
        setErro(`${d.erro ?? "Não foi possível renegociar. Tente de novo."}${comBoleto.length ? " Os boletos antigos já foram cancelados." : ""}`);
        if (comBoleto.length) await carregar(marcadas.map((m) => m.id));
        return;
      }
      toast(`Renegociação ${d.numero} criada: ${formatarMoeda(d.total)}${planoFinal.length > 1 ? ` em ${planoFinal.length} parcelas` : ""}.`, "sucesso");
      setCriada({ numero: d.numero, cobrancas: d.cobrancas ?? [], emitir });
    } catch { setErro("Sem conexão. Confira na lista se a renegociação foi criada antes de repetir."); } finally { setSalvando(""); }
  }

  const titulo = `Renegociar — ${clienteNome}`;
  if (criada) {
    return <ConcluirRenegociacao key="concluir" titulo={titulo} passos={PASSOS} clienteId={clienteId} clienteNome={clienteNome} criada={criada} contexto={ctx} onPronto={onPronto} />;
  }

  const linhaResumo = (rotulo: string, v: number, id: string, sinal = "", destaque = false) => (
    <div className={cn("flex justify-between gap-3", destaque && "border-t border-surface-border pt-1 font-semibold text-ink")} data-resumo-reneg={id}>
      <dt className={destaque ? "" : "text-ink-muted"}>{rotulo}</dt><dd className="tabular-nums">{sinal}{formatarMoeda(v)}</dd>
    </div>
  );
  const resumo = (
    <dl className="bg-surface-alt rounded-lg p-3 text-sm space-y-0.5" data-resumo-renegociacao>
      {linhaResumo(`Saldo de ${marcadas.length} ${marcadas.length === 1 ? "conta" : "contas"}`, saldo, "saldo")}
      {somas.juros > 0 && linhaResumo("Juros", somas.juros, "juros", "+ ")}
      {somas.multa > 0 && linhaResumo("Multa", somas.multa, "multa", "+ ")}
      {somas.desconto > 0 && linhaResumo("Desconto", somas.desconto, "desconto", "− ")}
      {linhaResumo("Total novo", parcelado && !planoFinal.length ? total : somas.aReceber, "total", "", true)}
    </dl>
  );
  const encargo = (k: keyof typeof enc, rotulo: string) => (
    <FormField label={`${rotulo} (R$)`}><InputDinheiro valor={enc[k] || null} onChange={(v) => setEnc((e) => ({ ...e, [k]: v ?? 0 }))} aria-label={rotulo} /></FormField>
  );

  // Só o que foi escolhido aqui; o resto vem das contas de origem
  const nomeForma = (f?: string | null) => { const x = f || forma; return x ? LABELS_FORMA_PAGAMENTO[x] ?? x : null; };
  const nomeConta = (id?: string | null) => ctx?.contasBancarias.find((c) => c.id === (id || contaBancariaId))?.nome ?? null;

  const bloqueioDoPasso = passo === 0 ? invalido : passo === 1 ? invDesconto : null;
  return (
    <JanelaCheia key="form" titulo={titulo} passos={PASSOS} atual={passo} onFechar={onCancelar} dados={{ "data-renegociar": "" }}
      esquerda={passo === 0
        ? <Button variant="secondary" onClick={onCancelar} data-cancelar-renegociar>Cancelar</Button>
        : <Button variant="secondary" onClick={() => { setErro(""); setPasso(passo - 1); }} disabled={!!salvando} data-passo-anterior>Voltar</Button>}
      direita={passo < 2 ? (
        <Button onClick={() => setPasso(passo + 1)} disabled={!!bloqueioDoPasso} data-passo-seguinte>Continuar</Button>
      ) : (
        <>
          <Button variant={semBoleto ? "primary" : "secondary"} loading={salvando === "renegociar"} disabled={!!salvando || !!invalido} onClick={() => void renegociar(false)} data-confirmar-renegociar>
            <Handshake className="w-4 h-4 hidden sm:block" /> <span>Renegociar<span className={semBoleto ? "" : "hidden sm:inline"}> {formatarMoeda(somas.aReceber)}</span></span>
          </Button>
          {!semBoleto && (
            <Button loading={salvando === "emitir"} disabled={!!salvando || !!invalido} onClick={() => void renegociar(true)} data-renegociar-emitir>
              <FileText className="w-4 h-4 hidden sm:block" /> <span>Renegociar e emitir<span className="hidden sm:inline"> cobrança</span></span>
            </Button>
          )}
        </>
      )}>
      {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-conta>{erro}</div>}

      {passo === 0 && (
        <>
          <section className={CARTAO} aria-label="Contas">
            <h3 className="font-semibold text-ink">Contas em aberto <Dica rotulo="Renegociar" texto={TEXTO.dica} /></h3>
            {falhou ? <ErroAoCarregar compacto oque="as contas" onTentar={() => void carregar(iniciais)} /> : lista === null ? <p className="text-sm text-ink-muted" data-carregando-renegociaveis>Carregando contas…</p> : lista.length === 0 ? (
              <PrimeiraVez compacto frase="Nenhuma conta em aberto deste cliente." data-sem-renegociaveis />
            ) : (
              <div className="border border-surface-border rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                <table className={cn(PLANILHA.tabela, "table-fixed")} data-tabela-renegociaveis>
                  <thead className="sticky top-0">
                    <tr className={PLANILHA.cabecalho}>
                      <th scope="col" className={cn(PLANILHA.th, "w-8")}><span className="sr-only">Escolher</span></th>
                      <th scope="col" className={cn(PLANILHA.th, "text-left")}>Conta</th>
                      <th scope="col" className={cn(PLANILHA.th, "text-left w-28 hidden sm:table-cell")}>Vencimento</th>
                      <th scope="col" className={cn(PLANILHA.th, "text-right w-32 hidden sm:table-cell")}>Recebido (R$)</th>
                      <th scope="col" className={cn(PLANILHA.th, "text-right w-28")}>Falta (R$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((c) => (
                      <tr key={c.id} className={cn(PLANILHA.linha, c.motivo && "opacity-60", escolhidas.has(c.id) && "bg-primary-50/60")} data-renegociavel={c.id}>
                        <td className={cn(PLANILHA.td, "align-middle")}>
                          <input type="checkbox" className="w-4 h-4 accent-acento" checked={escolhidas.has(c.id)} disabled={!!c.motivo} onChange={() => alternar(c.id)}
                            aria-label={`Escolher ${c.numero}`} data-escolher={c.id} />
                        </td>
                        <td className={cn(PLANILHA.td, "align-middle")}>
                          <p className="text-ink truncate" title={c.descricao}>{c.descricao}</p>
                          <p className="text-xs text-ink-muted">{c.numero}{c.boletoEmitido && <span data-com-boleto> · boleto emitido</span>}</p>
                          {c.motivo && <p className="text-xs text-atencao-texto" data-motivo-renegociar>{c.motivo}</p>}
                        </td>
                        <td className={cn(PLANILHA.td, "align-middle tabular-nums text-ink-muted hidden sm:table-cell")}>{c.dataVencimento ? formatarData(c.dataVencimento) : "—"}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, "align-middle text-ink-muted hidden sm:table-cell")}>{c.recebido > 0 ? valorSemMoeda(c.recebido) : "—"}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, "align-middle font-semibold text-ink")}>{valorSemMoeda(c.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={CARTAO} aria-label="Valor">
            <h3 className="font-semibold text-ink">Valor</h3>
            <div className="grid lg:grid-cols-[1fr_20rem] gap-4 items-start">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {encargo("juros", "Juros")}{encargo("multa", "Multa")}{encargo("desconto", "Desconto")}
                <FormField label="Total renegociado" dica={TEXTO.total}>
                  <CampoTotal total={total} desabilitado={!marcadas.length} onChange={(v) => setEnc(encargosPeloTotal(saldo, enc, v))} />
                </FormField>
              </div>
              {resumo}
            </div>
          </section>

          <section className={CARTAO} aria-label="Pagamento">
            <h3 className="font-semibold text-ink" id="rotulo-condicao-reneg">Forma de pagamento</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-[auto_1fr_1fr_1fr] gap-3 items-start">
              <div className="inline-flex justify-self-start sm:mt-6 rounded-lg border border-surface-border p-0.5 bg-surface-alt" role="radiogroup" aria-labelledby="rotulo-condicao-reneg" data-condicao>
                {([["vista", "À vista"], ["parcelado", "Parcelado"]] as const).map(([k, rotulo]) => (
                  <button key={k} type="button" role="radio" aria-checked={(k === "parcelado") === parcelado} onClick={() => setParcelado(k === "parcelado")}
                    className={`px-3 py-1.5 text-sm rounded-md transition-colors ${(k === "parcelado") === parcelado ? "bg-white shadow-sm text-ink font-semibold" : "text-ink-muted hover:text-ink"}`} data-condicao-opcao={k}>
                    {rotulo}
                  </button>
                ))}
              </div>
              <FormField label="Forma de pagamento">
                <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label="Forma de pagamento">
                  <option value="">A mesma das contas</option>
                  {Object.entries(LABELS_FORMA_PAGAMENTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </FormField>
              <FormField label="Conta de recebimento">
                <Select value={contaBancariaId} onChange={(e) => setContaBancariaId(e.target.value)} aria-label="Conta de recebimento">
                  <option value="">A mesma das contas</option>
                  {ctx?.contasBancarias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </FormField>
              {!parcelado && <FormField label="Vencimento" required><InputData value={vencimento} onChange={setVencimento} aria-label="Vencimento" /></FormField>}
            </div>
            {parcelado && (total > 0 && marcadas.length
              ? <ParcelasDaRenegociacao total={total} plano={plano} onChange={mudarPlano} contas={ctx?.contasBancarias ?? []}
                  qtd={qtd} onQtd={(n) => { setQtd(n); refazer(n, primeiro); }} primeiro={primeiro} onPrimeiro={(d) => { setPrimeiro(d); refazer(qtd, d); }} />
              : <p className="text-sm text-ink-muted" data-parcelar-sem-valor>Escolha as contas para dividir o total.</p>)}
          </section>
          {invalido && marcadas.length > 0 && <p role="alert" className="text-sm text-atrasado-texto" data-invalido-renegociacao>{invalido}</p>}
        </>
      )}

      {passo === 1 && (
        <section className={CARTAO} aria-label="Desconto e lembrete" data-passo-lembrete>
          {semAdiante && <p className="text-sm text-ink-muted" data-vence-hoje>{TEXTO.venceHoje}</p>}
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" className="w-4 h-4 accent-acento" checked={!!antecipadoVale} disabled={semAdiante} onChange={(e) => setAntecipado(e.target.checked ? { tipo: "PERCENTUAL", valor: 0 } : null)} data-ligar-desconto />
            Desconto para pagamento antecipado <Dica rotulo="Desconto" texto={TEXTO.desconto} />
          </label>
          {antecipadoVale && (
            <FormGrid>
              <FormField label="Tipo">
                <Select value={antecipadoVale.tipo} onChange={(e) => setAntecipado({ tipo: e.target.value as DescontoAntecipado["tipo"], valor: 0 })} aria-label="Tipo do desconto antecipado">
                  <option value="PERCENTUAL">Percentual (%)</option><option value="VALOR">Valor por cobrança (R$)</option>
                </Select>
              </FormField>
              <FormField label={antecipadoVale.tipo === "PERCENTUAL" ? "Desconto (%)" : "Desconto (R$)"}>
                <InputDinheiro semPrefixo valor={antecipadoVale.valor || null} onChange={(v) => setAntecipado({ ...antecipadoVale, valor: v ?? 0 })} aria-label="Desconto antecipado" />
              </FormField>
            </FormGrid>
          )}
          {invDesconto && <p role="alert" className="text-sm text-atrasado-texto" data-invalido-desconto>{invDesconto}</p>}
          <div className="border-t border-surface-border" />
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" className="w-4 h-4 accent-acento" checked={lembreteVale != null} disabled={semAdiante || !!ctx?.semLembrete} onChange={(e) => setLembrete(e.target.checked ? 3 : null)} data-ligar-lembrete />
            Lembrar o cliente por e-mail
          </label>
          {ctx?.semLembrete && <p className="text-sm text-atencao-texto" data-sem-lembrete>{ctx.semLembrete}</p>}
          {lembreteVale != null && (
            <FormField label="Quando">
              <Select value={String(lembreteVale)} onChange={(e) => setLembrete(Number(e.target.value))} aria-label="Quando lembrar" data-dias-lembrete>
                {DIAS_LEMBRETE.map((d) => <option key={d} value={d}>{rotuloLembrete(d)}</option>)}
              </Select>
            </FormField>
          )}
        </section>
      )}

      {passo === 2 && (
        <div className="grid lg:grid-cols-[1fr_22rem] gap-5 items-start" data-passo-emitir>
          <section className={CARTAO} aria-label="Cobranças novas">
            <h3 className="font-semibold text-ink">{planoFinal.length === 1 ? "Cobrança nova" : `${planoFinal.length} cobranças novas`}</h3>
            <ul className="border border-surface-border rounded-lg divide-y divide-surface-border text-sm" data-revisao-parcelas>
              {planoFinal.map((p, i) => {
                const desc = venceDepoisDeHoje(p.vencimento, hoje) ? descontoDaConta(antecipadoVale, valorDaParcela(p)) : 0;
                return (
                  <li key={i} className="px-3 py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5" data-revisao={i + 1}>
                    <span className="text-ink">{planoFinal.length > 1 && <span className="text-ink-muted tabular-nums">{rotuloNoConjunto(i + 1, planoFinal.length)} · </span>}vence {formatarData(p.vencimento)}</span>
                    <span className="font-semibold tabular-nums text-ink">{formatarMoeda(valorDaParcela(p))}</span>
                    <span className="basis-full text-xs text-ink-muted">
                      {[p.descricao?.trim(), nomeForma(p.formaPagamento), nomeConta(p.contaBancariaId), desc > 0 ? `até o vencimento, desconto de ${formatarMoeda(desc)}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                );
              })}
            </ul>
            {comBoleto.length > 0 && (
              <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-boletos-antigos>
                <p className="font-semibold">{comBoleto.length === 1 ? "1 boleto antigo a cancelar" : `${comBoleto.length} boletos antigos a cancelar`}</p>
                <p>{comBoleto.map((c) => `${c.numero}${c.boletoVencimento ? ` (vence ${formatarData(c.boletoVencimento)})` : ""}`).join(", ")}</p>
                <p>{TEXTO.boletoDepois}</p>
              </div>
            )}
            {mesFechado && <p className="text-sm text-atencao-texto" data-aviso-mes-fechado>{mesFechado}</p>}
            {semBoleto && <p className="text-sm text-ink-muted" data-sem-boleto>{semBoleto}</p>}
          </section>
          <section className={CARTAO} aria-label="Resumo">
            <h3 className="font-semibold text-ink">Resumo</h3>
            {resumo}
            <p className="text-sm text-ink-muted" data-resumo-lembrete>Lembrete: {lembreteVale == null ? "nenhum" : rotuloLembrete(lembreteVale).toLowerCase()}</p>
            <FormField label="Observação" dica={TEXTO.observacao}>
              <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} maxLength={500} aria-label="Observação" />
            </FormField>
          </section>
        </div>
      )}
    </JanelaCheia>
  );
}
