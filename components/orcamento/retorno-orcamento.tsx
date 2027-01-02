"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { NOTA_RETORNO_MAX, situacaoDoRetorno, textoDoRetorno } from "@/lib/orcamentos/retorno";
import { cn } from "@/lib/utils";

/** O retorno do orçamento na tela: o dia (ISO; null = sem data) e a anotação */
export interface RetornoNaTela { em: string | null; nota: string | null }

const DICA = "Preenchido no envio, pelo prazo do lembrete. Nada é enviado sozinho. Respondido o orçamento, o retorno sai da lista.";

/** O dia do retorno: atrasado em vermelho, hoje em destaque */
export function DataDoRetorno({ em, className }: { em: string | Date; className?: string }) {
  const agora = new Date(), s = situacaoDoRetorno(em, agora);
  return <span className={cn("tabular-nums", s === "ATRASADO" ? "font-semibold text-atrasado-texto" : s === "HOJE" ? "font-semibold text-atencao-texto" : "text-ink", className)} data-retorno-em={s}>{textoDoRetorno(em, agora)}</span>;
}

/**
 * As duas ações do retorno, as mesmas na lista e no orçamento: abrir o WhatsApp com a mensagem pronta e alterar a data e a
 * anotação. Aberto o WhatsApp, a janela já sugere o próximo retorno: salvar tira o orçamento dos retornos de hoje.
 */
export function useRetorno({ orcamentoId, codigo, retorno }: { orcamentoId: string; codigo: string; retorno: RetornoNaTela }) {
  const router = useRouter();
  const [aberta, setAberta] = useState<{ data: string; depoisDoWhatsapp: boolean } | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const hoje = () => chaveDiaBR(new Date());

  const alterar = () => {
    const atual = retorno.em ? chaveDiaCivil(retorno.em) : "";
    setAberta({ data: atual && atual < hoje() ? hoje() : atual, depoisDoWhatsapp: false });
  };
  async function abrirWhatsapp() {
    if (abrindo) return;
    setAbrindo(true);
    const aba = abaPendente();
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/retorno`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.whatsappUrl) { aba.fechar(); toast(d.erro ?? "Não foi possível abrir o WhatsApp. Tente de novo.", "erro"); return; }
      aba.ir(d.whatsappUrl);
      setAberta({ data: d.proximo, depoisDoWhatsapp: true });
    } catch {
      aba.fechar();
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setAbrindo(false);
    }
  }
  const janela = (
    <JanelaRetorno orcamentoId={orcamentoId} codigo={codigo} nota={retorno.nota} aberta={aberta} onFechar={() => setAberta(null)} onSalvo={() => { setAberta(null); router.refresh(); }} />
  );
  return { alterar, abrirWhatsapp, abrindo, janela };
}

function JanelaRetorno({ orcamentoId, codigo, nota, aberta, onFechar, onSalvo }: {
  orcamentoId: string; codigo: string; nota: string | null; aberta: { data: string; depoisDoWhatsapp: boolean } | null; onFechar: () => void; onSalvo: () => void;
}) {
  const [data, setData] = useState("");
  const [texto, setTexto] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!aberta) return;
    setData(aberta.data); setTexto(nota ?? ""); setErros({}); setErro(null);
  }, [aberta, nota]);

  async function salvar() {
    setSalvando(true); setErros({}); setErro(null);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/retorno`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ retornoEm: data, retornoNota: texto }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d.campos) setErros(d.campos); else setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast("Retorno salvo.");
      onSalvo();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Modal aberto={!!aberta} onFechar={onFechar} titulo={`Próximo retorno do ${codigo}`} tamanho="sm">
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }} data-janela-retorno={orcamentoId}>
        {aberta?.depoisDoWhatsapp && <p className="text-sm text-ink-muted" data-depois-do-whatsapp>WhatsApp aberto com a mensagem. Confira a data do próximo retorno.</p>}
        {erro && <p className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2" role="alert">{erro}</p>}
        <FormField label="Data" name="retornoEm" error={erros.retornoEm} dica="Em branco, o orçamento sai da lista de retornos.">
          <InputData value={data} onChange={setData} aria-label="Data do próximo retorno" />
        </FormField>
        <FormField label="Anotação" name="retornoNota" error={erros.retornoNota} dica="Uso interno: não aparece para o cliente.">
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={NOTA_RETORNO_MAX} rows={2} placeholder="Ex.: falar com o síndico depois das 14h" />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" loading={salvando} data-salvar-retorno>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}

/** O retorno na ficha do orçamento enviado e sem resposta */
export function CartaoRetorno({ orcamentoId, codigo, retorno, podeEditar }: { orcamentoId: string; codigo: string; retorno: RetornoNaTela; podeEditar: boolean }) {
  const r = useRetorno({ orcamentoId, codigo, retorno });
  return (
    <section className="card-padded flex flex-wrap items-center gap-x-4 gap-y-3" data-cartao-retorno aria-label="Próximo retorno">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarClock className="h-4 w-4 text-primary-600" aria-hidden /> Próximo retorno <Dica texto={DICA} rotulo="Próximo retorno" /></h2>
        <p className="mt-1 text-sm">{retorno.em ? <DataDoRetorno em={retorno.em} /> : <span className="text-ink-muted">Sem data</span>}</p>
        {retorno.nota && <p className="mt-0.5 text-sm text-ink-muted [overflow-wrap:anywhere]" data-nota-retorno>{retorno.nota}</p>}
      </div>
      {podeEditar && (
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
          <Button type="button" variant="secondary" onClick={r.alterar} data-alterar-retorno>{retorno.em ? "Alterar" : "Definir data"}</Button>
          <Button type="button" variant="secondary" onClick={r.abrirWhatsapp} loading={r.abrindo} data-whatsapp-retorno><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</Button>
        </div>
      )}
      {r.janela}
    </section>
  );
}
