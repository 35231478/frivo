// Gera lib/prisma/enums.ts: os enums do schema, iguais aos do Prisma, sem o resto do cliente do Prisma.
// Rodar depois de mudar um enum no schema (e do `prisma generate`): node scripts/gerar-enums-navegador.mjs
// O teste tests/unit/prisma-enums-navegador.test.ts falha enquanto o arquivo não bater com o Prisma.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { $Enums } = require("@prisma/client");
const linhas = [
  "/**",
  " * GERADO por scripts/gerar-enums-navegador.mjs a partir do Prisma. Não editar à mão.",
  " *",
  " * Os enums do schema, com os mesmos valores do `@prisma/client`, num arquivo que não puxa o resto do cliente do",
  " * Prisma. Código que roda no navegador importa daqui: importar um enum de \"@prisma/client\" levava para o celular o",
  " * arquivo gerado inteiro (todos os campos de todos os modelos, ~42 KB com gzip) já na tela de login.",
  " */",
  "",
];
for (const nome of Object.keys($Enums).sort()) {
  const valores = Object.keys($Enums[nome]);
  linhas.push(`export const ${nome} = {`);
  for (const v of valores) linhas.push(`  ${v}: ${JSON.stringify($Enums[nome][v])},`);
  linhas.push("} as const;");
  linhas.push(`export type ${nome} = (typeof ${nome})[keyof typeof ${nome}];`);
  linhas.push("");
}
const destino = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../lib/prisma/enums.ts");
writeFileSync(destino, linhas.join("\n"));
console.log(`${Object.keys($Enums).length} enums em ${destino}`);
