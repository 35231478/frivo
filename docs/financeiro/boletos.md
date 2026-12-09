# Boletos para o go-live: levantamento

Situação em 08/12/2026, sobre a master `b26694c5`. Este documento é só levantamento: nenhum código foi mudado, nenhum boleto foi emitido e nenhuma credencial foi usada.

Legenda usada nas tabelas:

- **Funciona**: o caminho está ligado de ponta a ponta no código.
- **Em parte**: existe, mas falta uma peça que o cliente ou a empresa vai notar.
- **Não existe**: não há código para isso.

Nenhum passo foi testado contra o Inter de verdade, nem no sandbox. Os testes do projeto simulam o Inter (`vi.mock("@/lib/inter-api")`), e o cliente HTTP do Inter (`lib/inter-api.ts`) não tem nenhum teste. Por isso "funciona" quer dizer "ligado e coberto com o banco simulado". O primeiro passo da publicação é um ensaio no sandbox do Inter (seção 5).

---

## 1. O caminho do Inter está ligado de verdade?

### Resumo

| # | Passo | Situação |
|---|-------|----------|
| 1 | Configurar (certificado e chaves, por empresa, guardados com segurança) | Funciona |
| 2 | Emitir pela conta a receber | Funciona |
| 3 | Emitir pela medição (fatura) | Em parte: só pela conta a receber da fatura |
| 4 | Emitir pela rotina mensal do contrato | Funciona |
| 5 | Boleto com Pix (Bolecode) | Não existe no sistema |
| 6 | PDF | Em parte: baixa na hora, não fica guardado |
| 7 | Enviar ao cliente por e-mail e WhatsApp | Em parte: o e-mail sai sem link e sem PDF |
| 8 | Aparecer no portal do cliente | Em parte: só "copiar código" |
| 9 | Baixa automática pelo webhook | Funciona |
| 10 | Se o webhook falhar: sincronização | Em parte: só por botão, sem rotina |
| 11 | Cancelar | Funciona |
| 12 | Alterar vencimento | Não existe |
| 13 | Segunda via | Em parte |
| 14 | Juros e multa | Em parte: fixos na rotina, sem padrão por empresa |
| 15 | Boleto de conta parcelada | Funciona (um boleto por parcela) |
| 16 | Aviso de certificado perto de vencer | Não existe |
| 17 | Ver a situação do boleto | Em parte |

### 1.1 Configurar — funciona

- A tela fica em Configurações › Financeiro › "Banco Inter" (`lib/navegacao/configuracoes.ts:157`, `components/config/inter-config-client.tsx`).
- Campos da tela:
  - ativo;
  - Sandbox ou Produção;
  - conta corrente;
  - Client ID;
  - Client Secret;
  - arquivos `.crt` e `.key`.
- **Por empresa:** sim. `IntegracaoInter.empresaId` é único (`prisma/schema.prisma:990`), então é uma conta Inter por empresa.
- **Guardado com segurança:** sim.
  - O Client Secret, o certificado e a chave são cifrados com AES-256-GCM antes de gravar (`lib/crypto.ts`, `app/api/integracoes/inter/route.ts:66-68`).
  - A tela nunca recebe o segredo de volta: o GET devolve mascarado.
  - A chave de cifra é `ENCRYPTION_KEY` (ou deriva de `NEXTAUTH_SECRET`). Ela precisa estar definida em produção e não pode mudar depois, senão as credenciais gravadas deixam de abrir.
- **Botões:** "Testar conexão" e "Gerar URL do webhook".
- **Permissões:** ver pede `configuracoes.visualizar`; salvar pede `configuracoes.gerenciar`.

Falhas encontradas:

- **Teste de conexão enganoso.** O token do Inter fica guardado em memória por cerca de 1 hora por empresa (`lib/inter-api.ts:89-109`), e salvar credenciais novas ou trocar Sandbox/Produção não limpa esse token. Logo depois de trocar o certificado, "Testar conexão" pode dizer OK usando o token antigo.
- **Campo sem uso.** `IntegracaoInter.pixChave` existe no banco, mas a tela não mostra e nada lê.

### 1.2 Emitir pela conta a receber — funciona

- O botão é "Emitir boleto", no menu da linha (`components/financeiro/conta-receber-acoes.tsx:153`).
- O formulário pede vencimento, desconto, multa, juros e mensagem.
- Com o Inter desligado, o botão leva para a configuração.
- `emitirBoletoDaConta` (`lib/financeiro/boleto-server.ts:45`):
  1. trava a conta;
  2. emite pelo saldo;
  3. grava código da solicitação, nosso número, linha digitável e código de barras;
  4. registra o evento;
  5. manda o e-mail.

Falhas encontradas:

- **Boleto órfão.** A chamada ao Inter acontece dentro da transação do banco. Se a gravação falhar depois de o Inter emitir, o Inter fica com um boleto que o sistema não conhece, e nada desfaz isso.
- **Linha digitável pode ficar vazia.** A emissão da Cobrança v3 é assíncrona (fonte de terceiro, ver seção 3.2), e o sistema consulta os dados logo em seguida, ignorando erro (`lib/inter-api.ts:189-196`). Se o boleto ainda não estiver pronto, a conta fica sem linha digitável, e nem o webhook nem a sincronização preenchem depois.
- **Endereço inventado.** Faltando endereço do cliente, o sistema manda CEP `00000000`, "Não informado" e UF `SP` (`lib/inter-api.ts:164-169`). O Inter pode recusar, ou o boleto sai com endereço falso.

### 1.3 Emitir pela medição — em parte

- Na fatura (medição), o botão "Registrar boleto gerado" (`components/medicao/medicao-acoes.tsx:217`) **não emite no Inter**. Ele só guarda um link e um código digitados à mão.
- O boleto real da fatura sai pela conta a receber que a fatura gera (1.2) ou pela rotina do contrato (1.4).
- **Falta:** um "Emitir boleto" na própria fatura, que chame a mesma emissão da conta a receber.

### 1.4 Emitir pela rotina mensal do contrato — funciona

- Fica ligado pela opção "Emitir e enviar o boleto sozinho" do contrato (`Contrato.emitirBoletoAuto`).
- O cron `/api/cron/faturar-contratos` roda todo dia às 11:23 UTC (`vercel.json`).
- A etapa de boleto (`lib/faturamento/rotina-contratos-server.ts:218`):
  - espera a NF;
  - emite as cobranças em aberto;
  - com o Inter desligado, abre pendência;
  - repete os e-mails que falharam.
- A rotina só roda para empresas com os módulos financeiro e contratos ligados.
- **Falha encontrada:** multa 2% e juros 1% ao mês são fixos aqui (`boleto-server.ts:68-69`). Veja 1.14.

### 1.5 Boleto com Pix (Bolecode) — não existe no sistema

- O sistema não lê nem guarda Pix copia e cola ou QR Code do Inter: só nosso número, linha digitável e código de barras (`lib/inter-api.ts:193-195`).
- Não há coluna no banco para o Pix.
- **Pelo lado do Inter:** o changelog oficial da Cobrança v3 diz que o campo `formasRecebimento` define se a cobrança aceita boleto, Pix ou os dois. O sistema não manda esse campo.
- **Não confirmado:** se, sem esse campo, a cobrança já sai com Pix. Se sair, o PDF do Inter provavelmente traz o QR Code, mas o sistema não mostra o Pix em lugar nenhum.

### 1.6 PDF — em parte

- **Baixar funciona:** o sistema busca o PDF no Inter na hora (`GET /cobranca/v3/cobrancas/{id}/pdf`, rota `app/api/contas-receber/[id]/boleto/pdf/route.ts`).
- Há botão de PDF no menu da linha, na janela do boleto e na ficha da conta.
- O PDF abre com `window.open` de um endereço `data:`, e alguns navegadores bloqueiam isso. Não verificado.
- **O PDF não fica guardado:** a coluna `boletoPdfUrl` existe, mas nada grava nela. Isso é a causa dos itens 1.7 e 1.8.

### 1.7 Enviar ao cliente — em parte

- **E-mail automático:** sai depois de toda emissão se a empresa ligou "boleto emitido" nas configurações de e-mail (o padrão é desligado) e o cliente aceita receber boletos (`lib/email.ts:262`).
  - O modelo tem o botão "Baixar boleto", mas o link vem de `boletoPdfUrl ?? boletoUrl`, que ficam sempre vazios no boleto do Inter.
  - **O cliente recebe um e-mail sem link, sem linha digitável e sem PDF anexo.**
  - O lembrete de vencimento (`lib/email.ts:287`) tem o mesmo problema.
  - A biblioteca de e-mail já aceita anexo.
- **WhatsApp e e-mail manuais:** na janela do boleto, abrem o WhatsApp (`wa.me`) ou o programa de e-mail com a linha digitável no texto. Funciona, mas não leva o PDF nem link.
- **Não existe** envio automático de boleto pelo WhatsApp.

### 1.8 Portal do cliente — em parte

- A página Financeiro do portal mostra as contas em aberto com "Copiar código" (a linha digitável).
- **Não tem "Baixar boleto"** para boleto do Inter, porque não há link guardado (1.6) e o portal não tem rota que busque o PDF no Inter.
- **Erro:** o portal não olha a situação do boleto, e cancelar não apaga a linha digitável (`app/api/contas-receber/[id]/boleto/route.ts:51`). Um boleto **cancelado ou vencido continua sendo oferecido** ao cliente, que pode pagar um código que não vale mais.

### 1.9 Baixa automática pelo webhook — funciona

- **Cadastro do webhook:** "Gerar URL do webhook" cria um segredo, monta `NEXTAUTH_URL/api/webhooks/inter?token=...` e cadastra no Inter.
- **Segurança:**
  - o aviso só é aceito com o segredo da URL;
  - o sistema **não confia no conteúdo**: confirma a situação consultando o Inter antes de dar baixa (`app/api/webhooks/inter/route.ts:21-29, 61-64`);
  - não há verificação do certificado do Inter na chamada.
- **Idempotência:** conta já recebida ou cancelada é pulada, e a baixa trava a conta. Repetir o aviso não paga duas vezes.
- **O que muda na baixa:**
  - pago: registra o recebimento, quita a conta e, se for o caso, a fatura;
  - cancelado ou expirado no Inter: marca o boleto como cancelado ou vencido.

Falhas encontradas:

- **Valor errado na baixa.** O valor baixado é sempre o saldo da conta, não o que o Inter recebeu de fato. Com juros, multa ou desconto, a diferença some.
- **Recebimento sem conta bancária.** O recebimento não grava a conta bancária.
- **Cliente sem confirmação.** A confirmação de pagamento por e-mail não sai na baixa automática, só na manual.

### 1.10 Se o webhook falhar — em parte

- Existe a sincronização: o botão "Sincronizar boletos" em Contas a receber, que só aparece com o Inter ativo (`app/api/inter/sincronizar/route.ts`). Ela consulta até 200 boletos emitidos e dá baixa nos pagos.
- **Não há rotina automática:** não está no `vercel.json`. Se o webhook cair e ninguém apertar o botão, o boleto pago fica em aberto e o cliente pode ser cobrado de novo.
- A sincronização grava a **data de hoje** como data do pagamento, e não a data em que o cliente pagou.
- A sincronização pega no máximo 200 boletos, sem ordem. Com mais de 200 em aberto, alguns nunca são vistos.
- **Pelo lado do Inter:** o changelog oficial cita `POST /webhook/callbacks/retry`, para pedir o reenvio dos avisos em lote. Não é usado.

### 1.11 Cancelar — funciona

- O botão "Cancelar boleto" fica na janela do boleto e pede confirmação. Boleto pago não cancela.
- O sistema chama o Inter e marca o boleto como cancelado.
- **A conferir no sandbox:** o sistema chama `POST .../cobrancas/{id}/cancelamento` (`lib/inter-api.ts:216`), e o changelog oficial de 18/05/2026 (trecho lido por busca) fala em `.../cancelar`. Se o caminho mudou, o cancelamento passa a falhar com erro do Inter.
- **Falha encontrada:** a linha digitável continua na conta (veja 1.8).

### 1.12 Alterar vencimento — não existe

- Com boleto emitido, valor e vencimento ficam travados ("Boleto emitido: cancele o boleto para mudar", `lib/financeiro/conta-receber-gestao.ts:117`). O único caminho é cancelar e emitir de novo.
- **Pelo lado do Inter:** o changelog oficial cita `PATCH /cobrancas/{codigoSolicitacao}`, que altera valor e vencimento sem cancelar.

### 1.13 Segunda via — em parte

- O PDF pode ser baixado de novo a qualquer hora (1.6), e a linha digitável aparece na janela e na ficha.
- Depois de cancelado ou vencido, "Emitir boleto" volta ao menu e emite outro.
- **O novo boleto sobrescreve o anterior:** o código do boleto antigo não fica guardado em lugar nenhum, nem no histórico.
- **Não existe** um "Reemitir" de um clique, que cancele o antigo e emita outro com novo vencimento.

### 1.14 Juros e multa — em parte

- **Na emissão manual:** a pessoa escolhe no formulário, com o padrão de multa 2% e juros 1% ao mês.
- **Na rotina do contrato:** sempre 2% e 1%.
- **Não há padrão por empresa** em Configurações.
- O desconto é só valor fixo até o vencimento.

### 1.15 Conta parcelada — funciona

- A conta "mãe" recusa o boleto ("Conta parcelada: emita o boleto em cada parcela"), e cada parcela emite o seu.
- A rotina do contrato percorre as parcelas.
- **Falta:** "Emitir boleto de todas as parcelas" de uma vez.

### 1.16 Aviso de certificado perto de vencer — não existe

- O certificado do Inter vale 1 ano (ajuda oficial do Inter). O sistema não lê a validade do `.crt`, não guarda a data e não avisa.
- Quando vencer, a emissão, o cancelamento, o PDF e a sincronização param de uma vez, e o webhook também deixa de ser confirmado.
- A NFS-e já faz isso com o certificado A1 (`lib/nfse/regras.ts:253`, `lib/nfse/emitente-server.ts`): o mesmo padrão serve aqui.

### 1.17 Ver a situação do boleto — em parte

- A ficha da conta mostra "Boleto Banco Inter · Emitido/Pago/Cancelado/Vencido · vence …".
- A lista de contas a receber só mostra um ícone quando o boleto está emitido. Pago, cancelado e vencido não aparecem.
- Nada marca o boleto como vencido pela data: só o aviso de "expirado" do Inter faz isso.

### Botões que faltam

| Onde | Botão | Para quê |
|------|-------|----------|
| Fatura (medição) | Emitir boleto | Emitir no banco sem ir até a conta a receber |
| Conta a receber | Alterar vencimento | Usar o `PATCH` do Inter em vez de cancelar e emitir de novo |
| Conta a receber | Reemitir | Cancelar e emitir outro com novo vencimento num passo só, guardando o antigo no histórico |
| Conta a receber | Ver situação no banco | Consultar só este boleto no Inter, sem a sincronização geral |
| Conta a receber | Enviar boleto ao cliente | Mandar o e-mail de novo, com PDF anexo |
| Conta parcelada | Emitir boletos das parcelas | Emitir todos de uma vez |
| Lista de contas | Coluna ou filtro de situação do boleto | Ver emitidos, pagos, cancelados e vencidos |
| Portal do cliente | Baixar boleto (PDF) | Hoje só copia o código |
| Configurações › Banco Inter | Validade do certificado e aviso | Avisar 30 dias antes de vencer |
| Configurações › Banco Inter | Juros, multa e instruções padrão | Usados pela emissão manual e pela rotina |

### O que corrigir antes do primeiro boleto real

Em ordem de risco para o go-live:

1. **E-mail sem link e portal sem PDF.** O cliente recebe um e-mail vazio. Anexar o PDF ao e-mail e dar ao portal uma rota que entregue o PDF.
2. **Portal oferece boleto cancelado ou vencido.** Filtrar pela situação e limpar o código ao cancelar.
3. **Sem rotina de sincronização.** Pôr a sincronização no cron diário, com paginação e com a data real do pagamento.
4. **Linha digitável vazia** quando o Inter ainda não terminou a emissão. Preencher depois, na consulta seguinte.
5. **Valor recebido.** Dar baixa pelo valor que o Inter informa, com juros e multa, e gravar a conta bancária.
6. **Ensaio no sandbox** de emitir, PDF, cancelar e webhook, incluindo conferir o caminho de cancelamento (1.11).
7. **Aviso de certificado** (1.16). Pode vir logo depois, porque o certificado novo vale 1 ano.

---

## 2. O código está preso ao Inter?

**Sim, bastante.** Não há nenhuma camada de "banco". O Inter aparece direto em:

- **Banco de dados:**
  - `IntegracaoInter`, ligada à empresa (uma por empresa), não à conta bancária;
  - `enum AmbienteInter`;
  - `ContaReceber.boletoId`, que guarda o `codigoSolicitacao` do Inter.
- **Cliente HTTP:** `lib/inter-api.ts`, com os endereços, os escopos e o cabeçalho `x-conta-corrente` do Inter.
- **Regras:**
  - `lib/financeiro/boleto-server.ts`, que importa `inter-api` direto;
  - a baixa em `lib/financeiro/parcelas-server.ts` ("Boleto pago no Banco Inter");
  - a rotina do contrato.
- **Rotas:**
  - `app/api/integracoes/inter`;
  - `app/api/inter/sincronizar`;
  - `app/api/webhooks/inter`;
  - as rotas de boleto e PDF da conta a receber.
- **Telas:** "Emitir boleto — Banco Inter", "Boleto Banco Inter", a tela de configuração e o contrato.

**A boa notícia:** o resto do fluxo não depende do Inter e serve para qualquer banco:

- as regras de quando pode emitir (`motivoSemBoleto`);
- a trava da conta;
- a baixa (`registrarRecebimento`);
- a rotina do contrato;
- o e-mail;
- o portal;
- a situação do boleto (`BoletoStatus`).

Além disso, a conta a receber **já tem** `contaBancariaId`, e o formulário de cobrança já deixa escolher a conta bancária (`components/financeiro/cobranca-form.tsx`). Ligar outro banco não exige reescrever o fluxo, só tirar o Inter do meio dele.

### Proposta: integração por conta bancária

**Modelo** (só aditivo; os nomes são sugestão):

- `ContaBancaria` ganha:
  - `bancoCodigo` (código Febraban: `077` Inter, `341` Itaú, `001` BB...);
  - `padraoBoleto` (booleano, no máximo uma por empresa).
- Tabela nova `integracoes_bancarias`, uma por conta bancária:
  - `empresa_id`;
  - `conta_bancaria_id` (única);
  - `banco` (`INTER`, `ITAU`...);
  - `ambiente`;
  - `ativo`;
  - `client_id`;
  - segredo, certificado e chave **cifrados** como hoje;
  - `certificado_valido_ate`;
  - `webhook_segredo`;
  - `config` (JSON com o que for do banco: carteira, convênio, chave Pix);
  - multa, juros e instruções padrão.
- `ContaReceber` ganha:
  - `boletoIntegracaoId`, que diz por qual integração o boleto saiu;
  - `boletoPixCopiaECola`.
  - O `boletoId` continua guardando o identificador do banco.
- Tabela nova `boletos_historico`, só aditiva, com os boletos anteriores da conta (código, situação, datas). Resolve a sobrescrita de 1.13.

**Código:**

- Uma interface `ProvedorBoleto` em `lib/boletos/`, com:
  - `emitir`;
  - `consultar`;
  - `cancelar`;
  - `alterarVencimento`;
  - `pdf`;
  - `configurarWebhook`;
  - `lerAviso` (traduz o aviso do banco para pago/cancelado/vencido).
- `lib/inter-api.ts` vira o provedor `inter`, e o Itaú vira o provedor `itau`.
- `emitirBoletoDaConta` escolhe a integração e chama o provedor:
  - pela conta bancária da conta a receber;
  - sem conta escolhida, pela conta padrão da empresa;
  - sem nenhuma das duas, a mensagem atual de "configure o banco".
- Cancelar, PDF, alterar e consultar usam sempre a integração gravada no boleto (`boletoIntegracaoId`), e não a escolhida hoje. Assim, trocar o banco padrão não quebra boletos já emitidos.
- Webhook em `/api/webhooks/boletos/[integracaoId]?token=...`. A rota atual do Inter continua aceitando os webhooks já cadastrados.
- A sincronização e o aviso de certificado passam a percorrer as integrações ativas de todas as empresas.

**Telas:**

- Configurações › Financeiro › "Contas bancárias e boletos": cada conta mostra o banco e um "Configurar boleto", que abre o formulário daquele banco. Uma das contas é marcada como padrão para boletos.
- Na emissão, o seletor de conta vem com a padrão.
- Os textos dizem o nome do banco da integração, e não "Banco Inter" fixo.

**Migração do que já existe:**

- Um arquivo de UPDATE separado cria, para cada empresa com `IntegracaoInter`:
  - uma conta bancária "Inter" (ou usa a que já tem banco Inter);
  - a integração ligada a ela.
- O mesmo arquivo preenche `boletoIntegracaoId` nos boletos emitidos.
- `IntegracaoInter` fica no banco até a troca terminar.

**Esforço:**

| Parte | Estimativa |
|-------|------------|
| Separar o Inter atrás da interface, sem mudar comportamento | 2 a 3 PRs |
| Integração por conta bancária, com tela e migração | 2 PRs |

Isso vem antes do Itaú e não precisa parar as correções da seção 1.

---

## 3. O que o Itaú exige

**Limite da pesquisa:** o ambiente deste trabalho bloqueia a leitura direta de `devportal.itau.com.br`, `itau.com.br` e `developers.inter.co`. Tudo abaixo veio de busca, que devolve trechos das páginas, e nenhuma página oficial foi lida inteira. Todas as fontes foram consultadas em 08/12/2026.

Marcas usadas:

- **[oficial]**: o trecho veio do site do banco.
- **[terceiro]**: o dado só apareceu em ERP, fórum ou integrador.
- **[não confirmado]**: o dado não foi achado.

Antes de contratar ou programar, alguém com acesso ao portal precisa conferir.

### 3.1 Itaú

| Tema | O que foi achado | Fonte |
|------|------------------|-------|
| API de cobrança | Duas famílias com credenciais separadas: "Cash Management", para boleto, consulta, instruções e baixa; e "Bolecode", para boleto com QR Code Pix. As credenciais de cobrança são pedidas ao ponto focal ou API Owner do Itaú, e as do Bolecode ao time OfficerCash. | [oficial] [certificado dinâmico, demais produtos](https://devportal.itau.com.br/certificado-dinamico-demais-produtos), [autenticação](https://devportal.itau.com.br/autenticacao-documentacao); [terceiro] [CIGAM](https://www.cigam.com.br/wiki/index.php/GF_-_Como_Fazer_-_Open_Banking_para_Banco_Ita%C3%BA) |
| Endpoints | `cash_management/v2/boletos`, baixa por `PATCH boletos/{id}/baixa`. O Bolecode migrou para `recebimentos-pix/v1` (`boletos-pix`). A versão vigente fica na área logada. | [terceiro] [fórum Casa do Desenvolvedor](https://forum.casadodesenvolvedor.com.br/topic/44779-resolvido-api-ita%C3%BA-pix-403-authentication-failed/page/2/), [Projeto ACBr](https://www.projetoacbr.com.br/forum/topic/92306-aten%C3%A7%C3%A3o-descontinua%C3%A7%C3%A3o-do-endpoint-atual-da-api-bolecode-bolecode-pix-do-ita%C3%BA-nova-api-de-boleto-hibrido-dispon%C3%ADvel-para-testes/); versão atual [não confirmado] |
| Troca de domínios em 2026 | `secure.api.itau` passa a `secure.gateway.api.itau`, e `api.itau.com.br` passa a `api.gateway.itau.com.br`, com novas faixas de IP. O certificado da empresa não precisa ser trocado por causa disso. | [oficial] [certificados e expiração 2026](https://devportal.itau.com.br/certificados-apis-expiracao-2026) |
| Bolecode | Exige chave Pix cadastrada e cobrança contratada. | [oficial] [Itaú Bolecode](https://www.itau.com.br/empresas/pix/bolecode) |
| Carteira | Carteira 109 para o Bolecode por API; as carteiras 109, 112 e 157 aparecem em integradores. | [terceiro] [Omie](https://ajuda.omie.com.br/pt-BR/articles/7225464-configurando-a-integracao-com-o-itau-bolecode-via-api), [Boleto Simples](https://api.boletosimples.com.br/bank_contracts/itau/); carteira exigida [não confirmado] |
| Chave Pix | Se precisa estar na mesma conta da cobrança. | [não confirmado] |
| Autenticação | OAuth2 `client_credentials` sobre mTLS, com o token emitido pelo STS do Itaú. **O token vale 300 segundos** (no Inter, 60 minutos). | [oficial] [autenticação](https://devportal.itau.com.br/autenticacao-documentacao) |
| Certificado | "Certificado dinâmico": o Itaú manda client_id e um token temporário por e-mail; a empresa gera um CSR e envia ao STS; a resposta traz o certificado assinado e o client_secret. Vale **365 dias**. A renovação vai de 30 dias até 1 dia antes do vencimento (uma página antiga fala em 60). Se vencer, é preciso pedir novo token temporário, que vale 7 dias. | [oficial] [como obter as credenciais](https://devportal.itau.com.br/como-obter-as-credenciais-e-gerar-o-certificado-dinamico), [certificado dinâmico](https://devportal.itau.com.br/certificado-dinamico) |
| Contratação | A credencial de produção é pedida ao analista de operações ou ponto focal; o registro de boletos por API passa por análise e aprovação. Integradores descrevem isso como "convênio de cobrança por API" com o gerente. | [oficial] [pré-requisitos](https://devportal.itau.com.br/pre-requisitos-para-se-conectar-ao-ambiente-itau), [cobrança Itaú](https://www.itau.com.br/empresas/pagamentos-recebimentos/cobranca); [terceiro] [Condominizar](https://ajuda.condominizar.com/kb/integracao-bancaria/integracao-banco-itau) |
| Tarifas | O uso da API e do sandbox não é tarifado. | [oficial] [termos de uso](https://devportal.itau.com.br/termos-de-uso) |
| Tarifa por boleto | Por boleto emitido ou pago. | [não confirmado]: negociar com o gerente |
| Operações | Emitir, consultar, alterar vencimento, valor e abatimento, e baixar. O identificador do boleto junta agência, conta, DAC, carteira e nosso número. | [terceiro] [Fortes](https://ajuda.fortestecnologia.com.br/kb/pt-br/article/434033/api-cobranca-itau) |
| Campos | Juros, multa, desconto e protesto. | [não confirmado] |
| PDF e segunda via | Nenhum endpoint de PDF foi achado. Pode ser preciso gerar o PDF no sistema, a partir da linha digitável e do QR Code. | [não confirmado] |
| Aviso de pagamento | O webhook do Itaú usa mTLS: o servidor que recebe precisa aceitar o certificado do Itaú. O trecho oficial trata do Pix. Para boleto, integradores citam escopos de webhook de boleto, e só boletos criados pela API avisam (os de arquivo CNAB não). | [oficial, Pix] [autenticação](https://devportal.itau.com.br/autenticacao-documentacao); [terceiro] [TecnoSpeed](https://atendimento.tecnospeed.com.br/hc/pt-br/articles/27385139166487-341-Ita%C3%BA), [ReceitaNet](https://blog.receitanet.net/itau-api/); webhook de boleto [não confirmado] |
| Sandbox | Fica na área logada do portal, com dados fictícios, e **sem mTLS e sem o OAuth2 de produção**. Há relatos de erro "Cenario de teste nao mapeado" no sandbox do Bolecode. | [oficial] [como começar](https://devportal.itau.com.br/como-comecar); [terceiro] [relato no GitHub](https://github.com/leonardolermen/payment-gateway/pull/16) |

**O que isso significa para o sistema:**

1. **Servidor do webhook.** A Vercel não deixa a aplicação exigir o certificado de quem chama (mTLS). Se o webhook de boleto do Itaú exigir mTLS como o do Pix, o aviso precisa passar por um intermediário que aceite mTLS, ou o sistema fica só com a sincronização (consulta periódica). [não confirmado] para boleto.
2. **Token curto.** O token de 5 minutos e o certificado gerado por CSR mudam a autenticação, e o resto do fluxo segue igual.
3. **Ensaio real.** O sandbox não reproduz o mTLS, então o primeiro teste completo será em produção, com um boleto de valor baixo emitido para a própria empresa e cancelado em seguida. Esse teste só pode ser feito pelo Edione, com a credencial dele.

### 3.2 Inter (para comparação)

| Tema | O que foi achado | Fonte |
|------|------------------|-------|
| Cobrança v3 | Substitui a v2, que foi descontinuada. Traz `formasRecebimento` (boleto, Pix ou os dois), cancelamento, `GET .../pdf` e `PATCH /cobrancas/{codigoSolicitacao}` para alterar valor e vencimento. | [oficial] [changelog 18/05/2026](https://developers.inter.co/changelog/18/05/2026) |
| Emissão | É assíncrona e devolve `codigoSolicitacao`; o padrão é boleto com Pix. | [terceiro] [PR de integrador](https://github.com/adm01-debug/Promo_Finance_V2/pull/459); padrão com Pix [não confirmado] |
| Certificado | Vale 1 ano; depois, é preciso renovar ou criar uma integração nova. Só para conta PJ. | [oficial] [ajuda Inter PJ](https://ajuda.inter.co/conta-digital-pessoa-juridica/o-inter-disponibiliza-alguma-api-para-minha-conta-digital-pj) |
| Token | Vale 60 minutos, com no máximo 5 pedidos de token por minuto. | [oficial] [token](https://developers.inter.co/references/token) |
| Escopos | `boleto-cobranca.read` e `boleto-cobranca.write`, escolhidos no Internet Banking em Soluções para sua empresa › Nova integração. | [terceiro] [TecnoSpeed](https://atendimento.tecnospeed.com.br/hc/pt-br/articles/28677593235863-077-Inter) |
| Webhook | É obrigatório para a Cobrança. A v3 tem `POST /webhook/callbacks/retry`, para reenviar avisos. Há uma retentativa de até 4 vezes (20, 30, 60 e 120 min), mas a página oficial diz isso do Pix. | [oficial] [cobrança](https://developers.inter.co/references/cobranca-bolepix), [Pix](https://developers.inter.co/references/pix), [changelog](https://developers.inter.co/changelog/18/05/2026); retentativa da Cobrança [não confirmado] |
| Sandbox | `cdpj-sandbox.partners.uatinter.co`, aberto de segunda a sexta, das 8h às 20h, com credencial e certificado próprios. | [oficial] [sandbox](https://developers.inter.co/docs/sandbox), [SDK Java](https://developers.inter.co/docs/sdks/sdk-java) |

### 3.3 Outros bancos (para depois)

- **Banco do Brasil:** tem API Cobrança, com convênio, conta CNPJ e aviso de baixa. Fonte: [bb.com.br/developers](https://www.bb.com.br/site/developers/api-cobranca/).
- **Santander:** a adesão é pelo portal, e a documentação só aparece depois dela. Fonte: [santander.com.br](https://www.santander.com.br/empresas/cash/api).
- **Bradesco:** tem portal de desenvolvedores, e a API de boleto é contratada com o gerente. [terceiro] [notícia](https://seucreditodigital.com.br/bradesco-developers-plataforma-apis/).
- **Sicoob:** tem API Cobrança v3; a v2 foi desativada em 30/04/2025. [terceiro]; página de cobrança em [sicoob.com.br](https://www.sicoob.com.br/web/sicoob/servicos-empresa/-/asset_publisher/lPNqdz0jZZX1/content/id/166036588).
- **Caixa:** é um serviço SOAP/XML, não REST. Fonte: [manual Caixa](https://www.caixa.gov.br/Downloads/cobranca-caixa/WEBSERVICE-XML-COBRANCA-BANCARIA.pdf).

Outra saída, para bancos sem API boa, são as plataformas que emitem por vários bancos com uma API só ([Asaas](https://docs.asaas.com/docs/cobrancas-via-boleto), [Efí](https://dev.efipay.com.br/en/docs/api-cobrancas/boleto/), [Iugu](https://developer.iugu.com/bankslip/references/api/v1/boletos-post)). Com elas, o dinheiro passa pela conta da plataforma, e não direto pela conta do cliente no banco dele. Com a proposta da seção 2, cada uma vira só mais um provedor.

### 3.4 Estimativa de esforço do Itaú

Contando com a seção 2 pronta (a interface de banco e a integração por conta bancária):

| Parte | Esforço |
|-------|---------|
| Autenticação: token de 5 min, certificado por CSR e renovação | 1 PR |
| Emitir, consultar, cancelar e alterar, com o identificador do Itaú | 1 PR |
| Bolecode (credencial separada) e PDF gerado no sistema, se o Itaú não der PDF | 1 PR |
| Aviso de pagamento: webhook (com intermediário mTLS, se exigido) ou só sincronização | 1 PR |
| Tela de configuração do Itaú e aviso de certificado | junto com os anteriores |
| Ensaio em produção controlada, com o Edione | depende da liberação do banco |

**Total:** 3 a 4 PRs, cerca de 2 a 3 vezes o trabalho do Inter.

O prazo real depende menos do código e mais do Itaú:

- contratação com o gerente;
- envio das credenciais;
- liberação em produção;
- o sandbox, que não testa o mTLS.

---

## 4. O que o Edione precisa providenciar

### Banco Inter (primeiro)

1. Conta **PJ** no Inter, com a **cobrança (boleto)** habilitada.
2. No Internet Banking, em Soluções para sua empresa › Nova integração:
   - criar a integração com os escopos de cobrança (`boleto-cobranca.read` e `boleto-cobranca.write`) e de webhook;
   - baixar o **certificado (`.crt`)** e a **chave (`.key`)**;
   - anotar o **Client ID** e o **Client Secret**.
3. O **número da conta corrente** que vai receber.
4. Opcional: uma credencial de **sandbox** para o ensaio antes da produção.
5. **Chave Pix** cadastrada na conta, se o boleto for sair com Pix.
6. **Multa, juros e mensagem** padrão que quer no boleto.
7. A data em que o certificado vence, que é **1 ano** depois de gerado. Anotar até o aviso automático existir.
8. Em produção, confirmar com quem publica que `ENCRYPTION_KEY` e `NEXTAUTH_URL` estão definidas. O webhook usa `NEXTAUTH_URL`.

### Itaú (em seguida)

1. Conta **PJ** com **cobrança registrada contratada** com o gerente. Perguntar:
   - qual **carteira** (109 é a mais citada);
   - o **convênio de cobrança por API**;
   - a **tarifa por boleto**.
2. Pedir ao gerente ou ponto focal a **credencial da API de cobrança (Cash Management)** e, se quiser boleto com Pix, a do **Bolecode** (time OfficerCash). Elas chegam por e-mail: client_id e token temporário.
3. **Chave Pix** cadastrada (exigida para o Bolecode).
4. Acesso ao **portal de desenvolvedores do Itaú** (devportal.itau.com.br), para o sandbox e a documentação da área logada.
5. Perguntar ao Itaú:
   - se o **aviso de pagamento de boleto** exige mTLS no nosso servidor;
   - se há **PDF da segunda via** pela API.
6. Um **boleto de teste de valor baixo**, para o primeiro ensaio em produção.

### Outros bancos (depois)

Para cada banco:

- a **cobrança registrada contratada** com o gerente;
- a **adesão à API** no portal do banco;
- o **certificado** e as **credenciais**;
- a **carteira e o convênio**.

O sistema vai pedir isso por conta bancária, na tela da seção 2.

---

## 5. Ordem sugerida

1. Correções da seção 1, "O que corrigir antes do primeiro boleto real", itens 1 a 5, um PR por item.
2. Ensaio no sandbox do Inter, com a credencial de sandbox do Edione, configurada por ele na tela:
   - emitir;
   - PDF;
   - cancelar;
   - webhook.
3. Primeiro boleto real no Inter, de valor baixo, emitido pelo Edione para a própria empresa.
4. Aviso de certificado e botões que faltam (alterar vencimento, reemitir, PDF no portal).
5. Separar o Inter atrás da interface de banco e criar a integração por conta bancária (seção 2).
6. Itaú (seção 3.4), quando o Edione tiver a contratação e as credenciais.
