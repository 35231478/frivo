"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lightbox } from "@/components/ui/lightbox";
import { confirmar, toast } from "@/components/ui/avisos";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { prepararArquivo } from "@/lib/anexos-enviar";
import { MAX_DESCRICAO_FOTO, MAX_FOTOS_PRODUTO, MSG_LIMITE_FOTOS, MSG_TIPO_FOTO, TIPOS_FOTO_PRODUTO, urlFotoProduto, type FotoProduto } from "@/lib/produtos/fotos";

/** `arquivo` = escolhida num produto que ainda não foi salvo: sobe quando ele for */
interface FotoTela extends FotoProduto { src: string; arquivo?: File }

async function enviar(produtoId: string, arquivo: File, descricao: string | null): Promise<{ foto: FotoProduto } | { erro: string }> {
  const f = new FormData();
  f.set("arquivo", arquivo);
  if (descricao) f.set("descricao", descricao);
  try {
    const r = await fetch(`/api/produtos/${produtoId}/fotos`, { method: "POST", body: f });
    const d = await r.json().catch(() => null);
    return r.ok && d?.id ? { foto: d as FotoProduto } : { erro: d?.erro ?? "Não foi possível enviar a foto. Tente de novo." };
  } catch { return { erro: "Sem conexão: a foto não foi enviada. Tente de novo." }; }
}

function useFotos(produtoId: string | null) {
  const [fotos, setFotos] = useState<FotoTela[]>([]);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!produtoId) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/produtos/${produtoId}/fotos`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!vivo) return; if (r.ok && Array.isArray(d)) setFotos((d as FotoProduto[]).map((f) => ({ ...f, src: urlFotoProduto(produtoId, f.id) }))); else setErro(true); })
      .catch(() => vivo && setErro(true));
    return () => { vivo = false; };
  }, [produtoId, tentativa]);
  return { fotos, setFotos, erro, tentarDeNovo: () => setTentativa((n) => n + 1) };
}

function Miniatura({ foto, onAbrir }: { foto: FotoTela; onAbrir: () => void }) {
  return (
    <button type="button" onClick={onAbrir} className="block w-full aspect-square rounded-lg overflow-hidden border border-surface-border bg-surface-page" aria-label={`Ampliar ${foto.descricao || foto.nome}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={foto.src} alt={foto.descricao || foto.nome} className="w-full h-full object-contain" />
    </button>
  );
}

function Ampliada({ fotos, indice, setIndice }: { fotos: FotoTela[]; indice: number | null; setIndice: (i: number | null) => void }) {
  if (indice == null || !fotos[indice]) return null;
  return <Lightbox itens={fotos.map((f) => ({ src: f.src, baixar: f.src, nomeArquivo: f.nome, titulo: f.descricao || f.nome }))} indice={indice} onIndice={setIndice} onFechar={() => setIndice(null)} />;
}

/** As fotos na visualização do produto: só consulta (some sem foto) */
export function FotosDoProduto({ produtoId }: { produtoId: string }) {
  const { fotos } = useFotos(produtoId);
  const [indice, setIndice] = useState<number | null>(null);
  if (!fotos.length) return null;
  return (
    <div className="mt-4" data-fotos-produto>
      <p className="text-xs text-ink-muted mb-1.5">Fotos</p>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {fotos.map((f, i) => <div key={f.id}><Miniatura foto={f} onAbrir={() => setIndice(i)} />{f.descricao && <p className="mt-1 text-xs text-ink-muted truncate" title={f.descricao}>{f.descricao}</p>}</div>)}
      </div>
      <Ampliada fotos={fotos} indice={indice} setIndice={setIndice} />
    </div>
  );
}

/**
 * Fotos no cadastro do produto e do kit: até 5, com descrição. No produto gravado, cada mudança vale na hora; no novo, as
 * fotos sobem logo depois de salvar.
 */
export function FotosDoProdutoSecao({ item, mudar, aposCriar }: GrupoFormProps) {
  const { pode } = usePermissoes();
  const podeMexer = pode("configuracoes", "gerenciar");
  const { fotos, setFotos, erro, tentarDeNovo } = useFotos(item?.id ?? null);
  const [enviando, setEnviando] = useState(false);
  const [indice, setIndice] = useState<number | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const pendentes = useRef<FotoTela[]>([]);
  pendentes.current = fotos.filter((f) => f.arquivo);
  const quantas = pendentes.current.length;
  const mudarRef = useRef(mudar);
  mudarRef.current = mudar;
  // Foto escolhida e não salva conta como mudança do formulário
  useEffect(() => { if (!item) mudarRef.current("fotos", quantas ? String(quantas) : ""); }, [item, quantas]);
  useEffect(() => {
    if (item || !aposCriar) return;
    aposCriar("fotos", async (id) => {
      const falhas: string[] = [];
      for (const f of pendentes.current) { const r = await enviar(id, f.arquivo!, f.descricao); if ("erro" in r) falhas.push(r.erro); }
      return falhas.length ? `Produto salvo sem ${falhas.length === 1 ? "uma foto" : `${falhas.length} fotos`}: ${falhas[0]}` : null;
    });
    return () => aposCriar("fotos", null);
  }, [item, aposCriar]);
  // As prévias locais saem da memória quando a seção fecha
  useEffect(() => () => { for (const f of pendentes.current) URL.revokeObjectURL(f.src); }, []);

  async function escolher(lista: FileList | null) {
    const arquivos = [...(lista ?? [])];
    if (entrada.current) entrada.current.value = "";
    if (!arquivos.length) return;
    const cabem = MAX_FOTOS_PRODUTO - fotos.length;
    if (arquivos.length > cabem) toast(MSG_LIMITE_FOTOS, "erro");
    setEnviando(true);
    try {
      for (const original of arquivos.slice(0, cabem)) {
        const p = await prepararArquivo(original, { tipos: [...TIPOS_FOTO_PRODUTO, "image/heic"], mensagemTipo: MSG_TIPO_FOTO, imagemPrecisaAbrir: true });
        if (!p.ok) { toast(p.erro, "erro"); continue; }
        if (!item) { setFotos((fs) => [...fs, { id: `local-${Math.random().toString(36).slice(2)}`, nome: p.arquivo.name, descricao: null, src: URL.createObjectURL(p.arquivo), arquivo: p.arquivo }]); continue; }
        const r = await enviar(item.id, p.arquivo, null);
        if ("erro" in r) toast(r.erro, "erro"); else setFotos((fs) => [...fs, { ...r.foto, src: urlFotoProduto(item.id, r.foto.id) }]);
      }
    } finally { setEnviando(false); }
  }

  async function gravarDescricao(f: FotoTela) {
    if (f.arquivo || !item) return;
    const r = await fetch(`/api/produtos/${item.id}/fotos/${f.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ descricao: f.descricao ?? "" }) }).catch(() => null);
    if (!r?.ok) toast("Não foi possível salvar a descrição da foto. Tente de novo.", "erro");
  }

  async function remover(f: FotoTela) {
    if (f.arquivo) { URL.revokeObjectURL(f.src); setFotos((fs) => fs.filter((x) => x.id !== f.id)); return; }
    if (!(await confirmar({ titulo: "Remover foto", mensagem: "A foto sai do cadastro do produto.", confirmarTexto: "Remover", perigo: true }))) return;
    const r = await fetch(`/api/produtos/${item!.id}/fotos/${f.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) setFotos((fs) => fs.filter((x) => x.id !== f.id)); else toast("Não foi possível remover a foto. Tente de novo.", "erro");
  }

  return (
    <div className="space-y-3" data-secao-fotos>
      {erro && <ErroAoCarregar compacto oque="as fotos" onTentar={tentarDeNovo} />}
      {!erro && !fotos.length && <PrimeiraVez compacto frase="Nenhuma foto." />}
      {fotos.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {fotos.map((f, i) => (
            <li key={f.id} className="relative" data-foto={f.arquivo ? "pendente" : f.id}>
              <Miniatura foto={f} onAbrir={() => setIndice(i)} />
              {podeMexer && (
                <button type="button" onClick={() => void remover(f)} className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-white border border-surface-border text-ink-muted hover:text-atrasado" aria-label={`Remover ${f.descricao || f.nome}`}>
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              )}
              <Input value={f.descricao ?? ""} maxLength={MAX_DESCRICAO_FOTO} placeholder="Descrição" aria-label={`Descrição da foto ${i + 1}`} disabled={!podeMexer} className="mt-2"
                onChange={(e) => setFotos((fs) => fs.map((x) => (x.id === f.id ? { ...x, descricao: e.target.value } : x)))} onBlur={() => void gravarDescricao(f)} data-descricao-foto />
            </li>
          ))}
        </ul>
      )}
      {podeMexer && (
        <div className="flex flex-wrap items-center gap-3">
          <input ref={entrada} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Escolher fotos" onChange={(e) => void escolher(e.target.files)} data-entrada-fotos />
          <Button type="button" variant="outline" size="sm" disabled={enviando || fotos.length >= MAX_FOTOS_PRODUTO} onClick={() => entrada.current?.click()} data-adicionar-foto>
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ImagePlus className="w-4 h-4" aria-hidden />} Adicionar fotos
          </Button>
          <span className="text-xs text-ink-muted tabular-nums">{fotos.length} de {MAX_FOTOS_PRODUTO}</span>
        </div>
      )}
      <Ampliada fotos={fotos} indice={indice} setIndice={setIndice} />
    </div>
  );
}
