"use client";

import { useEffect, useRef } from "react";
import { CadastroPadrao, GrupoDuasColunas, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { ModelosTiposOs } from "@/components/cadastros/modelos-tipos-os";
import { GRUPO_APP_TIPO_OS } from "@/lib/cadastros/registro";
import { sugestaoPorNome } from "@/lib/os/perfil-tipo-os";
import { pedeOrcamento, textoPedeOrcamento } from "@/lib/orcamentos/pendencia";

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Leva de campo 05/12 (T2, item 13): o que o app do técnico mostra neste tipo (abas do equipamento, aba Materiais e o
 * checklist geral). No tipo NOVO, o nome sugere (vistoria, higienização, preventiva…) enquanto ninguém mexeu nestes
 * campos; é só sugestão: quem salva decide. No tipo que já existe, vale o que está gravado.
 */
export function SecaoAppTipoOs(props: GrupoFormProps) {
  const { item, valores, mudar } = props;
  const mexeu = useRef(false);
  const nome = valores.nome ?? "";
  useEffect(() => {
    if (item || mexeu.current || !nome.trim()) return;
    const s = sugestaoPorNome(nome);
    mudar("etapasEquipamento", s.etapasEquipamento);
    mudar("abaMateriais", String(s.abaMateriais));
    mudar("checklistGeral", String(s.checklistGeral));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nome, item]);
  return <div data-secao-app-tipo-os><GrupoDuasColunas {...props} mudar={(k, v) => { mexeu.current = true; mudar(k, v); }} /></div>;
}

const GRUPOS = { [GRUPO_APP_TIPO_OS]: SecaoAppTipoOs };

/**
 * Tipos de OS no padrão: abas Ativos / Inativos / Todos, busca, Novo / Editar / Inativar conforme a
 * permissão, impacto antes de inativar e cartões no celular (antes era uma tabela própria, sem nada disso).
 */
export function TiposOsTela({ titulo }: { titulo?: string } = {}) {
  return (
    <CadastroPadrao
      entidade="tipos-os" titulo={titulo}
      grupos={GRUPOS}
      aviso={(recarregar) => <ModelosTiposOs onCriados={recarregar} />}
      ajuda="Os tipos de serviço que a empresa executa. Cada atividade de uma OS tem um tipo: ele define a cor na agenda, os formulários, se a conclusão exige equipamento, se pede orçamento ao concluir, o prazo padrão da OS (opcional) e as abas do app do colaborador. Inativar um tipo o retira das novas escolhas; as OS já lançadas não mudam."
      celula={(col, t) => {
        if (col === "descricao") return t.descricao || "—";
        if (col === "exigeEquipamento") return t.exigeEquipamento === false
          ? <span data-exige-equipamento="nao" className="text-xs font-semibold text-atencao-texto bg-atencao-claro border border-atencao/20 px-2 py-0.5 rounded-full whitespace-nowrap">Não exige</span>
          : <span data-exige-equipamento="sim" className="text-xs font-medium text-ink-muted whitespace-nowrap">Exige para concluir</span>;
        // R5: "Ao concluir, pedir orçamento" (só "Sim" pede; sem escolha = Não)
        if (col === "pedirOrcamento") {
          const tipo = { pedirOrcamento: t.pedirOrcamento as boolean | null };
          const pede = pedeOrcamento(tipo);
          return (
            <span data-pede-orcamento={pede ? "sim" : "nao"} className={pede ? "text-xs font-semibold text-acento whitespace-nowrap" : "text-xs text-ink-muted whitespace-nowrap"}>
              {textoPedeOrcamento(tipo)}
            </span>
          );
        }
        if (col === "prazoExecucaoDias") return t.prazoExecucaoDias == null
          ? "—"
          : <span data-prazo-padrao={t.prazoExecucaoDias} className="whitespace-nowrap tabular-nums">{t.prazoExecucaoDias === 0 ? "No dia agendado" : pl(t.prazoExecucaoDias, "dia", "dias")}</span>;
        if (col === "uso") return t._count?.atividades ? pl(t._count.atividades, "atividade", "atividades") : "—";
        return undefined;
      }}
    />
  );
}
