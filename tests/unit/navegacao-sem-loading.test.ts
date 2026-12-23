/**
 * 23/12: OS, Contratos e Financeiro também (OS perdia 1 clique em 10, e o esqueleto atrasava a abertura no celular,
 * docs/varredura/velocidade.md). Pelo menu, a linha de andamento avisa que a tela está vindo
 * (components/layout/link-menu.tsx).
 *
 * VO-07 (cobertura do operacional): no build de produção, parte dos cliques que só trocam parâmetros da URL não
 * fazia nada. Isso valia para o cabeçalho ordenável, os filtros, a página e o mês da Agenda. Medido na base de QA,
 * com 10 cliques no cabeçalho: Orçamentos perdia 9, Equipamentos 6, Clientes 4 e Estoque 7 de 8. Na navegação crua
 * por parâmetro, o Painel perdia 6 de 8 e a Agenda 3 de 8.
 *
 * Causa (Next 15.5, só em produção): ao trocar só a busca, o roteador reaproveita a página já carregada como entrada
 * "apelidada". Quando a rota tem `loading.tsx`, ele aplica só o estado de carregamento e busca a página depois, no
 * layout-router. Essa busca tardia às vezes não fecha a navegação: o estado do roteador anda, a tela fica pendurada
 * e o endereço não muda. Sem o `loading.tsx` da rota, a troca faz a busca normal (0 de 10 perdidos nas mesmas
 * medidas).
 *
 * As rotas abaixo leem a URL no servidor (ordem, filtros, página, mês, dia) e por isso não podem ter `loading.tsx`.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const DASH = path.resolve(__dirname, "../../app/(dashboard)");
// Obras (VO-31, varredura de 22/12): 10 de 10 cliques no cabeçalho perdidos no build da master, com o loading.tsx
const ROTAS = ["orcamentos", "clientes", "equipamentos", "estoque", "calendario", "dashboard", "projetos", "ordens", "contratos"];

describe("rotas que navegam por parâmetro da URL não têm loading.tsx (VO-07)", () => {
  for (const r of ROTAS) {
    it(`/${r}: lê a URL no servidor e não tem loading.tsx`, () => {
      expect(fs.readFileSync(path.join(DASH, r, "page.tsx"), "utf8")).toMatch(/searchParams/);
      expect(fs.existsSync(path.join(DASH, r, "loading.tsx")), `app/(dashboard)/${r}/loading.tsx`).toBe(false);
    });
  }
  it("/financeiro: nenhuma das telas dele tem loading.tsx (extrato, contas, conciliação, Faturar)", () => {
    const achados = (fs.readdirSync(path.join(DASH, "financeiro"), { recursive: true }) as string[]).filter((f) => path.basename(f) === "loading.tsx");
    expect(achados).toEqual([]);
  });
});
