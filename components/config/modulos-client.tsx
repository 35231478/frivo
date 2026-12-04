"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Power, PowerOff, Lock, ShoppingCart, Truck, Package, Building2, Thermometer, QrCode, FileBadge, Calculator, FileText,
  Wallet, BadgeDollarSign, Trophy, UserPlus, FileSignature, FolderOutput, Headset, BarChart3, Smartphone, MapPinned, MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarData } from "@/lib/utils";
import { MODULOS_CATALOGO, moduloCatalogo, rotuloModulo, type CategoriaModulo } from "@/lib/modulos/catalogo";

export interface ModuloLinha {
  id: string;
  nome: string;
  descricao: string;
  icone: string;
  dependeDe: string[];
  ativo: boolean;
  alteradoEm: string | Date | null;
  alteradoPor: string | null;
}

const ICONES: Record<string, typeof Truck> = {
  Truck, ShoppingCart, Package, Building2, Thermometer, QrCode, FileBadge, Calculator, FileText, Wallet, BadgeDollarSign,
  Trophy, UserPlus, FileSignature, FolderOutput, Headset, BarChart3, Smartphone, MapPinned, MessageCircle,
};

/** As áreas da Loja, na ordem em que aparecem (a categoria do catálogo; só agrupa, não muda acesso) */
export const AREAS_DA_LOJA: { id: CategoriaModulo; nome: string }[] = [
  { id: "operacao", nome: "Operação" },
  { id: "comercial", nome: "Comercial" },
  { id: "financeiro", nome: "Financeiro" },
  { id: "equipe", nome: "Equipe" },
  { id: "campo", nome: "Campo" },
];

const lista = (ids: string[]) => {
  const nomes = ids.map(rotuloModulo);
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
};

/** Quem depende DIRETAMENTE do módulo, entre os que aparecem na Loja (o que cai junto ao desligar) */
function dependentesNaTela(id: string, naTela: Set<string>): string[] {
  return MODULOS_CATALOGO.filter((m) => naTela.has(m.id) && (m.dependeDe ?? []).includes(id)).map((m) => m.id);
}

/**
 * A Loja de Módulos: o que a empresa liga e desliga, em cartões por área. Cada cartão diz do que o módulo depende,
 * o que cai junto se ele for desligado e, desligado, o que falta ligar antes. A confirmação de desligar diz o que
 * acontece E o que continua (a primeira dúvida de quem clica). Desligar NUNCA apaga.
 *
 * Mostra só os módulos com gate nas 3 camadas: oferecer um interruptor antes disso apagaria a luz de um cômodo e
 * deixaria a do outro acesa (App do colaborador e Mapa da equipe entram quando o gate deles entrar).
 */
export function ModulosClient({ inicial, podeEditar }: { inicial: ModuloLinha[]; podeEditar: boolean }) {
  const router = useRouter();
  const [modulos, setModulos] = useState(inicial);
  const [salvando, setSalvando] = useState<string | null>(null);

  const naTela = useMemo(() => new Set(modulos.map((m) => m.id)), [modulos]);
  const desligadosNaTela = useMemo(() => new Set(modulos.filter((m) => !m.ativo).map((m) => m.id)), [modulos]);
  /** O que falta ligar antes (só o que está na tela e desligado: o resto vale como ligado) */
  const faltando = (m: ModuloLinha) => m.dependeDe.filter((d) => desligadosNaTela.has(d));

  async function alternar(m: ModuloLinha) {
    const ligar = !m.ativo;
    if (!ligar) {
      // Antes de desligar, perguntar ao servidor o que mais cai junto (dependências)
      const previa = await fetch("/api/configuracoes/modulos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modulo: m.id, ativo: false }),
      }).then((r) => r.json()).catch(() => ({ aviso: "" }));

      const sim = await confirmar({
        titulo: `Desligar ${m.nome}?`,
        mensagem: [
          `${m.nome} some do menu e as telas dele param de abrir para todo mundo da empresa.`,
          moduloCatalogo(m.id)?.aoDesligar,
          // o aviso da dependência já termina com "Nada é apagado"; sem ele, a frase vem sozinha
          previa?.aviso || "Nada é apagado: os dados ficam no lugar e voltam ao religar.",
        ].filter(Boolean).join(" "),
        confirmarTexto: "Desligar",
        perigo: true,
      });
      if (!sim) return;
    }

    setSalvando(m.id);
    try {
      const res = await fetch("/api/configuracoes/modulos", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modulo: m.id, ativo: ligar }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro || "Não foi possível mudar o módulo.", "erro"); return; }
      const novos: ModuloLinha[] = d.modulos;
      setModulos(novos);
      if (ligar) {
        // Religar não religa quem caiu junto: cada um volta quando alguém o ligar (o aviso diz quais)
        const ids = new Set(novos.map((x) => x.id));
        const continuam = dependentesNaTela(m.id, ids).filter((id) => novos.some((x) => x.id === id && !x.ativo));
        const verbo = continuam.length === 1 ? "continua desligado" : "continuam desligados";
        const resto = continuam.length ? ` ${lista(continuam)} ${verbo}: ligue se quiser.` : "";
        toast(`${m.nome} ligado.${resto}`);
      } else {
        toast(`${m.nome} desligado.${d.aviso ? " " + d.aviso : ""}`);
      }
      router.refresh(); // o menu é montado no servidor: a mudança aparece na hora
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setSalvando(null);
    }
  }

  const porArea = AREAS_DA_LOJA
    .map((a) => ({ ...a, modulos: modulos.filter((m) => (moduloCatalogo(m.id)?.categoria ?? "operacao") === a.id) }))
    .filter((a) => a.modulos.length > 0);

  return (
    <div className="space-y-6" data-lista-modulos>
      {porArea.map((area) => (
        <section key={area.id} data-area={area.id} aria-labelledby={`area-${area.id}`}>
          <h2 id={`area-${area.id}`} className="text-xs font-semibold text-ink-muted mb-2">{area.nome}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {area.modulos.map((m) => {
              const Icone = ICONES[m.icone] ?? Package;
              const falta = m.ativo ? [] : faltando(m);
              const levaJunto = dependentesNaTela(m.id, naTela);
              return (
                <div key={m.id} className="card p-4 flex flex-col gap-3" data-modulo={m.id} data-ativo={m.ativo ? "sim" : "nao"}>
                  <div className="flex items-start gap-3">
                    <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0",
                      m.ativo ? "bg-acento-claro text-acento" : "bg-surface-alt text-ink-subtle")}>
                      <Icone className="w-5 h-5" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-ink">{m.nome}</p>
                        <span className={cn("text-[11px] px-2", m.ativo ? "pill-ok" : "pill-previsto")} data-estado-modulo>
                          {m.ativo ? "Ligado" : "Desligado"}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">{m.descricao}</p>
                      {m.dependeDe.length > 0 && (
                        <p className="text-[11px] text-ink-subtle mt-1" data-depende-de>Depende de {lista(m.dependeDe)}</p>
                      )}
                      {levaJunto.length > 0 && (
                        <p className="text-[11px] text-ink-subtle mt-0.5" data-leva-junto>Desligar leva junto: {lista(levaJunto)}</p>
                      )}
                      {m.alteradoEm && (
                        <p className="text-[11px] text-ink-subtle mt-1" data-auditoria-modulo>
                          {m.ativo ? "Ligado" : "Desligado"} por {m.alteradoPor ?? "—"} em {formatarData(m.alteradoEm)}
                        </p>
                      )}
                    </div>
                  </div>
                  {podeEditar && (
                    <div className="flex items-center justify-end gap-2 flex-wrap">
                      {falta.length > 0 && (
                        <p className="text-[11px] text-ink-muted flex items-center gap-1 mr-auto" data-ligue-antes>
                          <Lock className="w-3 h-3" aria-hidden /> Ligue antes: {lista(falta)}
                        </p>
                      )}
                      <Button
                        variant={m.ativo ? "secondary" : "primary"}
                        onClick={() => alternar(m)}
                        loading={salvando === m.id}
                        disabled={falta.length > 0}
                        data-alternar-modulo={m.id}
                      >
                        {m.ativo ? <><PowerOff className="w-4 h-4" aria-hidden /> Desligar</> : <><Power className="w-4 h-4" aria-hidden /> Ligar</>}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="text-xs text-ink-muted" data-nota-modulos>
        O módulo desligado impede criar coisa nova nele — o que já existe continua guardado.
      </p>
    </div>
  );
}
