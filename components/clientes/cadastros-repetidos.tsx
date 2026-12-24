"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { JuntarCadastros } from "@/components/clientes/juntar-cadastros";
import { formatarDocumento } from "@/lib/documento";
import { formatarTelefone } from "@/lib/utils";
import { idDoAvulso } from "@/lib/clientes/perfis";
import { textoDosMotivos } from "@/lib/clientes/parecidos";
import type { GrupoNaTela, LinhaRepetida } from "@/lib/clientes/parecidos-server";
import { cn } from "@/lib/utils";

interface Dados { repetidos: GrupoNaTela[]; filiais: GrupoNaTela[]; podeJuntar: boolean; podeFornecedor: boolean }
const POR_VEZ = 20;
const detalhe = (c: LinhaRepetida) => [c.documento ? formatarDocumento(c.documento) : "Sem CPF/CNPJ", c.telefone && formatarTelefone(c.telefone), c.email].filter(Boolean).join(" · ");

/** Mais ações › Cadastros repetidos: os grupos que parecem o mesmo cadastro, com Juntar; matriz e filiais à parte, só para consulta */
export function CadastrosRepetidos({ onFechar }: { onFechar: () => void }) {
  const router = useRouter();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [leitura, setLeitura] = useState(0);
  const [aba, setAba] = useState<"repetidos" | "filiais">("repetidos");
  const [mostra, setMostra] = useState(POR_VEZ);
  const [juntando, setJuntando] = useState<[LinhaRepetida, LinhaRepetida] | null>(null);
  useEffect(() => {
    let vivo = true;
    setErro(false);
    fetch("/api/cadastros-perfis/repetidos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: Dados) => { if (vivo) setDados(j); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [leitura]);
  const grupos = dados?.[aba] ?? [];

  return (
    <>
      <Modal aberto onFechar={onFechar} titulo="Cadastros repetidos" tamanho="grande">
        <div className="space-y-4" data-janela-repetidos>
          {erro && <ErroAoCarregar oque="os cadastros repetidos" onTentar={() => setLeitura((n) => n + 1)} />}
          {!erro && !dados && <p className="text-sm text-ink-muted">Comparando os cadastros…</p>}
          {dados && !erro && (
            <>
              <div className="flex items-center gap-1 border-b border-surface-border">
                <div role="tablist" aria-label="O que ver" className="flex">
                  {([["repetidos", "Repetidos"], ["filiais", "Matriz e filiais"]] as const).map(([id, rotulo]) => (
                    <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => { setAba(id); setMostra(POR_VEZ); }} data-aba-repetidos={id}
                      className={cn("min-h-[44px] px-4 border-b-2 -mb-px text-sm font-medium", aba === id ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink")}>
                      {rotulo} <span className="ml-1 text-xs tabular-nums">{dados[id].length}</span>
                    </button>
                  ))}
                </div>
                <Dica rotulo="Cadastros repetidos" texto="Compara CPF/CNPJ, telefone, e-mail e nome. Telefone ou e-mail usado em mais de 4 cadastros não conta sozinho. Matriz e filial têm CNPJ próprio e não se juntam." />
              </div>
              {!grupos.length && <PrimeiraVez compacto frase={aba === "repetidos" ? "Nenhum cadastro repetido." : "Nenhuma matriz com filial."} />}
              <ul className="space-y-3">
                {grupos.slice(0, mostra).map((g) => <Grupo key={g.cadastros.map((c) => c.chave).join()} g={g} dados={dados} aoJuntar={aba === "repetidos" ? setJuntando : null} />)}
              </ul>
              {grupos.length > mostra && <div className="text-center"><Button type="button" variant="secondary" onClick={() => setMostra((n) => n + POR_VEZ)} data-mais-grupos>Mostrar mais ({grupos.length - mostra})</Button></div>}
            </>
          )}
        </div>
      </Modal>
      {juntando && (
        <JuntarCadastros este={{ ...juntando[0], detalhe: detalhe(juntando[0]) }} outro={{ ...juntando[1], detalhe: detalhe(juntando[1]) }}
          onFechar={() => setJuntando(null)} aoJuntar={() => { setJuntando(null); setLeitura((n) => n + 1); router.refresh(); }} />
      )}
    </>
  );
}

/** Um grupo: marca dois e junta (com dois só, já vêm marcados) */
function Grupo({ g, dados, aoJuntar }: { g: GrupoNaTela; dados: Dados; aoJuntar: ((par: [LinhaRepetida, LinhaRepetida]) => void) | null }) {
  const [marcados, setMarcados] = useState<string[]>(() => (g.cadastros.length === 2 ? g.cadastros.map((c) => c.chave) : []));
  const escolhidos = g.cadastros.filter((c) => marcados.includes(c.chave));
  const juntaveis = !!aoJuntar && dados.podeJuntar && (dados.podeFornecedor || !g.cadastros.some((c) => idDoAvulso(c.chave)));
  const varios = juntaveis && g.cadastros.length > 2;
  return (
    <li className="rounded-card border border-surface-border bg-white" data-grupo-repetido>
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 py-2 border-b border-surface-border">
        <p className="text-xs font-medium text-ink-muted">{textoDosMotivos(g.motivos)}</p>
        {juntaveis && <Button type="button" variant="secondary" size="sm" className="min-h-[44px] sm:min-h-0" disabled={escolhidos.length !== 2} title={escolhidos.length !== 2 ? "Marque dois cadastros" : undefined}
          // O que tem CPF/CNPJ vem primeiro: é o que fica, se nada for mudado
          onClick={() => { const [a, b] = escolhidos; aoJuntar!(!a.documento && b.documento ? [b, a] : [a, b]); }} data-juntar-grupo>Juntar</Button>}
      </div>
      <ul className="divide-y divide-surface-linha">
        {g.cadastros.map((c) => (
          <li key={c.chave} className="flex items-start gap-3 px-3 sm:px-4 py-2.5" data-cadastro-repetido={c.chave}>
            {varios && <input type="checkbox" className="mt-1 w-4 h-4 accent-acento" aria-label={`Marcar ${c.nome}`} checked={marcados.includes(c.chave)}
              onChange={(e) => setMarcados((l) => (e.target.checked ? [...l, c.chave].slice(-2) : l.filter((x) => x !== c.chave)))} />}
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink break-words"><a href={c.href} target="_blank" rel="noreferrer" className="font-medium hover:underline">{c.nome}</a>{!c.ativo && <span className="text-ink-muted"> (inativo)</span>}</p>
              {c.razao && <p className="text-xs text-ink-muted break-words">{c.razao}</p>}
              <p className="text-xs text-ink-muted break-words">{detalhe(c)}</p>
            </div>
            <span className="text-xs text-ink-muted shrink-0 max-sm:max-w-24 text-right">{c.etiquetas.length === 2 ? "Cliente e fornecedor" : c.etiquetas[0]}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}
