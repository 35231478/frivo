"use client";

/**
 * "ADICIONAR DESPESA" da aba Despesas, como no Field: Atividade, Tipo, Colaborador, Valor, Observação e Comprovante.
 * O Frivo pede também o dia e quem pagou, porque é isso que diz o que a despesa vira no financeiro (do bolso → reembolso
 * ao colaborador; paga pela empresa → conta a pagar já paga na conta ou no cartão, na aprovação). Entra "a aprovar" e segue o mesmo caminho da despesa do app:
 * quem aprova é o escritório, em Financeiro › Despesas de campo (POST /api/ordens/[id]/despesas-campo).
 */
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { prepararDataUrl } from "@/lib/anexos-enviar";
import { useEffect, useState, type ChangeEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputData } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";
import { CamposVeiculoDespesa, litrosErrados, useVeiculosDaDespesa } from "@/components/veiculos/campos-veiculo-despesa";
import { lerLitros, pedeLitros, pedeVeiculo, veiculoDoDia } from "@/lib/execucao/veiculo-despesa";
import { chaveHojeBR } from "@/lib/fuso";
import { OBSERVACAO_MAX_ESCRITORIO } from "@/lib/execucao/despesa-escritorio";
import { CATEGORIAS_DESPESA, type CategoriaDespesa, type Pagamento } from "@/lib/tecnico/despesas";
import { contaSugerida, gruposDoSeletor, type ContaDaEmpresa } from "@/lib/financeiro/despesa-campo-conta";

export interface AtividadeDaDespesa { id: string; titulo: string; tecnicoId?: string | null; equipe?: string[] }
interface Colaborador { id: string; nome: string }

/** Até 5 MB, como a foto do cupom do app (o servidor confere pelos bytes) */

export interface FormDespesa {
  atividadeId: string; tecnicoId: string; categoria: CategoriaDespesa | ""; valor: number | null; data: string;
  pagamento: Pagamento | ""; descricao: string; foto: string | null;
  /** "Quem pagou: Empresa" — a conta ou o cartão que pagou */
  contaBancariaId?: string;
}

/** "Quem pagou", como a decisão do dono do produto nomeia: Empresa (escolhendo a conta ou o cartão) ou Técnico (reembolso) */
export const QUEM_PAGOU: { id: Pagamento; nome: string; dica: string }[] = [
  { id: "EMPRESA", nome: "Empresa", dica: "Ao aprovar, vira conta a pagar já paga na conta ou no cartão escolhido, com o comprovante." },
  { id: "PROPRIO", nome: "Técnico (reembolso)", dica: "Ao aprovar, vira conta a pagar de reembolso ao colaborador." },
];

/** O colaborador que já vem escolhido: o responsável pela atividade (ou o primeiro da equipe dela). */
export function colaboradorDaAtividade(a: AtividadeDaDespesa | undefined): string {
  return a?.tecnicoId ?? a?.equipe?.[0] ?? "";
}

/** O que falta para lançar, na ordem da tela (vazio = pode lançar) */
export function faltaNaDespesaDoEscritorio(f: FormDespesa, temContas = false): string[] {
  const falta: string[] = [];
  if (!f.atividadeId) falta.push("a atividade");
  if (!f.categoria) falta.push("o tipo");
  if (!f.tecnicoId) falta.push("o colaborador");
  if (!(f.valor && f.valor > 0)) falta.push("o valor");
  if (!f.data) falta.push("o dia");
  if (!f.pagamento) falta.push("quem pagou");
  // Sem conta cadastrada, a empresa ainda lança: a conta é escolhida (ou cadastrada) na aprovação
  if (f.pagamento === "EMPRESA" && temContas && !f.contaBancariaId) falta.push("a conta ou o cartão que pagou");
  if (f.categoria === "OUTROS" && f.descricao.trim().length < 3) falta.push("a observação (em Outros, descreva a despesa)");
  return falta;
}

export function AdicionarDespesa({ osId, atividades, onFechar, onLancada }: {
  osId: string; atividades: AtividadeDaDespesa[]; onFechar: () => void; onLancada: () => void;
}) {
  const primeira = atividades.length === 1 ? atividades[0] : undefined;
  const [f, setF] = useState<FormDespesa>(() => ({
    atividadeId: primeira?.id ?? "", tecnicoId: colaboradorDaAtividade(primeira), categoria: "", valor: null,
    data: chaveHojeBR(), pagamento: "", descricao: "", foto: null,
  }));
  const [colaboradores, setColaboradores] = useState<Colaborador[] | null>(null);
  // As contas ativas da empresa para "Quem pagou: Empresa" (null = carregando; a falha vira lista vazia)
  const [contas, setContas] = useState<ContaDaEmpresa[] | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const muda = <K extends keyof FormDespesa>(k: K, v: FormDespesa[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    let vivo = true;
    fetch("/api/tecnicos", { cache: "no-store" })
      .then(async (r) => (r.ok ? r.json() : []))
      .then((l) => { if (vivo) setColaboradores(Array.isArray(l) ? l.map((t: Colaborador) => ({ id: t.id, nome: t.nome })) : []); }, () => { if (vivo) setColaboradores([]); });
    fetch("/api/despesas-campo/contas", { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json())?.contas : []))
      .then((l) => {
        if (!vivo) return;
        const lista: ContaDaEmpresa[] = Array.isArray(l) ? l : [];
        setContas(lista);
        // A única conta da empresa já vem marcada (a mesma regra da sugestão na aprovação)
        const unica = contaSugerida(lista, {});
        if (unica) setF((x) => (x.contaBancariaId ? x : { ...x, contaBancariaId: unica }));
      }, () => { if (vivo) setContas([]); });
    return () => { vivo = false; };
  }, []);

  const trocarAtividade = (id: string) => setF((x) => {
    const a = atividades.find((y) => y.id === id);
    // O colaborador acompanha a atividade, a não ser que a pessoa já tenha escolhido outro
    const antes = colaboradorDaAtividade(atividades.find((y) => y.id === x.atividadeId));
    return { ...x, atividadeId: id, tecnicoId: !x.tecnicoId || x.tecnicoId === antes ? colaboradorDaAtividade(a) : x.tecnicoId };
  });

  async function anexar(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = "";
    if (!arq) return;
    const p = await prepararDataUrl(arq, { tipos: TIPOS_IMAGEM, mensagemTipo: "Anexe a foto do cupom (JPG, PNG, WEBP ou HEIC).", imagemPrecisaAbrir: true });
    if (!p.ok) { setErro(p.erro); return; }
    muda("foto", p.dataUrl); setNomeArquivo(p.nome); setErro(null);
  }

  // O veículo do dia do colaborador já vem escolhido; o que a pessoa trocar vale (null = ainda não trocou)
  const veiculos = useVeiculosDaDespesa(f.tecnicoId, !!f.tecnicoId);
  const [litros, setLitros] = useState("");
  const [veiculoTrocado, setVeiculoTrocado] = useState<string | null>(null);
  const veiculoId = veiculoTrocado ?? veiculoDoDia(veiculos, f.data);

  const falta = faltaNaDespesaDoEscritorio(f, !!contas?.length);
  if (litrosErrados(f.categoria, litros)) falta.push("os litros");
  async function lancar() {
    if (falta.length) return;
    setSalvando(true); setErro(null);
    try {
      const corpo = {
        atividadeId: f.atividadeId, tecnicoId: f.tecnicoId, categoria: f.categoria, valor: f.valor, data: f.data, pagamento: f.pagamento,
        ...(f.pagamento === "EMPRESA" && f.contaBancariaId && { contaBancariaId: f.contaBancariaId }),
        ...(pedeLitros(f.categoria) && { litros: lerLitros(litros) }), ...(veiculos && pedeVeiculo(f.categoria) && { veiculoId: veiculoId || null }),
        ...(f.descricao.trim() && { descricao: f.descricao.trim() }), ...(f.foto && { foto: f.foto }),
      };
      const r = await fetch(`/api/ordens/${osId}/despesas-campo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível lançar a despesa. Tente de novo."); return; }
      toast("Despesa lançada. Ela aguarda aprovação em Despesas de campo.");
      onLancada();
      onFechar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const colaboradoresDaLista = colaboradores ?? [];
  return (
    <Modal aberto onFechar={onFechar} titulo="Adicionar despesa" tamanho="md" folha>
      <div className="space-y-3" data-form-despesa>
        <FormField label="Atividade" required>
          <Select value={f.atividadeId} onChange={(e) => trocarAtividade(e.target.value)} data-campo-despesa="atividade">
            <option value="">Escolha a atividade</option>
            {atividades.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
          </Select>
        </FormField>
        <FormField label="Tipo" required>
          <Select value={f.categoria} onChange={(e) => muda("categoria", e.target.value as CategoriaDespesa | "")} data-campo-despesa="tipo">
            <option value="">Escolha o tipo</option>
            {CATEGORIAS_DESPESA.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Colaborador" required hint="Quem teve o gasto. Do bolso, é a ele que vai o reembolso.">
          <Select value={f.tecnicoId} onChange={(e) => muda("tecnicoId", e.target.value)} disabled={colaboradores === null} data-campo-despesa="colaborador">
            <option value="">{colaboradores === null ? "Carregando…" : "Escolha o colaborador"}</option>
            {colaboradoresDaLista.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Valor" required>
            <InputDinheiro valor={f.valor} onChange={(v) => muda("valor", v)} aria-label="Valor" data-campo-despesa="valor" />
          </FormField>
          <FormField label="Dia" required>
            <InputData value={f.data} onChange={(iso) => muda("data", iso)} aria-label="Dia da despesa" />
          </FormField>
        </div>
        <CamposVeiculoDespesa categoria={f.categoria} litros={litros} onLitros={setLitros} veiculoId={veiculoId} onVeiculo={setVeiculoTrocado} veiculos={veiculos} />
        <fieldset className="space-y-1.5" data-campo-despesa="pagamento">
          <legend className="text-sm font-medium text-ink">Quem pagou<span className="text-atrasado ml-0.5" aria-hidden>*</span></legend>
          {QUEM_PAGOU.map((p) => (
            <div key={p.id}>
              <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
                <input type="radio" name="pagamento-despesa" value={p.id} checked={f.pagamento === p.id} onChange={() => muda("pagamento", p.id)} className="mt-0.5 accent-acento" data-pagamento-despesa={p.id} />
                <span>{p.nome}<span className="block text-xs text-ink-muted">{p.dica}</span></span>
              </label>
              {/* A conta ou o cartão logo abaixo de "Empresa" */}
              {p.id === "EMPRESA" && f.pagamento === "EMPRESA" && (
                <div className="pl-6 pt-1.5 pb-1" data-conta-que-pagou-os>
                  {contas === null ? <p className="text-xs text-ink-muted">Carregando as contas…</p>
                    : contas.length === 0 ? (
                      <p className="text-xs text-ink-muted" data-sem-contas-os>Nenhuma conta ou cartão cadastrado: a conta é escolhida na aprovação, em Despesas de campo.</p>
                    ) : (
                      <Select value={f.contaBancariaId ?? ""} onChange={(e) => muda("contaBancariaId", e.target.value)} aria-label="Conta ou cartão que pagou" data-campo-despesa="conta">
                        <option value="">Escolha a conta ou o cartão</option>
                        {gruposDoSeletor(contas).map((g) => (
                          <optgroup key={g.rotulo} label={g.rotulo}>
                            {g.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                          </optgroup>
                        ))}
                      </Select>
                    )}
                </div>
              )}
            </div>
          ))}
        </fieldset>
        <FormField label="Observação" required={f.categoria === "OUTROS"}>
          <Textarea value={f.descricao} onChange={(e) => muda("descricao", e.target.value)} maxLength={OBSERVACAO_MAX_ESCRITORIO} rows={3} data-campo-despesa="observacao" />
          <p className="mt-1 text-right text-xs text-ink-muted tabular-nums" data-contador-observacao>{f.descricao.length}/{OBSERVACAO_MAX_ESCRITORIO}</p>
        </FormField>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink">Comprovante <span className="font-normal text-ink-muted">(opcional)</span></p>
          {f.foto ? (
            <div className="flex items-center gap-2 text-sm" data-comprovante-anexado>
              <Paperclip className="w-4 h-4 text-ink-muted" aria-hidden />
              <span className="truncate text-ink">{nomeArquivo || "Foto do cupom"}</span>
              <button type="button" onClick={() => { muda("foto", null); setNomeArquivo(""); }} aria-label="Tirar o comprovante" className="ml-auto p-1 rounded hover:bg-surface-page">
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
          ) : (
            <label className="btn-secondary inline-flex items-center gap-1.5 text-sm cursor-pointer">
              <Paperclip className="w-4 h-4" aria-hidden /> Anexar foto do cupom
              <input type="file" accept="image/*" className="sr-only" onChange={anexar} data-anexar-comprovante />
            </label>
          )}
        </div>
        {erro && <p className="text-sm text-atrasado-texto" role="alert" data-erro-despesa>{erro}</p>}
        <p className="text-xs text-ink-muted">Entra como a aprovar, em Financeiro › Despesas de campo.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={lancar} loading={salvando} disabled={!!falta.length}
            title={falta.length ? `Falta ${falta.join(", ")}.` : undefined} data-lancar-despesa>Adicionar</Button>
        </div>
      </div>
    </Modal>
  );
}
