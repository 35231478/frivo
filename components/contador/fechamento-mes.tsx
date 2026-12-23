"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { nomeDoZip } from "@/lib/contador/pacote";
import type { AvisoFechamento } from "@/lib/contador/fechamento";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que vai no arquivo do mês (curto: a lista completa está no LEIA-ME de dentro do ZIP) */
const CONTEUDO = [
  "Notas emitidas e recebidas (XML e PDF)",
  "Contas pagas e recebidas",
  "Extrato de cada conta",
  "Comprovantes",
  "DRE",
];

/** O que falta conferir no mês (busca a cada troca de mês) */
export function ConferenciaFechamento({ mes, inicial }: { mes: string; inicial?: { mes: string; avisos: AvisoFechamento[] } }) {
  const [dados, setDados] = useState(inicial ?? null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (dados?.mes === mes) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/contador/fechamento?mes=${mes}`)
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => { if (vivo) setDados(d); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [mes, dados?.mes, tentativa]);

  if (erro) return <ErroAoCarregar compacto oque="a conferência do mês" onTentar={() => setTentativa((n) => n + 1)} data-conferencia-erro />;
  if (!dados || dados.mes !== mes) return <p className="text-sm text-ink-muted" role="status">Conferindo o mês…</p>;
  if (!dados.avisos.length) {
    return (
      <p className="flex items-center gap-2 text-sm text-ok-texto" data-conferencia-ok>
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden /> Nada pendente em {rotuloMes(mes)}.
      </p>
    );
  }
  return (
    <ul className="space-y-2" data-conferencia>
      {dados.avisos.map((a) => (
        <li key={a.id} className="flex items-start gap-2 text-sm" data-aviso-fechamento={a.id}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao" aria-hidden />
          <span className="min-w-0 text-ink">
            {a.texto} <a href={a.href} className="text-primary-600 font-medium whitespace-nowrap hover:underline">Abrir</a>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Baixa o ZIP do mês com o estado na tela (as notas vêm do PlugNotas: pode levar minutos) */
export function BotaoBaixarFechamento({ mes, rotulo = "Baixar o fechamento", variante = "btn-primary" }: { mes: string; rotulo?: string; variante?: string }) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function baixar() {
    setBaixando(true); setErro(null);
    try {
      const r = await fetch(`/api/contador/pacote/baixar?mes=${mes}`);
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível montar o arquivo. Tente de novo."); return; }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nomeDoZip(mes);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setBaixando(false);
    }
  }
  return (
    <>
      <button type="button" className={variante} onClick={baixar} disabled={baixando} data-baixar-fechamento>
        <Download className="w-4 h-4" aria-hidden /> {baixando ? "Montando o arquivo…" : rotulo}
      </button>
      {erro && <p className="basis-full text-sm text-atrasado-texto" role="alert" data-fechamento-erro>{erro}</p>}
    </>
  );
}

interface Props {
  meses: { valor: string; rotulo: string }[];
  padrao: string;
  inicial: { mes: string; avisos: AvisoFechamento[] };
}

/** Financeiro › Fechamento do mês: escolher o mês, ver o que falta e baixar um arquivo só */
export function FechamentoMes({ meses, padrao, inicial }: Props) {
  const [mes, setMes] = useState(padrao);
  return (
    <div className="space-y-4" data-fechamento-mes>
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-4">
        <div className="flex items-end gap-3 flex-wrap">
          <FormField label="Mês" className="w-full sm:w-56">
            <Select id="mes-fechamento" value={mes} onChange={(e) => setMes(e.target.value)} data-mes-fechamento>
              {meses.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
            </Select>
          </FormField>
          <BotaoBaixarFechamento mes={mes} />
        </div>
        <ul className="flex flex-wrap gap-2" data-fechamento-conteudo>
          {CONTEUDO.map((c) => (
            <li key={c} className="rounded-full border border-surface-border px-3 py-1 text-xs text-ink-muted">{c}</li>
          ))}
        </ul>
      </section>
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-semibold text-ink">Antes de fechar</h2>
        <ConferenciaFechamento mes={mes} inicial={inicial} />
      </section>
    </div>
  );
}
