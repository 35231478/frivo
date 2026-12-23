# Caçada de defeitos — Relatórios: margem, notas recebidas e análise de pagamentos (22/12/2026)

Varredura do que entrou em margem por OS/obra, notas recebidas e análise de pagamentos e recebimentos. Base de QA
(`frivo_qa`, dados fictícios da Polar Climatização); nada rodou no banco de produção. Prints em
`prints/cacada-relatorios/` (antes = master 3362b930, depois = este PR), 1440 e 390.

## Corrigidos neste PR

### R-1. Margem: a fatura dividida entre OS perdia centavos
- **Reproduzir:** fatura de R$ 100,00 com 3 itens iguais, um por OS → Relatórios › Margem por OS, mês da fatura. Cada
  OS mostrava 33,33 e o Total 99,99. A conta a receber e a DRE mostravam 100,00.
- **Causa:** cada parte era arredondada sozinha.
- **Correção:** as partes saem em centavos que somam a conta (`reajustarValores`, a mesma regra das parcelas):
  33,34 + 33,33 + 33,33.
- **Teste:** `margem-pg` › "a fatura dividida entre OS fecha em centavos com a conta".
- **Prints:** `antes|depois-margem-por-os-{1440,390}.png`.

### R-2. Margem e custo real da obra: a despesa de campo paga pela empresa contava duas vezes
- **Reproduzir:** despesa de campo aprovada (paga pela empresa) numa OS de uma obra. Na conta a pagar que ela gera,
  Editar › Obra = a mesma obra → Margem por obra (ou Custo real da obra). Os 85,40 apareciam em "Despesas de campo"
  (pela OS) e de novo em "Terceiros" (pela conta).
- **Correção:** a conta da despesa de campo entra na regra das contas que não levam obra, junto com a conta da nota de
  compra, a do reembolso e a do colaborador. O campo Obra some do Editar, o servidor recusa gravar a obra e a margem e o
  custo real não somam a conta.
- **Testes:**
  - `margem-pg` › "a conta da despesa de campo paga pela empresa não leva obra";
  - `projetos-custo-real-ui` › aceitaObraNoEditar.
- **Prints:** `antes|depois-conta-despesa-campo-editar-{1440,390}.png`.

### R-3. Notas recebidas: uma nota com XML indisponível travava todas as buscas seguintes
- **Reproduzir:** o PlugNotas lista uma NFS-e recebida cujo XML não baixa (erro 4xx). O erro saía do laço e a busca
  parava sem avançar a data. A busca seguinte (rotina diária ou "Atualizar lista") batia na mesma nota, e nenhuma nota
  depois dela entrava nunca mais.
- **Correção:**
  - as outras notas entram;
  - a data da busca não avança, então a próxima tenta de novo a que faltou;
  - a tela mostra "1 nota não baixou (…). A próxima busca tenta de novo.";
  - se todas falham, é a busca (token, certificado) e o erro sai como antes.
- **Testes:** `notas-recebidas-pg`:
  - "o XML de UMA nota não vem…";
  - "todas as notas novas falham no download…".
- **Sem print:** a busca depende do PlugNotas, fora do alcance da base de QA. O teste usa o PlugNotas simulado.

### R-4. Notas recebidas: as rotas não pediam o módulo NFS-e
- **Reproduzir:** desligar o módulo NFS-e em Configurações › Módulos e chamar `POST /api/fiscal/recebidas/atualizar`
  (ou `/ativar`). A tela já não abria, mas a rota chamava o PlugNotas.
- **Correção:** com o módulo desligado, as duas rotas respondem 403. O arquivo de uma nota que já entrou continua
  baixando, porque é leitura do que já existe.
- **Teste:** `notas-recebidas-pg` › "módulo NFS-e desligado…".

### R-5. Análise de pagamentos: o banco digitado parecia uma conta
- **Reproduzir:** pagamento antigo sem conta financeira, com o banco digitado ("Itaú") → Relatórios › Baixas › Pagamentos.
  A linha mostrava "Itaú", mas o resumo Por conta e o filtro a colocavam em "Sem conta informada". Não havia linha
  "Itaú" no resumo.
- **Correção:** a linha mostra "Sem conta informada (Itaú)".
- **Teste:** `baixas-pg` › "pagamentos: … o banco digitado do pagamento antigo".
- **Prints:** `antes|depois-baixas-banco-digitado-{1440,390}.png`.

## Avisados a outras sessões (não mexi)
- **DRE por centro de custo** (com a sessão da Paridade financeira, ligada ao D-11):
  - o Total não bate com a DRE quando o rateio cruza seções;
  - o filtro de centro ignora o rateio.
- **Fatura do cartão:** o pagamento feito com atraso vai para a fatura seguinte (sessão da Paridade financeira).
- **Régua de cobrança e inadimplentes** (sessão Contas a pagar):
  - o lembrete do dia do vencimento muda a parcela para "Em andamento";
  - o contador vê "Enviar lembrete";
  - os cartões de faixa ignoram a aba;
  - o envio que fica em ENVIANDO nunca é retomado;
  - o duplo clique grava 2 eventos.
