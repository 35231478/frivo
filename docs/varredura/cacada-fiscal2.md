# Caçada de defeitos: Fiscal e Relatórios, 2ª volta (22/12/2026)

Esta volta varreu NFS-e (emitir, consultar, lote), notas recebidas (busca, gerar conta, vincular, compra) e os relatórios do financeiro, inclusive o Exportar. Ficaram de fora a DRE, a DRE por centro e a visão de caixa, que estão com outra sessão, e o boleto Inter.

Os testes rodam em PostgreSQL real (`frivo_teste`), um teste por vez. Cada teste novo falha no master e passa neste ramo.

## Corrigidos

### FC-1. A busca automática das notas recebidas seguia com a empresa desativada ou o módulo NFS-e desligado
- **Reproduzir:**
  1. Ligue a busca das notas recebidas.
  2. Desative a empresa no painel de administração, ou desligue o módulo NFS-e na Loja de Módulos.
  3. Rode `/api/cron/notas-recebidas`.
- **Antes:**
  - A rotina chamava o PlugNotas com o certificado, gravava as notas e gerava conta a pagar sozinha.
  - Com o módulo desligado, a empresa não via a tela nem conseguia desligar a busca.
- **Correção:** a rotina só pega empresa ativa e pula quem está com o módulo Fiscal desligado.
  - O "Atualizar" manual com o módulo desligado já está no #1263, a caçada de relatórios.
  - É a mesma família do FI2-1, o agendador.
- **Teste:** `notas-recebidas-pg` › "caçada FC-1". No master, o PlugNotas era chamado.

### FC-2. Nota recebida cuja conta foi "excluída" ficava travada para sempre
- **Reproduzir:**
  1. Numa NFS-e recebida, clique em "Gerar conta a pagar".
  2. Em Contas a pagar, exclua a conta. O Excluir só cancela.
  3. Volte às Notas recebidas.
- **Antes:** a linha mostrava "CP-x (cancelada)", sem Gerar, sem Vincular e sem Desfazer. O `contaPagarId` ficava gravado, e as três ações recusavam ou não apareciam.
  - O comentário do código supunha que a conta era apagada de verdade.
  - O teste antigo apagava a conta direto no banco, por isso não pegava o caso.
- **Correção:**
  - A conta cancelada não vale como a conta da nota.
  - Gerar e Vincular soltam a ligação com a conta cancelada antes de seguir, dentro da mesma conferência.
  - A tela volta a oferecer Gerar e Vincular.
  - A conta cancelada continua como estava.
- **Teste:** `notas-recebidas-lancar-pg` › "caçada FC-2 e FC-3".

### FC-3. O filtro "Situação" e os números do topo não seguiam a etiqueta da linha
- **Reproduzir:**
  - **Conta "excluída" (cancelada):** a nota do FC-2 aparecia como "Importada automaticamente". Precisava de ação, mas não vinha no filtro "A informar".
  - **Conta ou compra apagada de verdade:** por exemplo, a nota de compra em rascunho. A etiqueta da linha virava "A informar" (`situacaoNaTela`), mas o filtro e os números do topo liam só a coluna `situacao`. A nota sumia de "A informar" e aparecia em "Importada" com a etiqueta "A informar".
- **Correção:** "A informar" passa a ser a situação gravada **ou** a nota sem ligação viva: sem compra e sem conta, ou com a conta cancelada. "Importada" e "Vinculada" exigem a ligação. A linha, o filtro e os números do topo usam a mesma regra.
- **Teste:** o mesmo da FC-2. No master, o filtro "A informar" não trazia a nota.
- **Prints (QA: NFS-e 4521 com a conta CP-QA-FC2 cancelada):**
  - `prints/cacada-fiscal2/{antes,depois}-filtro-a-informar-{1440,390}.png`
  - `prints/cacada-fiscal2/{antes,depois}-menu-da-nota-{1440,390}.png`
  - **Antes:** o filtro "A informar" vazio, e a nota em "Importada automaticamente · CP-QA-FC2 (cancelada)" com o menu só com Abrir e Baixar.
  - **Depois:** a nota em "A informar", com Gerar conta a pagar e Vincular a uma conta.

## Já em outro PR, ou passado a outra sessão
- **Exportar da Relação de contas com o módulo Financeiro desligado:** o #1353 (sessão "Permissões e separação entre empresas") troca a guarda por `exigirAlgumaPermissao`, que barra o módulo.
- **"Total do período" da central de notas soma bases diferentes:**
  - "Em aberto" soma o valor líquido da fatura, com desconto e produtos. "Emitidas" e "Em transmissão" somam só o serviço, antes do desconto.
  - Por isso o total muda quando a nota é emitida: de 900 para 1.000 com R$ 100 de desconto.
  - `central-server.ts` e `notas-central.tsx` estão em sete PRs abertos. Avisei a sessão do #1338 e do #1275.

## Registrados (não corrigidos aqui)
- **NFS-e recebida cancelada aceita Vincular:** só o menu da NF-e desabilita. Pode ser de propósito, para ligar o pagamento já feito.
- **Gerar compra e Vincular na mesma NF-e ao mesmo tempo:** a compra é criada antes de "pegar" a nota. No meio, pode ficar uma compra órfã.
- **Duas notas vinculadas à mesma conta ao mesmo tempo:** a conferência não tem trava nem índice único em `contaPagarId`.
- **A reconciliação das NFS-e (cron) não filtra empresa ativa:** é fato externo e caso raro.
- **Exportar dos relatórios financeiros não pede "Relatórios › Exportar":** só "Cumprimento de prazos" pede. É da família do D-08 e fica para decidir.
