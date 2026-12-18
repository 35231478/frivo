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
| `telas.test.mjs` | Lista de OS com "Tipo de OS" e sem rolagem horizontal em 390 px; menu ⋮ de contas a receber abre com "Informar recebimento"; QR público mostra o histórico da equipe só para quem é da empresa. QA-63 (corrigido): em 390 px, "Confirmar recebimento" e "Cancelar" ficam à vista sem rolar. QA-51 (corrigido): ligar "Repetir esta conta" mantém o vencimento digitado e o dia do mês sai dele. QA-20 (corrigido): o seletor de cliente do orçamento é combobox, com busca rotulada, opções e teclado (↓ Enter), e devolve o foco ao botão. | Não |
| `medicao-mes-ja-cobrado.test.mjs` | QA-32 (corrigido): "Gerar medições do mês" não cobra de novo o mês do contrato que já tem conta sem medição, nos dois casos (recebida direto da previsão; lançada à mão, a receber). QA-49 (corrigido no #531): medição adicional do contrato, aprovada num mês que já tem conta, ganha a sua conta a receber. QA-50 (corrigido no #531): Mensal fixo de um mês já cobrado é recusado com 409 ("já foi cobrada"); a Adicional do mesmo mês passa. | Sim, em 03, 04, 05 e 06/2029, e desfaz no fim |
| `impressao.test.mjs` | QA-58 (`todo` enquanto aberto): a folha de 30 etiquetas de QR Code impressa em A4 sai inteira (pelo menos 3 folhas) e sem o menu inferior do celular. | Não |
| `csp.test.mjs` | SEG-16: a CSP em Report-Only não teria bloqueado nada no app (painel, OS, upload de anexo, folha de impressão, relatório e PDF da atividade, mapa), no app do colaborador (`E2E_TECNICO`, padrão `rafael@polarclima.exemplo`) e no portal; a escuta pega um aviso de verdade; `/api/csp-relatorio` responde 204 sem login. Rodar antes de a CSP passar a valer. | Sim: um contato do portal e um anexo, e desfaz no fim |
