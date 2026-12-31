"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ImagePlus, Ruler, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { CatalogoItem } from "@/components/orcamento/itens-tabela";
import { TIPOS_AMBIENTE, type TipoAmbiente } from "@/lib/leads/btu";
import { FORM_MEDIDA, aparelhosQueAtendem, areaDaMedida, itensDoAmbiente, medir, type FormMedida } from "@/lib/orcamentos/medir-ambiente";
import { cn, formatarMoeda } from "@/lib/utils";

export interface FotoDoAmbiente { id: string; arquivo: File; legenda: string }
type Item = CatalogoItem & { valorPadrao: number | null };
export type AmbienteMedido = ReturnType<typeof itensDoAmbiente<Item, Item>>;
/** O orçamento aceita 12 anexos (app/api/orcamentos/[id]/anexos) */
export const MAX_FOTOS_MEDIDAS = 12;

const comPreco = (l: CatalogoItem[]): Item[] => l.map((c) => ({ ...c, valorPadrao: c.valorPadrao == null ? null : Number(c.valorPadrao) }));
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function Miniatura({ foto, onTirar }: { foto: FotoDoAmbiente; onTirar: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { const u = URL.createObjectURL(foto.arquivo); setUrl(u); return () => URL.revokeObjectURL(u); }, [foto.arquivo]);
  return (
    <li className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-surface-alt" data-foto-medida>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={foto.legenda} className="h-full w-full object-cover" />}
      <button type="button" onClick={onTirar} aria-label={`Tirar a foto “${foto.legenda}”`} className="absolute right-0 top-0 inline-flex h-11 w-11 items-start justify-end p-1">
        <span className="rounded-full bg-ink/60 p-1 text-white"><X className="h-3.5 w-3.5" aria-hidden /></span>
      </button>
    </li>
  );
}

/**
 * A vistoria do vendedor dentro do orçamento (24/12): medidas, uso, fotos e tubulação de um ambiente viram o aparelho, a
 * instalação e os metros nas linhas, tudo editável depois (regra em lib/orcamentos/medir-ambiente).
 */
export function MedirAmbiente({ servicos, produtos, fotos, onFotos, onAdicionar, pavimentos }: {
  servicos: CatalogoItem[]; produtos: CatalogoItem[];
  /** As fotos já tiradas neste orçamento, de todos os ambientes: vão nos anexos ao salvar */
  fotos: FotoDoAmbiente[]; onFotos: (f: FotoDoAmbiente[]) => void;
  /** Com pavimento no orçamento, o ambiente medido vira o ambiente do pavimento escolhido */
  onAdicionar: (a: AmbienteMedido, pavimento: string | null) => void;
  /** Os pavimentos do orçamento e o "Adicionar em" de agora, lidos ao abrir (o ambiente dele já vem escrito); lista vazia = sem pavimento */
  pavimentos?: () => { lista: string[]; atual: string | null; ambiente: string | null };
}) {
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState<FormMedida>(FORM_MEDIDA);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [novas, setNovas] = useState<FotoDoAmbiente[]>([]);
  const [erro, setErro] = useState("");
  const [quantos, setQuantos] = useState(0);
  const [andares, setAndares] = useState<string[]>([]);
  const [pavimento, setPavimento] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);
  const catalogo = useMemo(() => ({ servicos: comPreco(servicos), produtos: comPreco(produtos) }), [servicos, produtos]);

  const mudar = (p: Partial<FormMedida>) => { setF((a) => ({ ...a, ...p })); setErro(""); };
  const { medida, erro: falta } = medir(f);
  const opcoes = medida ? aparelhosQueAtendem(medida.btu!, catalogo.produtos) : [];
  const aparelho = escolhido === "" ? null : opcoes.find((o) => o.id === escolhido) ?? opcoes[0] ?? null;
  const entra = medida ? itensDoAmbiente(medida, aparelho, catalogo.servicos, catalogo.produtos) : null;
  const linhas = entra ? [
    entra.aparelho && `${entra.medida.aparelhos} × ${entra.aparelho.nome}`,
    entra.instalacao && `${entra.medida.aparelhos} × ${entra.instalacao.nome}${entra.medida.metros != null && entra.instalacao.temMateriais ? `, ${numero(entra.medida.metros)} m` : ""}`,
    entra.tubulacao && `${numero(entra.tubulacao.metros)} m × ${entra.tubulacao.item.nome}`,
  ].filter(Boolean) as string[] : [];
  const cabem = MAX_FOTOS_MEDIDAS - fotos.length - novas.length;

  const abrir = () => { const p = pavimentos?.(); setAndares(p?.lista ?? []); setPavimento(p?.atual ?? null); if (p?.ambiente) setF((a) => ({ ...a, ambiente: p.ambiente! })); setAberto(true); };
  const limpar = () => { setF(FORM_MEDIDA); setEscolhido(null); setNovas([]); setErro(""); };
  const fechar = () => { setAberto(false); limpar(); setQuantos(0); };
  function pegar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])].slice(0, Math.max(0, cabem));
    e.target.value = "";
    setNovas((n) => [...n, ...arquivos.map((arquivo) => ({ id: crypto.randomUUID(), arquivo, legenda: "" }))]);
  }
  function adicionar(outro: boolean) {
    if (!entra || falta) { setErro(falta ?? "Informe as medidas."); return; }
    if (!linhas.length) { setErro("Nenhum aparelho nem instalação do cadastro atende esta carga. Adicione os itens na lista."); return; }
    onAdicionar(entra, andares.length ? pavimento : null);
    if (novas.length) onFotos([...fotos, ...novas.map((n) => ({ ...n, legenda: entra.medida.ambiente }))]);
    if (outro) { limpar(); setQuantos((q) => q + 1); } else fechar();
  }
  const campo = (rotulo: string, chave: "largura" | "comprimento" | "area" | "pessoas" | "aparelhos" | "metros" | "quantidade", extra: { placeholder?: string; inteiro?: boolean } = {}) => (
    <FormField label={rotulo}>
      <Input value={f[chave]} onChange={(e) => mudar({ [chave]: e.target.value })} inputMode={extra.inteiro ? "numeric" : "decimal"} placeholder={extra.placeholder} data-medida={chave} />
    </FormField>
  );
  const marca = (rotulo: string, chave: "sol" | "cobertura") => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
      <input type="checkbox" className="h-5 w-5 accent-primary-600" checked={f[chave]} onChange={(e) => mudar({ [chave]: e.target.checked })} data-medida={chave} />{rotulo}
    </label>
  );
  const calculada = !f.area.trim() ? areaDaMedida(f) : null;

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={abrir} data-medir-ambiente><Ruler className="h-4 w-4" aria-hidden /> Medir ambiente</Button>
      <Modal aberto={aberto} onFechar={fechar} titulo="Medir ambiente" tamanho="lg">
        {/* A janela fica dentro do formulário do orçamento: o Enter de um campo não salva o orçamento por baixo */}
        <div className="space-y-4" data-modal-medir onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
          {quantos > 0 && <p role="status" className="text-sm text-ink-muted" data-ambientes-adicionados>{quantos === 1 ? "1 ambiente adicionado." : `${quantos} ambientes adicionados.`}</p>}
          {andares.length > 0 && (
            <FormField label="Pavimento">
              <Select value={pavimento ?? ""} onChange={(e) => setPavimento(e.target.value || null)} data-pavimento-medida>
                {andares.map((a) => <option key={a} value={a}>{a}</option>)}
                <option value="">Sem pavimento</option>
              </Select>
            </FormField>
          )}
          <FormField label="Ambiente"><Input value={f.ambiente} onChange={(e) => mudar({ ambiente: e.target.value })} maxLength={80} placeholder="Ex.: Quarto do casal" data-medida="ambiente" /></FormField>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de ambiente">
            {TIPOS_AMBIENTE.map((t) => (
              <button key={t.valor} type="button" role="radio" aria-checked={f.tipo === t.valor} onClick={() => mudar({ tipo: t.valor as TipoAmbiente })} data-tipo-ambiente={t.valor}
                className={cn("min-h-11 rounded-full border px-3 text-sm sm:min-h-9", f.tipo === t.valor ? "border-primary-500 bg-primary-50 font-medium text-primary-700" : "border-surface-border text-ink")}>
                {t.rotulo}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 items-end gap-3 max-[379px]:grid-cols-2">
            {campo("Largura", "largura", { placeholder: "m" })}
            {campo("Comprimento", "comprimento", { placeholder: "m" })}
            {campo("Área", "area", { placeholder: calculada != null ? `${numero(calculada)} m²` : "m²" })}
          </div>
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
            {campo("Pessoas", "pessoas", { inteiro: true })}
            {campo("Outros aparelhos", "aparelhos", { inteiro: true, placeholder: "TV, forno" })}
            {campo("Aparelhos de ar", "quantidade", { inteiro: true })}
            {campo("Tubulação, cada (m)", "metros")}
          </div>
          <div className="flex flex-wrap gap-x-6">{marca("Sol da tarde", "sol")}{marca("Último andar", "cobertura")}</div>

          {medida && (
            <div className="space-y-3 rounded-lg border border-surface-border bg-surface-page p-3" data-carga-termica>
              <p className="text-sm text-ink">Carga térmica: <strong className="tabular-nums">{medida.calculado.toLocaleString("pt-BR")} BTU/h</strong>, em {numero(medida.area!)} m². Indicado: <strong className="tabular-nums" data-btu-indicado>{medida.btu!.toLocaleString("pt-BR")} BTU/h</strong>{medida.aparelhos > 1 && " cada"}.</p>
              {opcoes.length > 0 && (
                <FormField label="Aparelho">
                  <Select value={aparelho?.id ?? ""} onChange={(e) => setEscolhido(e.target.value)} data-aparelho-medida>
                    {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.valorPadrao ? `, ${formatarMoeda(o.valorPadrao)}` : ""}</option>)}
                    <option value="">Cliente já tem o aparelho</option>
                  </Select>
                </FormField>
              )}
              {linhas.length > 0 && (
                <div className="text-sm">
                  <p className="text-ink-muted">Entra no orçamento:</p>
                  <ul className="mt-1 space-y-0.5 text-ink" data-entra-no-orcamento>{linhas.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              )}
            </div>
          )}

          <div>
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={pegar} aria-label="Fotografar o ambiente" data-foto-camera />
            <input ref={galeria} type="file" accept="image/*" multiple className="hidden" onChange={pegar} aria-label="Escolher fotos do ambiente" data-foto-galeria />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={cabem <= 0} onClick={() => camera.current?.click()} className="md:hidden"><Camera className="h-4 w-4" aria-hidden /> Fotografar</Button>
              <Button type="button" variant="secondary" size="sm" disabled={cabem <= 0} onClick={() => galeria.current?.click()}><ImagePlus className="h-4 w-4" aria-hidden /> Escolher fotos</Button>
            </div>
            {novas.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{novas.map((n) => <Miniatura key={n.id} foto={{ ...n, legenda: f.ambiente || "ambiente" }} onTirar={() => setNovas((l) => l.filter((x) => x.id !== n.id))} />)}</ul>}
          </div>

          {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-medida>{erro}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" className="max-[379px]:px-2.5" onClick={() => adicionar(true)} data-adicionar-outro>Adicionar e medir outro</Button>
            <Button type="button" className="max-[379px]:px-2.5" onClick={() => adicionar(false)} data-adicionar-ambiente>Adicionar</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** As fotos esperando o salvar, à vista no formulário */
export function FotosDasMedidas({ fotos, onFotos }: { fotos: FotoDoAmbiente[]; onFotos: (f: FotoDoAmbiente[]) => void }) {
  if (!fotos.length) return null;
  return (
    <div className="mt-3" data-fotos-das-medidas={fotos.length}>
      <p className="text-sm text-ink-muted">{fotos.length === 1 ? "1 foto entra nos anexos ao salvar." : `${fotos.length} fotos entram nos anexos ao salvar.`}</p>
      <ul className="mt-2 flex flex-wrap gap-2">{fotos.map((x) => <Miniatura key={x.id} foto={x} onTirar={() => onFotos(fotos.filter((y) => y.id !== x.id))} />)}</ul>
    </div>
  );
}
