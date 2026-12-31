"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { aVista } from "@/components/ui/a-vista";
import { toast } from "@/components/ui/avisos";
import { VerMaisLote, useLotes } from "@/components/ui/em-lotes";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { lerResposta } from "@/components/assinatura/documento-para-assinar";
import { enviarEmails, textoDosEmails } from "@/components/documentos-em-lote/email-a-quem-falta";
import { camposAPreencher } from "@/lib/documentos/modelos";
import { LOTE_MAX, MSG_LOTE_MAX, MSG_LOTE_VAZIO } from "@/lib/documentos/lote";
import type { ForaDoLote } from "@/lib/documentos/documentos-server";
import { chaveHojeBR } from "@/lib/fuso";
import { plural } from "@/lib/texto/plural";

export interface ModeloDoLote { id: string; nome: string; tipo: string; texto: string; motivo: string | null }
export interface PessoaDoLote { id: string; nome: string; cargoId: string | null; cargo: string | null; temCpf: boolean; temEmail: boolean }
interface Conferencia { prontos: { id: string; nome: string; temEmail: boolean }[]; fora: ForaDoLote[]; exemplo: { nome: string; texto: string } | null }

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const CAIXA = "w-4 h-4 shrink-0 rounded border-surface-border text-acento focus:ring-acento";

/** NOVO ENVIO EM LOTE: escolher o modelo e os colaboradores, conferir quem recebe e enviar. Quem decide o que vale é o servidor. */
export function NovoLote({ modelos, colaboradores, emailAtivo }: { modelos: ModeloDoLote[]; colaboradores: PessoaDoLote[]; emailAtivo: boolean }) {
  const router = useRouter();
  const [modeloId, setModeloId] = useState(""), [valores, setValores] = useState<Record<string, string>>({}), [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState(""), [cargoId, setCargoId] = useState("");
  const [conferencia, setConferencia] = useState<Conferencia | null>(null), [porEmail, setPorEmail] = useState(emailAtivo);
  const [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(""), [chave] = useState(() => crypto.randomUUID());

  const modelo = modelos.find((m) => m.id === modeloId && !m.motivo) ?? null;
  const campos = modelo ? camposAPreencher(modelo.texto, modelo.tipo) : [];
  const cargos = useMemo(() => [...new Map(colaboradores.filter((c) => c.cargoId).map((c) => [c.cargoId!, c.cargo!]))].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), [colaboradores]);
  const vistos = colaboradores.filter((c) => (!cargoId || c.cargoId === cargoId) && semAcento(c.nome).includes(semAcento(busca.trim())));
  const escolhiveis = vistos.filter((c) => c.temCpf), todos = escolhiveis.length > 0 && escolhiveis.every((c) => marcados.has(c.id));
  const lote = useLotes(vistos.length, `${cargoId}|${busca}`);

  function escolherModelo(id: string) {
    const m = modelos.find((x) => x.id === id);
    setModeloId(id); setErro("");
    setValores(Object.fromEntries((m ? camposAPreencher(m.texto, m.tipo) : []).filter((c) => c.formato === "data" && c.obrigatorio).map((c) => [c.id, chaveHojeBR()])));
  }
  const marcar = (ids: string[], sim: boolean) => setMarcados((s) => { const n = new Set(s); for (const id of ids) if (sim) n.add(id); else n.delete(id); return n; });
  const postar = <T,>(url: string, extra: object = {}) => lerResposta<T>(fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modeloId, valores, colaboradorIds: [...marcados], ...extra }) }));

  async function conferir() {
    const falta = campos.filter((c) => c.obrigatorio && !valores[c.id]?.trim()).map((c) => c.rotulo);
    const problema = !modelo ? "Escolha o modelo do documento." : falta.length ? `Preencha: ${falta.join(", ")}.` : !marcados.size ? MSG_LOTE_VAZIO : marcados.size > LOTE_MAX ? MSG_LOTE_MAX : "";
    setErro(problema);
    if (problema) return;
    setOcupado("Conferindo");
    const r = await postar<Conferencia>("/api/documentos-em-lote/previa");
    setOcupado("");
    if (r.ok) setConferencia(r.dados); else setErro(r.erro);
  }

  async function enviar() {
    setErro(""); setOcupado("Enviando");
    const r = await postar<{ id: string }>("/api/documentos-em-lote", { chave });
    if (!r.ok) { setOcupado(""); setErro(r.erro); return; }
    if (porEmail) {
      // Os documentos já existem: o que falhar no e-mail aparece na lista do envio, com o link de cada um
      const l = await lerResposta<{ ids: string[] }>(fetch(`/api/documentos-em-lote/${r.dados.id}/email`));
      const ids = l.ok ? l.dados.ids : [];
      const e = await enviarEmails(r.dados.id, ids, (n) => setOcupado(`Enviando ${n} de ${ids.length}`));
      const problema = l.ok ? e.erro : l.erro;
      toast(problema ?? textoDosEmails(e), problema || e.falhas ? "erro" : undefined);
    } else toast("Documentos liberados para assinatura.");
    router.push(`/documentos-em-lote/${r.dados.id}`);
  }

  const aviso = erro && <p ref={aVista} role="alert" data-erro-lote className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</p>;
  const cartao = "bg-white rounded-card shadow-card border border-surface-border p-4 sm:p-5 space-y-4";

  if (conferencia) {
    const { prontos, fora, exemplo } = conferencia, comEmail = prontos.filter((p) => p.temEmail).length;
    return (
      <div className="space-y-4" data-conferir-lote>
        {aviso}
        <section className={cartao}>
          <h2 className="font-semibold text-ink">{modelo?.nome}</h2>
          <p className="text-sm text-ink-muted" data-recebem>{plural(prontos.length, "colaborador recebe", "colaboradores recebem")} o documento, com link próprio por 7 dias e no app do colaborador.</p>
          {fora.length > 0 && (
            <div data-fora-do-lote>
              <h3 className="text-sm font-semibold text-ink mb-1.5">Ficam de fora ({fora.length})</h3>
              <ul className="border border-surface-border rounded-lg divide-y divide-surface-linha max-h-60 overflow-y-auto">
                {fora.map((f) => <li key={f.id} className="px-3 py-2 text-sm flex flex-wrap justify-between gap-x-3" data-fora={f.id}><span className="text-ink">{f.nome}</span><span className="text-atencao-texto">{f.motivo}</span></li>)}
              </ul>
            </div>
          )}
          {exemplo && (
            <div>
              <h3 className="text-sm font-semibold text-ink mb-1.5">Prévia de {exemplo.nome}</h3>
              <pre className="text-xs text-ink whitespace-pre-wrap break-words font-sans bg-surface-alt border border-surface-border rounded-lg p-3 max-h-80 overflow-y-auto" data-previa-lote>{exemplo.texto}</pre>
            </div>
          )}
          {prontos.length > 0 && (
            <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
              <input type="checkbox" className={`${CAIXA} mt-0.5`} checked={porEmail && comEmail > 0} disabled={!emailAtivo || !comEmail || !!ocupado} onChange={(e) => setPorEmail(e.target.checked)} data-por-email />
              <span>Enviar o link por e-mail
                <span className="block text-xs text-ink-muted">{!emailAtivo ? "E-mail da empresa não configurado." : comEmail < prontos.length ? `Com e-mail no cadastro: ${comEmail} de ${prontos.length}.` : null}</span>
              </span>
            </label>
          )}
        </section>
        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <Button type="button" variant="secondary" disabled={!!ocupado} onClick={() => { setConferencia(null); setErro(""); }} data-voltar-lote><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar</Button>
          <Button type="button" onClick={enviar} loading={!!ocupado} disabled={!prontos.length} data-enviar-lote><Send className="w-4 h-4" aria-hidden /> {ocupado || `Enviar para ${plural(prontos.length, "colaborador", "colaboradores")}`}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-novo-lote>
      {aviso}
      <section className={cartao}>
        <FormField label="Modelo" required>
          <Select value={modeloId} onChange={(e) => escolherModelo(e.target.value)} data-modelo-lote>
            <option value="">Escolha o modelo…</option>
            {modelos.map((m) => <option key={m.id} value={m.id} disabled={!!m.motivo}>{m.nome}{m.motivo ? ` · ${m.motivo}` : ""}</option>)}
          </Select>
        </FormField>
        {!modelos.length && <PrimeiraVez compacto frase="Nenhum modelo de documento cadastrado." texto="Crie em Configurações › Modelos de documento." />}
        {campos.length > 0 && (
          <FormGrid>
            {campos.map((c) => {
              const mudar = (v: string) => setValores((x) => ({ ...x, [c.id]: v })), valor = valores[c.id] ?? "";
              return (
                <FormField key={c.id} label={c.rotulo} required={c.obrigatorio} dica="O mesmo valor para todos os colaboradores do envio." className={c.formato === "textoLongo" ? "sm:col-span-2" : undefined}>
                  {c.formato === "data" ? <InputData value={valor} onChange={mudar} aria-label={c.rotulo} />
                    : c.formato === "textoLongo" ? <Textarea rows={3} value={valor} onChange={(e) => mudar(e.target.value)} data-campo-lote={c.id} />
                    : <Input value={valor} inputMode={c.formato === "numero" ? "numeric" : undefined} onChange={(e) => mudar(e.target.value)} data-campo-lote={c.id} />}
                </FormField>
              );
            })}
          </FormGrid>
        )}
      </section>

      <section className={cartao}>
        <h2 className="font-semibold text-ink">Colaboradores <span className="font-normal text-sm text-ink-muted" data-escolhidos>{marcados.size ? plural(marcados.size, "escolhido", "escolhidos") : ""}</span></h2>
        {!colaboradores.length ? <PrimeiraVez compacto frase="Nenhum colaborador ativo." /> : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar pelo nome" aria-label="Pesquisar colaboradores" data-busca-lote />
              <Select value={cargoId} onChange={(e) => setCargoId(e.target.value)} aria-label="Cargo" data-cargo-lote>
                <option value="">Todos os cargos</option>
                {cargos.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
              </Select>
            </div>
            {!vistos.length ? <SemResultado compacto busca={busca} onLimpar={() => { setBusca(""); setCargoId(""); }} /> : (
              <div className="border border-surface-border rounded-lg overflow-hidden">
                <label className="flex items-center gap-3 px-3 py-2.5 border-b border-surface-linha bg-surface-alt/60 text-sm font-medium text-ink cursor-pointer">
                  <input type="checkbox" className={CAIXA} checked={todos} disabled={!escolhiveis.length} onChange={(e) => marcar(escolhiveis.map((c) => c.id), e.target.checked)} data-marcar-todos />
                  Selecionar todos ({escolhiveis.length})
                </label>
                <ul className="divide-y divide-surface-linha">
                  {vistos.slice(0, lote.mostrados).map((c) => (
                    <li key={c.id}>
                      <label className={`flex items-center gap-3 px-3 py-2.5 ${c.temCpf ? "cursor-pointer hover:bg-surface-alt/50" : ""}`}>
                        <input type="checkbox" className={CAIXA} checked={marcados.has(c.id)} disabled={!c.temCpf} onChange={(e) => marcar([c.id], e.target.checked)} data-pessoa={c.id} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-ink truncate">{c.nome}</span>
                          <span className="block text-xs text-ink-muted truncate">{c.cargo ?? "Sem cargo"}{c.temCpf ? "" : " · Sem CPF no cadastro"}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <VerMaisLote {...lote} className="p-3 border-t border-surface-linha" />
              </div>
            )}
          </>
        )}
      </section>

      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
        <Link href="/documentos-em-lote" className="btn-secondary justify-center" data-cancelar>Cancelar</Link>
        <Button type="button" onClick={conferir} loading={!!ocupado} data-conferir>{ocupado || <>Conferir <ArrowRight className="w-4 h-4" aria-hidden /></>}</Button>
      </div>
    </div>
  );
}
