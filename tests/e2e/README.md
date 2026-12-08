# Testes de ponta a ponta (Playwright)

Regressão do que a sessão de QA testou à mão (`docs/varredura/qa.md`). Rodam à parte, **não** no CI: precisam do sistema no ar e do banco de demonstração, e cada arquivo abre um navegador.

## Como rodar

1. Banco local com a demonstração (nunca produção; os testes recusam `DATABASE_URL` e `E2E_BASE_URL` que não sejam locais):

   ```bash
   DATABASE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npx prisma db push
   ```

   ```bash
   DATABASE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts scripts/vendas/seed-demo.ts
   ```

2. Sistema no ar em build de produção, na porta 3300:

   ```bash
   npm run build && PORT=3300 npx next start -p 3300
   ```

3. Os testes, em outro terminal:

   ```bash
   DATABASE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npm run e2e
   ```

Sem Playwright ou sem servidor, cada teste é pulado e diz por quê.

## Variáveis

| Variável | Padrão | Para quê |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:3300` | Onde o sistema está no ar. |
| `E2E_ADMIN` / `E2E_SENHA` | `marina@polarclima.exemplo` / `demo-prints-polar` | Administrador da demonstração. |
| `E2E_PLAYWRIGHT_DIR` | — | Pasta `node_modules` de um Playwright instalado fora do projeto. |
| `DATABASE_URL` | — | Banco local; usado para achar os dados da demonstração e desfazer o que o teste criou. |

## O que cada arquivo cobre

| Arquivo | Teste | Grava no banco? |
|---|---|---|
| `telas.test.mjs` | Lista de OS com "Tipo de OS" e sem rolagem horizontal em 390 px; menu ⋮ de contas a receber abre com "Informar recebimento"; QR público mostra o histórico da equipe só para quem é da empresa. | Não |
| `medicao-mes-ja-cobrado.test.mjs` | QA-32: "Gerar medições do mês" não cobra de novo o mês do contrato que já tem conta sem medição. Marcado `todo` enquanto o defeito está aberto; quando a correção entrar, tire o `todo`. | Sim, em 03/2029, e desfaz no fim |
