import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Componentes .tsx renderizados nos testes (react-dom/server) usam o JSX automático do Next
  esbuild: { jsx: "automatic" },
  // next/font/local só existe na compilação do Next (em tempo de execução lança): nos testes, o substituto devolve a
  // mesma forma (className/style/variable). Usado pela letra de rubrica do "Executado por" (components/relatorio)
  resolve: { alias: { "@": path.resolve(__dirname), "next/font/local": path.resolve(__dirname, "tests/unit/helpers/next-font-local.ts") } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    // O `prisma db push` de cada teste com Postgres vira o mesmo SQL, gerado uma vez por rodada e aplicado pelo psql
    // (3 a 4 s → ~1 s por arquivo). Mesmo schema: conferido em tests/unit/schema-rapido-pg.test.ts.
    globalSetup: ["tests/unit/helpers/schema-rapido-global.ts"],
    setupFiles: ["tests/unit/helpers/schema-rapido-setup.ts"],
    // Muitos testes importam a tela (ou a página) a frio dentro do próprio teste: a árvore de componentes cresceu e,
    // num shard carregado do CI, só esse import passa dos 5 s padrão (tela do técnico, cadastro por foto). O prazo
    // maior é para o import, não para a regra: um teste travado ainda cai, em 30 s.
    testTimeout: 30_000,
    // Os testes com PostgreSQL real criam o próprio schema no beforeAll (`prisma db push`). Num shard carregado do CI
    // isso passa dos 10 s padrão do gancho e o arquivo inteiro cai sem testar nada (erro-campo-cliente-pg, 18/12).
    hookTimeout: 120_000,
    // next-auth importa "next/server" sem extensão (ESM): processado pelo Vite, resolve normal.
    // Necessário para testar o Auth.js real (tests/unit/sessao-ativa.test.ts).
    server: { deps: { inline: ["next-auth"] } },
  },
});
