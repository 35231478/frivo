"use client";

import { useState } from "react";
import { CheckCircle2, FileText, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { JanelaCheia } from "@/components/ui/janela-cheia";
import { BoletoEmitido, EmitirBoleto, type CodigosBoleto, type ContaAcoes } from "@/components/financeiro/conta-receber-acoes";
import { saudacao } from "@/lib/mensagens/saudacao";
import { formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO, whatsappLink } from "@/lib/utils";
import { textoEncargos } from "@/lib/financeiro/boleto-encargos";
import { rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import { mensagemRenegociacao } from "@/lib/financeiro/renegociacao";

/** O que GET /api/contas-receber/renegociar/contexto devolve */
export interface ContextoReneg {
  cliente: { id: string; nome: string; email: string | null; whatsapp: string | null };
  remetente: { empresa: string; pix: string | null } | null;
  contasBancarias: { id: string; nome: string }[];
  boleto: { bloqueio: string | null; multaPercentual: number; jurosPercentualMes: number };
  semLembrete: string | null;
}
/** Cada cobrança nova que o POST devolve (a à vista ou cada parcela) */
export interface CobrancaCriada {
  id: string; numero: string; valor: number; vencimento: string; parcelaNumero: number | null; parcelaTotal: number | null;
  formaPagamento: string | null; descontoAntecipado: number | null;
}
type Emitido = CodigosBoleto & { link: string | null; vencimento: string };

const TEXTO_LOTE = "O cliente recebe cada boleto por e-mail, se tiver.";

/**
 * O último passo: as cobranças novas, com a emissão dos boletos (a mesma prévia e a mesma rota da conta, uma por vez) e
 * o envio ao cliente. A renegociação já está gravada: fechar aqui não desfaz nada.
 */
export function ConcluirRenegociacao({ titulo, passos, clienteId, clienteNome, criada, contexto, onPronto }: {
  titulo: string; passos: { id: string; rotulo: string }[]; clienteId: string; clienteNome: string;
  criada: { numero: string; cobrancas: CobrancaCriada[]; emitir: boolean }; contexto: ContextoReneg | null; onPronto: () => void;
}) {
  const { cobrancas } = criada;
  // Pix, dinheiro e transferência não pedem boleto; quem quiser emite na linha
  const paraBoleto = cobrancas.filter((c) => !c.formaPagamento || c.formaPagamento === "BOLETO");
  const [emitidos, setEmitidos] = useState<Record<string, Emitido>>({});
  const [falhas, setFalhas] = useState<Record<string, string>>({});
  const faltam = paraBoleto.filter((c) => !emitidos[c.id]);
  const [janela, setJanela] = useState<{ tipo: "emitir" | "boleto"; id: string } | { tipo: "lote" | "enviar" } | null>(
    criada.emitir && paraBoleto.length ? (paraBoleto.length === 1 ? { tipo: "emitir", id: paraBoleto[0].id } : { tipo: "lote" }) : null);
  const [emitindo, setEmitindo] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const bloqueio = contexto?.boleto.bloqueio ?? null;

  const conta = (c: CobrancaCriada): ContaAcoes => {
    const e = emitidos[c.id];
    return {
      id: c.id, numero: c.numero, descricao: criada.numero, valor: c.valor, dataVencimento: `${c.vencimento}T12:00:00.000Z`, status: "A_RECEBER", banco: null,
      clienteId, clienteNome, whatsapp: contexto?.cliente.whatsapp ?? null, email: contexto?.cliente.email ?? null, interAtivo: !bloqueio,
      remetente: contexto?.remetente ?? undefined, descontoAntecipado: c.descontoAntecipado,
      boletoStatus: e ? "EMITIDO" : null, boletoEmitidoEm: null, boletoVencimento: e ? `${e.vencimento}T12:00:00.000Z` : null,
      boletoLinhaDigitavel: e?.linhaDigitavel ?? null, boletoCodigoBarras: e?.codigoBarras ?? null, boletoPixCopiaECola: e?.pix ?? null,
    };
  };
  const emitiu = async (c: CobrancaCriada, b: CodigosBoleto, vencimento: string) => {
    const link = await fetch(`/api/contas-receber/${c.id}/boleto/link`).then((r) => (r.ok ? r.json() : null)).then((d) => (d?.link as string) ?? null).catch(() => null);
    setEmitidos((m) => ({ ...m, [c.id]: { ...b, link, vencimento } }));
    setFalhas(({ [c.id]: _, ...resto }) => resto);
  };

  /** Todos, um por vez, pela rota da conta. O que o banco recusar fica com o motivo, e os outros seguem */
  async function emitirTodos() {
    let ok = 0;
    for (const [i, c] of faltam.entries()) {
      setEmitindo(i + 1);
      try {
        const res = await fetch(`/api/contas-receber/${c.id}/boleto`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vencimento: c.vencimento, descontoValor: c.descontoAntecipado || undefined }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { setFalhas((m) => ({ ...m, [c.id]: d.erro ?? "Não foi possível emitir o boleto. Tente de novo." })); continue; }
        ok++;
        await emitiu(c, { linhaDigitavel: d.boletoLinhaDigitavel ?? null, codigoBarras: d.boletoCodigoBarras ?? null, pix: d.boletoPixCopiaECola ?? null }, c.vencimento);
      } catch { setFalhas((m) => ({ ...m, [c.id]: "Sem conexão. Confira a conta antes de emitir de novo." })); }
    }
    setEmitindo(null); setJanela(null);
    if (ok) toast(ok === 1 ? "1 boleto emitido." : `${ok} boletos emitidos.`, "sucesso");
  }

  const rotulo = (c: CobrancaCriada) => (c.parcelaNumero && c.parcelaTotal ? `Parcela ${rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal)}` : c.numero);
  const mensagem = mensagemRenegociacao({
    saudacao: saudacao(), pix: contexto?.remetente?.pix, empresa: contexto?.remetente?.empresa,
    cobrancas: cobrancas.map((c) => {
      const e = emitidos[c.id];
      return { rotulo: rotulo(c), valor: c.valor, vencimento: e?.vencimento ?? c.vencimento, linha: e?.linhaDigitavel ?? e?.codigoBarras, link: e?.link, desconto: e ? null : c.descontoAntecipado };
    }),
  });
  const registrar = (canal: "whatsapp" | "email") => Promise.all(cobrancas.map((c) =>
    fetch(`/api/contas-receber/${c.id}/notificar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) }).catch(() => null)));

  async function porEmail() {
    const mailto = () => { window.location.href = `mailto:${contexto?.cliente.email}?subject=${encodeURIComponent(`Renegociação — ${criada.numero}`)}&body=${encodeURIComponent(mensagem)}`; };
    // Com todos os boletos emitidos, o servidor manda cada um com o PDF; senão, abre o e-mail da pessoa com o texto
    if (!cobrancas.every((c) => emitidos[c.id])) { void registrar("email"); mailto(); return; }
    setEnviando(true);
    try {
      for (const [i, c] of cobrancas.entries()) {
        const res = await fetch(`/api/contas-receber/${c.id}/boleto/enviar`, { method: "POST" });
        const d = await res.json().catch(() => ({}));
        if (res.ok) continue;
        if (d.semConfiguracao) { void registrar("email"); mailto(); return; }
        toast(`${rotulo(c)}: ${d.erro ?? "o e-mail não saiu."}${i ? ` ${i} já enviados.` : ""}`, "erro");
        return;
      }
      toast(`Cobrança enviada para ${contexto?.cliente.email}.`, "sucesso");
      setJanela(null);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  const aberta = janela && "id" in janela ? cobrancas.find((c) => c.id === janela.id) ?? null : null;
  const fechar = () => setJanela(null);
  return (
    <JanelaCheia titulo={titulo} passos={passos} atual={3} onFechar={onPronto} dados={{ "data-renegociacao-concluida": criada.numero }}
      direita={(
        <>
          <Button variant="secondary" onClick={() => setJanela({ tipo: "enviar" })} data-enviar-ao-cliente><Send className="w-4 h-4" /> Enviar para o cliente</Button>
          <Button onClick={onPronto} data-concluir-renegociacao>Concluir</Button>
        </>
      )}>
      <section className="bg-white border border-surface-border rounded-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <CheckCircle2 className="w-6 h-6 text-ok-texto shrink-0" />
          <h3 className="flex-1 min-w-0 font-semibold text-ink">Renegociação {criada.numero} criada</h3>
          {!bloqueio && faltam.length > 1 && <Button size="sm" onClick={() => setJanela({ tipo: "lote" })} data-abrir-lote><FileText className="w-4 h-4" /> Emitir {faltam.length} boletos</Button>}
        </div>
        <ul className="border border-surface-border rounded-lg divide-y divide-surface-border text-sm" data-cobrancas-novas>
          {cobrancas.map((c) => {
            const e = emitidos[c.id];
            return (
              <li key={c.id} className="px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1" data-cobranca-nova={c.id}>
                <span className="flex-1 min-w-[9rem]">
                  <span className="block text-ink">{rotulo(c)} · {formatarMoeda(c.valor)}</span>
                  <span className="block text-xs text-ink-muted">vence {formatarData(c.vencimento)}{c.formaPagamento && ` · ${LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento}`}</span>
                </span>
                {e ? <Button size="sm" variant="secondary" onClick={() => setJanela({ tipo: "boleto", id: c.id })} data-ver-boleto={c.id}>Ver boleto</Button>
                  : !bloqueio && <Button size="sm" variant="secondary" onClick={() => setJanela({ tipo: "emitir", id: c.id })} data-emitir-um={c.id}>Emitir boleto</Button>}
                {falhas[c.id] && <span role="alert" className="basis-full text-xs text-atrasado-texto" data-falha-boleto={c.id}>{falhas[c.id]}</span>}
              </li>
            );
          })}
        </ul>
        {bloqueio && <p className="text-sm text-ink-muted" data-sem-boleto>{bloqueio}</p>}
      </section>

      <Modal aberto={janela?.tipo === "emitir" && !!aberta} onFechar={fechar} titulo={`Emitir boleto — ${aberta?.numero ?? ""}`}>
        {janela?.tipo === "emitir" && aberta && <EmitirBoleto key={aberta.id} conta={conta(aberta)} onEmitido={(b, venc) => { void emitiu(aberta, b, venc); setJanela({ tipo: "boleto", id: aberta.id }); }} />}
      </Modal>
      <Modal aberto={janela?.tipo === "boleto" && !!aberta && !!emitidos[aberta.id]} onFechar={fechar} titulo="Boleto">
        {/* Cancelado ou com o vencimento mudado aqui dentro: a lista de contas mostra o estado novo ao concluir */}
        {janela?.tipo === "boleto" && aberta && emitidos[aberta.id] && <BoletoEmitido conta={conta(aberta)} boleto={emitidos[aberta.id]} onAlterado={onPronto} />}
      </Modal>
      <Modal aberto={janela?.tipo === "lote"} onFechar={() => { if (emitindo === null) fechar(); }} titulo={`Emitir ${faltam.length} boletos`}>
        <div className="space-y-4" data-emitir-lote>
          <ul className="border border-surface-border rounded-lg divide-y divide-surface-border text-sm max-h-72 overflow-y-auto">
            {faltam.map((c) => (
              <li key={c.id} className="px-3 py-2 flex justify-between gap-3">
                <span className="text-ink">{rotulo(c)} · vence {formatarData(c.vencimento)}{c.descontoAntecipado ? ` · desconto ${formatarMoeda(c.descontoAntecipado)}` : ""}</span>
                <span className="tabular-nums font-semibold text-ink">{formatarMoeda(c.valor)}</span>
              </li>
            ))}
          </ul>
          {contexto && <p className="text-sm text-ink-muted">{textoEncargos(contexto.boleto)}, o padrão da empresa. {TEXTO_LOTE}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={fechar} disabled={emitindo !== null}>Cancelar</Button>
            <Button loading={emitindo !== null} onClick={() => void emitirTodos()} data-emitir-todos>
              <FileText className="w-4 h-4" /> {emitindo !== null ? `Emitindo ${emitindo} de ${faltam.length}` : `Emitir ${faltam.length} boletos`}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal aberto={janela?.tipo === "enviar"} onFechar={fechar} titulo="Enviar para o cliente">
        <div className="space-y-4" data-enviar-renegociacao>
          <div className="bg-surface-alt rounded-lg p-3 text-sm text-ink whitespace-pre-wrap break-words" data-mensagem-renegociacao>{mensagem}</div>
          {!contexto?.cliente.whatsapp && !contexto?.cliente.email && <p className="text-sm text-atencao-texto">O cliente não tem WhatsApp nem e-mail de cobrança.</p>}
          <div className="flex justify-end gap-2">
            {contexto?.cliente.whatsapp && (
              <Button variant="secondary" onClick={() => { void registrar("whatsapp"); window.open(whatsappLink(contexto.cliente.whatsapp, mensagem), "_blank"); }} data-enviar-whatsapp><MessageCircle className="w-4 h-4" /> WhatsApp</Button>
            )}
            {contexto?.cliente.email && <Button loading={enviando} onClick={() => void porEmail()} data-enviar-email><Mail className="w-4 h-4" /> E-mail</Button>}
          </div>
        </div>
      </Modal>
    </JanelaCheia>
  );
}
