"use client";

import { useEffect, useMemo, useState } from "react";
import { UserCheck } from "lucide-react";
import { AbrirArt } from "@/components/arts/abrir-art";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { Skeleton } from "@/components/ui/skeleton";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { registroRt } from "@/lib/rt/registro";
import { plural } from "@/lib/texto/plural";
import { artSugerida, MSG_ART_DO_NOVO, type PlanoDaTroca, type ResultadoDaTroca } from "@/lib/pmoc-troca-rt";
import type { ResponsavelNoPlano } from "@/lib/pmoc-troca-rt-server";

type Rt = { id: string; nome: string; crea: string | null };
interface Dados { rts: Rt[]; planos: PlanoDaTroca[] }
/** A ART de cada plano: a escolhida do cadastro ou o número digitado (`null` = ainda a sugerida) */
type Escolha = { marcado?: boolean; artId?: string | null; numero?: string };

/**
 * Trocar o responsável técnico: os planos de quem sai, todos marcados, com a ART do novo já escolhida quando ela está no
 * cadastro do cliente. Sem a ART o plano publicado fica de fora. Com `pmocId`, só aquele plano.
 */
export function TrocarRt({ pmocId, onFechar, aoTrocar }: { pmocId?: string; onFechar: () => void; aoTrocar: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erroLer, setErroLer] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [sai, setSai] = useState("");
  const [entra, setEntra] = useState("");
  const [desde, setDesde] = useState(hojeISO());
  const [motivo, setMotivo] = useState("");
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [falhas, setFalhas] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    let vivo = true;
    setErroLer(null);
    fetch(`/api/pmocs/troca-rt${pmocId ? `?plano=${encodeURIComponent(pmocId)}` : ""}`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!vivo) return;
      if (!r.ok || !Array.isArray(d?.planos)) { setErroLer(d?.erro ?? "Sem conexão. Tente de novo."); return; }
      setDados(d); setSai((s) => s || d.planos[0]?.rtChave || "");
    }).catch(() => { if (vivo) setErroLer("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [pmocId, tentativa]);

  const quemSai = useMemo(() => {
    const m = new Map<string, { chave: string; nome: string; n: number }>();
    for (const p of dados?.planos ?? []) { const x = m.get(p.rtChave); if (x) x.n++; else m.set(p.rtChave, { chave: p.rtChave, nome: p.rt, n: 1 }); }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [dados]);
  const novo = dados?.rts.find((r) => r.id === entra) ?? null;
  const linhas = (dados?.planos ?? []).filter((p) => p.rtChave === sai).map((p) => {
    const artes = novo ? p.artes.filter((a) => a.tecnicoId === novo.id) : [], e = escolhas[p.id] ?? {};
    const sugerida = artSugerida(artes, p.fim);
    const artId = e.artId === undefined ? sugerida?.id ?? null : e.artId, numero = artId ? artes.find((a) => a.id === artId)?.numero ?? "" : e.numero ?? "";
    const falta = !!novo && !p.rascunho && !numero.trim();
    return { p, artes, artId, numero, falta, marcado: e.marcado ?? true, vai: !!novo && (e.marcado ?? true) && !falta };
  });
  const vao = linhas.filter((l) => l.vai);
  const mudar = (id: string, e: Escolha) => { setErro(""); setEscolhas((m) => ({ ...m, [id]: { ...m[id], ...e } })); };

  async function trocar() {
    setErro(""); setFalhas(new Map()); setSalvando(true);
    try {
      const r = await fetch("/api/pmocs/troca-rt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tecnicoId: entra, desde, motivo, planos: vao.map((l) => ({ id: l.p.id, artId: l.artId, artNumero: l.artId ? null : l.numero })) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.resultados)) { setErro(d?.erro ?? "Não foi possível trocar. Tente de novo."); return; }
      const resultados = d.resultados as ResultadoDaTroca[], ruins = resultados.filter((x) => !x.ok), feitos = resultados.length - ruins.length;
      if (feitos) { toast(`Responsável técnico trocado em ${plural(feitos, "plano", "planos")}.`); aoTrocar(); }
      if (!ruins.length) { onFechar(); return; }
      setFalhas(new Map(ruins.map((x) => [x.id, x.erro ?? "Não foi possível trocar. Tente de novo."])));
      const feitosIds = new Set(resultados.filter((x) => x.ok).map((x) => x.id));
      setDados((x) => (x ? { ...x, planos: x.planos.filter((p) => !feitosIds.has(p.id)) } : x));
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const semArt = linhas.filter((l) => l.marcado && l.falta).length;
  return (
    <Modal aberto onFechar={() => { if (!salvando) onFechar(); }} titulo="Trocar o responsável técnico" tamanho="lg">
      <div className="space-y-4 text-sm" data-trocar-rt>
        {erroLer ? <ErroAoCarregar compacto oque="os planos" motivo={erroLer} onTentar={() => setTentativa((n) => n + 1)} /> : !dados ? <Skeleton className="h-40 w-full" /> : (
          <>
            <FormGrid>
              <FormField label="Quem sai" name="sai" valor={sai}>
                <Select aria-label="Quem sai" value={sai} disabled={!!pmocId || salvando} onChange={(e) => { setSai(e.target.value); setEscolhas({}); setFalhas(new Map()); }} data-quem-sai>
                  {quemSai.map((r) => <option key={r.chave} value={r.chave}>{pmocId ? r.nome : `${r.nome} (${r.n})`}</option>)}
                </Select>
              </FormField>
              <FormField label="Quem entra" required name="entra" valor={entra}>
                <Select aria-label="Quem entra" value={entra} disabled={salvando} placeholder="Selecione o responsável técnico" onChange={(e) => { setEntra(e.target.value); setEscolhas({}); setFalhas(new Map()); setErro(""); }} data-quem-entra>
                  {dados.rts.filter((r) => r.id !== sai).map((r) => <option key={r.id} value={r.id}>{[r.nome, registroRt(r.crea)].filter(Boolean).join(" · ")}</option>)}
                </Select>
              </FormField>
              <FormField label="A partir de" required name="desde" valor={desde} dica="O registro dos meses de antes continua com o responsável e a ART anteriores. No mês da troca vale quem está no último dia, e o documento cita os dois.">
                <InputData aria-label="A partir de" value={desde} onChange={(v) => { setDesde(v); setErro(""); }} disabled={salvando} />
              </FormField>
              <FormField label="Motivo" name="motivo" valor={motivo}>
                <Input aria-label="Motivo" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} disabled={salvando} />
              </FormField>
            </FormGrid>
            {semArt > 0 && <p className="font-semibold text-atencao-texto" data-sem-art={semArt}>{plural(semArt, "plano sem a ART do novo responsável", "planos sem a ART do novo responsável")}</p>}
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[42vh] overflow-y-auto" data-planos-da-troca>
              {linhas.map(({ p, artes, artId, numero, falta, marcado }) => (
                <li key={p.id} className="px-3 py-2 sm:flex sm:items-center gap-3" data-plano-troca={p.id}>
                  <label className="flex items-start gap-2 min-w-0 flex-1 min-h-10 sm:min-h-0 cursor-pointer">
                    <input type="checkbox" className="mt-1 w-4 h-4 shrink-0 accent-primary-500" checked={marcado} disabled={salvando} onChange={(e) => mudar(p.id, { marcado: e.target.checked })} />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{p.cliente}</span>
                      <span className="block text-ink-muted break-words">{[p.rascunho ? "Rascunho" : null, p.nome, `até ${dataBR(p.fim)}`].filter(Boolean).join(" · ")}</span>
                      {falhas.has(p.id) && <span className="block text-atrasado-texto" role="alert" data-falha-troca>{falhas.get(p.id)}</span>}
                    </span>
                  </label>
                  {novo && marcado && (
                    <div className="sm:w-64 shrink-0 space-y-1 mt-1 sm:mt-0 pl-6 sm:pl-0">
                      {artes.length > 0 && (
                        <Select aria-label={`ART do novo responsável, ${p.cliente}`} value={artId ?? ""} disabled={salvando} onChange={(e) => mudar(p.id, { artId: e.target.value || null })} data-art-do-novo>
                          {artes.map((a) => <option key={a.id} value={a.id}>{`${a.numero}${a.termino ? ` · até ${dataBR(a.termino)}` : ""}`}</option>)}
                          <option value="">Outro número</option>
                        </Select>
                      )}
                      {!artId && <Input aria-label={`Número da ART, ${p.cliente}`} placeholder={p.rascunho ? "ART (opcional)" : "Número da ART"} value={numero} maxLength={100} disabled={salvando} aria-invalid={falta || undefined} title={falta ? MSG_ART_DO_NOVO : undefined} onChange={(e) => mudar(p.id, { artId: null, numero: e.target.value })} data-art-numero />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {erro && <p role="alert" className="text-atrasado-texto" data-erro-troca>{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>{falhas.size ? "Fechar" : "Cancelar"}</Button>
          <Button type="button" onClick={trocar} loading={salvando} disabled={!vao.length || !desde} data-confirmar-troca><UserCheck className="w-4 h-4" aria-hidden /> {vao.length ? `Trocar em ${plural(vao.length, "plano", "planos")}` : "Trocar"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Na Identificação do plano que já trocou de RT: quem respondeu em cada período, com a ART e os meses aprovados */
export function ResponsaveisDoPlano({ pmocId }: { pmocId: string }) {
  const [lista, setLista] = useState<ResponsavelNoPlano[]>([]);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/pmocs/troca-rt?responsaveis=${encodeURIComponent(pmocId)}`, { cache: "no-store" }).then(async (r) => {
      const d = r.ok ? await r.json().catch(() => null) : null;
      if (vivo && Array.isArray(d?.responsaveis)) setLista(d.responsaveis);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [pmocId]);
  if (!lista.length) return null;
  return (
    <div className="space-y-1.5" data-responsaveis-do-plano>
      <p className="text-sm font-medium text-ink">Responsáveis na vigência</p>
      <ul className="divide-y divide-surface-border rounded-lg border border-surface-border text-sm">
        {lista.map((r) => (
          <li key={r.de} className="px-3 py-2 sm:flex items-baseline gap-4" data-periodo-rt={r.de}>
            <span className="block sm:w-52 shrink-0 text-ink-muted tabular-nums">{dataBR(r.de)} a {dataBR(r.ate)}</span>
            <span className="block flex-1 min-w-0 break-words text-ink"><span className="font-semibold">{r.nome}</span>{r.crea ? ` · ${registroRt(r.crea)}` : ""}</span>
            <span className="block">{r.artId ? <AbrirArt artId={r.artId} className="text-primary-600 hover:underline">ART {r.artNumero}</AbrirArt> : <span className="text-ink-muted">{r.artNumero ? `ART ${r.artNumero}` : "Sem ART"}</span>}</span>
            <span className="block text-ink-muted tabular-nums sm:w-48 sm:text-right">{r.meses ? `${r.aprovados} de ${plural(r.meses, "mês aprovado", "meses aprovados")}` : "Nenhum mês encerrado"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
