"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { formatarDelta, formatarQtd } from "@/lib/estoque/regras";
import { ROTULO_SITUACAO_CONTAGEM, type SituacaoContagem } from "@/lib/estoque/contagem";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { CancelarContagem, TrocarQuemConta } from "@/components/estoque/contagem/acoes-contagem";
import { PrimeiraVez } from "@/components/ui/sem-dado";

interface Diferenca {
  id: string; nome: string; codigo: number | null; unidade: string; quantidade: number | null; saldoSistema: number | null;
  diferenca: number | null; valor: number | null; situacao: "PENDENTE" | "RECONTAR" | "APROVADO"; incluido: boolean; recontagens: number;
  aprovadoEm: string | null; aprovadoPor: string | null;
  /** Almoxarifado com o estoque do veículo ligado: empresa − veículos = o que se espera achar */
  conta?: { empresa: number; veiculos: number; locais?: number; porVeiculo: { placa: string; quantidade: number }[] } | null;
}
interface Dados {
  descontaVeiculos?: boolean; veiculosSemContagem?: string[];
  id: string; numero: string; planilha?: boolean; local: string; categoria: string | null; responsavelId: string; responsavel: string; situacao: SituacaoContagem; observacao: string | null;
  criadoEm: string; concluidaEm: string | null; aprovadaEm: string | null; canceladaEm: string | null; cancelamentoMotivo: string | null;
  abertaPor: string | null; aprovadaPor: string | null; canceladaPor: string | null;
  resumo: { contados: number; naoContados: number; iguais: number; sobras: number; faltas: number; semCusto: number; valorSobra: number; valorFalta: number; valorLiquido: number };
  diferencas: Diferenca[];
  naoContados: { id: string; nome: string; codigo: number | null; recontar: boolean }[];
}

/**
 * A conferência do gestor: o resumo e SÓ as diferenças (sistema × contado, com valor pelo custo médio, CT-3).
 * Aprovar tudo, aprovar ou recontar os marcados, e cancelar antes de aprovar.
 */
export function Conferencia({ dados, souQuemConta, pessoas = [] }: { dados: Dados; souQuemConta: boolean; pessoas?: { id: string; nome: string }[] }) {
  const router = useRouter();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const r = dados.resumo;
  const emConferencia = dados.situacao === "CONFERENCIA";
  const pendentes = dados.diferencas.filter((d) => d.situacao === "PENDENTE");
  const marcar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function decidir(corpo: { aprovar?: "todos" | string[]; recontar?: string[] }, pergunta: string) {
    if (!(await confirmar({ mensagem: pergunta, confirmarTexto: "Confirmar" }))) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/estoque/contagens/${dados.id}/decidir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast(j.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(j.situacao === "APROVADA" ? "Contagem aprovada. Ajustes lançados no estoque." : j.situacao === "ABERTA" ? "Recontagem pedida." : `${j.aprovados} ${j.aprovados === 1 ? "item aprovado" : "itens aprovados"}.`);
      setMarcados(new Set());
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }



  const sel = [...marcados];
  return (
    <div className="space-y-4 pb-40 md:pb-24" data-conferencia data-situacao={dados.situacao}>
      <Link href="/estoque/contagens" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Contagens</Link>
      <div>
        <h1 className="page-title">{dados.numero} · {ROTULO_SITUACAO_CONTAGEM[dados.situacao]}</h1>
        <p className="text-sm text-ink-muted">
          {dados.local}{dados.categoria ? ` · ${dados.categoria}` : ""} · {dados.planilha ? `por planilha, importada por ${dados.responsavel}` : `contou ${dados.responsavel}`}
          {dados.abertaPor ? ` · aberta por ${dados.abertaPor} em ${formatarData(dados.criadoEm)}` : ""}
          {dados.aprovadaEm ? ` · aprovada por ${dados.aprovadaPor ?? "—"} em ${formatarData(dados.aprovadaEm, "dd/MM/yyyy HH:mm")}` : ""}
        </p>
        {dados.canceladaEm && <p className="text-sm text-atrasado-texto" data-cancelada>Cancelada por {dados.canceladaPor ?? "—"} em {formatarData(dados.canceladaEm)}: {dados.cancelamentoMotivo}</p>}
      </div>

      {dados.situacao === "ABERTA" && (
        <p className="rounded-card bg-atencao-claro text-atencao-texto px-3 py-2 text-sm">
          Contando. A conferência abre quando {dados.responsavel} concluir.{souQuemConta && <> <Link className="font-semibold underline" href={`/estoque/contagens/${dados.id}/contar`}>Contar agora</Link></>}
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-resumo>
        <Numero rotulo="Contados" valor={`${r.contados}`} detalhe={r.naoContados ? `${r.naoContados} ${r.naoContados === 1 ? "não contado" : "não contados"}` : undefined} />
        <Numero rotulo="Sem diferença" valor={`${r.iguais}`} />
        <Numero rotulo="Sobras" valor={`${r.sobras}`} detalhe={formatarMoeda(r.valorSobra)} tom="ok" />
        <Numero rotulo="Faltas" valor={`${r.faltas}`} detalhe={formatarMoeda(r.valorFalta)} tom="atrasado" />
      </div>
      {(r.sobras + r.faltas > 0) && (
        <p className="text-sm text-ink" data-liquido>Diferença líquida pelo custo médio: <strong className={cn(r.valorLiquido < 0 ? "text-atrasado" : "text-ok-texto")}>{formatarMoeda(r.valorLiquido)}</strong>{r.semCusto ? <span className="text-ink-muted"> · {r.semCusto} sem custo</span> : null}</p>
      )}

      {dados.descontaVeiculos && (
        <p className="flex items-center gap-1 text-sm text-ink-muted" data-desconta-veiculos>
          Esperado no almoxarifado: saldo da empresa menos o que está nos veículos e nos outros locais.
          <Dica rotulo="Esperado no almoxarifado" texto="O saldo de cada veículo parte da última contagem aprovada dele, mais o carregado e menos o usado em campo. Vale o saldo da hora em que o produto foi contado." />
        </p>
      )}
      {!!dados.veiculosSemContagem?.length && (
        <p className="rounded-card bg-atencao-claro text-atencao-texto px-3 py-2 text-sm" data-veiculos-sem-contagem>
          Sem contagem aprovada: {dados.veiculosSemContagem.join(", ")}. O desconto usa só o que foi carregado e usado. Contar o veículo antes de aprovar.
        </p>
      )}

      {dados.diferencas.length === 0 ? (
        <PrimeiraVez frase={r.contados ? "Nenhuma diferença." : "Nada contado."} data-sem-diferencas />
      ) : (
        <ul className="card divide-y divide-surface-border overflow-hidden" data-diferencas>
          {dados.diferencas.map((d) => {
            const pode = emConferencia && d.situacao === "PENDENTE";
            return (
              <li key={d.id} className="flex items-start gap-3 px-4 py-3" data-diferenca={d.id} data-situacao-item={d.situacao}>
                {pode ? (
                  <input type="checkbox" checked={marcados.has(d.id)} onChange={() => marcar(d.id)} aria-label={`Marcar ${d.nome}`} className="mt-1 w-5 h-5" />
                ) : <span className="w-5" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{d.nome}{d.incluido && <span className="text-xs text-ink-muted"> · incluído</span>}</p>
                  <p className="text-xs text-ink-muted">
                    {d.conta ? <span data-conta>Empresa {formatarQtd(d.conta.empresa)} {d.conta.veiculos || !d.conta.locais ? <> − veículos {formatarQtd(d.conta.veiculos)}</> : null}{d.conta.locais ? <> − outros locais {formatarQtd(d.conta.locais)}</> : null} = almoxarifado {formatarQtd(d.saldoSistema ?? 0)}</span> : <>Sistema {formatarQtd(d.saldoSistema ?? 0)}</>} · contado {formatarQtd(d.quantidade ?? 0)} {d.unidade}
                    {d.situacao === "APROVADO" && d.aprovadoEm ? ` · aprovado por ${d.aprovadoPor ?? "—"} em ${formatarData(d.aprovadoEm, "dd/MM HH:mm")}` : ""}
                    {d.recontagens ? ` · recontado ${d.recontagens}×` : ""}
                  </p>
                  {!!d.conta?.porVeiculo.length && <p className="text-xs text-ink-muted" data-por-veiculo>Nos veículos: {d.conta.porVeiculo.map((v) => `${v.placa} ${formatarQtd(v.quantidade)}`).join(" · ")}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className={cn("text-sm font-semibold tabular-nums", (d.diferenca ?? 0) < 0 ? "text-atrasado" : "text-ok-texto")} data-dif={d.diferenca}>{formatarDelta(d.diferenca ?? 0)} {d.unidade}</p>
                  <p className="text-xs text-ink-muted tabular-nums">{d.valor == null ? "sem custo" : formatarMoeda(d.valor)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {dados.naoContados.length > 0 && (
        <details className="card px-4 py-3" data-nao-contados>
          <summary className="text-sm font-semibold text-ink cursor-pointer">Não contados ({dados.naoContados.length})</summary>
          <ul className="mt-2 space-y-1">
            {dados.naoContados.map((n) => (
              <li key={n.id} className="flex items-center gap-2 text-sm">
                {emConferencia && !dados.planilha && <input type="checkbox" checked={marcados.has(n.id)} onChange={() => marcar(n.id)} aria-label={`Recontar ${n.nome}`} className="w-4 h-4" />}
                <span className="flex-1 truncate">{n.nome}</span>{n.recontar && <span className="text-xs text-atencao-texto">recontar</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {(emConferencia || dados.situacao === "ABERTA") && (
        <div className="fixed bottom-[calc(4rem+var(--area-segura-baixo))] inset-x-0 z-20 md:static bg-white md:bg-transparent border-t md:border-0 border-surface-border p-3 md:p-0 flex flex-wrap gap-2 justify-end" data-acoes>
          {dados.situacao === "ABERTA" && <TrocarQuemConta id={dados.id} numero={dados.numero} responsavelId={dados.responsavelId} pessoas={pessoas} />}
          {dados.situacao !== "APROVADA" && <CancelarContagem id={dados.id} numero={dados.numero} />}
          {emConferencia && sel.length > 0 && !dados.planilha && <Button type="button" variant="secondary" disabled={enviando} onClick={() => decidir({ recontar: sel }, `Pedir recontagem de ${sel.length} ${sel.length === 1 ? "item" : "itens"}?`)} data-recontar><RotateCcw className="w-4 h-4" /> Recontar ({sel.length})</Button>}
          {emConferencia && sel.length > 0 && sel.every((s) => pendentes.some((p) => p.id === s)) && <Button type="button" disabled={enviando} onClick={() => decidir({ aprovar: sel }, `Aprovar ${sel.length} ${sel.length === 1 ? "diferença" : "diferenças"}? Vira ajuste no estoque.`)} data-aprovar-marcados><Check className="w-4 h-4" /> Aprovar ({sel.length})</Button>}
          {emConferencia && sel.length === 0 && <Button type="button" disabled={enviando} onClick={() => decidir({ aprovar: "todos" }, pendentes.length ? `Aprovar ${pendentes.length} ${pendentes.length === 1 ? "diferença" : "diferenças"}? Viram ajuste no estoque.` : "Aprovar a contagem? Não há diferença a lançar.")} data-aprovar-tudo><Check className="w-4 h-4" /> Aprovar tudo</Button>}
        </div>
      )}

    </div>
  );
}

function Numero({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: string; detalhe?: string; tom?: "ok" | "atrasado" }) {
  return (
    <div className="card px-3 py-2">
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={cn("text-lg font-semibold tabular-nums", tom === "ok" && "text-ok-texto", tom === "atrasado" && "text-atrasado")}>{valor}</p>
      {detalhe && <p className="text-xs text-ink-muted tabular-nums">{detalhe}</p>}
    </div>
  );
}
