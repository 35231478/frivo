# Padronização de digitação (casing)

Os dados entravam em CAPS, minúsculo ou misturado e ficavam inconsistentes. Agora há **uma
normalização padrão, compartilhada**, aplicada no cliente (ao sair do campo) e no servidor (ao
gravar, de onde quer que o dado venha), mais uma **limpeza única** dos dados antigos com prévia.
Código 🟢 — sem mudança de schema.

## A função (uma só) — `lib/texto/normalizar.ts`

- **Nome** (cliente, colaborador, fornecedor, contato, equipe…) → "Nome Próprio": inicial de cada
  palavra em maiúscula; conectores (`de, da, do, das, dos, e`) em minúsculo, menos na 1ª palavra;
  siglas preservadas por uma **lista curada** (`ME, EPP, EIRELI, S/A, VRF, CNPJ, CPF…`) e `LTDA`
  com forma canônica `Ltda`. Ex.: `TERMOFRIO ENGENHARIA E CLIMA LTDA` → `Termofrio Engenharia e
  Clima Ltda`.
  - Decisão: **não** existe "todo token curto em CAPS é sigla". Isso transformaria nomes curtos
    (Ana, Ivo) em sigla; quem precisa de uma sigla nova a acrescenta em `SIGLAS`. Assim `ANA SOUZA`
    vira `Ana Souza`, e `VRF`/`ME`/`S/A` seguem preservados (texto misto: ver 08/12 abaixo).
- **E-mail** → minúsculo + trim.
- **Cidade / endereço** (logradouro, bairro, complemento) → "Nome Próprio".
- **Texto livre** (observações, descrições) → só apara espaços; **não muda o casing** e **preserva
  as quebras de linha**.
- Todo campo apara espaços (pontas e duplicados no meio). **Não** mexe em senha, token, documentos
  mascarados (CNPJ/CPF/placa) nem campos fiscais — a origem escolhe quais campos passam por aqui.
- **Idempotente**: rodar de novo não muda nada.

## Onde é aplicada

- **Cliente (onBlur)** — o `Input` compartilhado (`components/ui/input.tsx`) ganhou a prop opcional
  `caixa` ("nome" | "email" | "cidade" | "endereco" | "livre"): ao sair do campo o valor já se
  ajeita, pela MESMA função. Ligado nos formulários de cliente, colaborador, técnico, contato e
  unidade, e no renderer genérico dos cadastros (`caixa` no `CampoCadastro` → fornecedor, usuário).
- **Servidor (fonte da verdade)** — transformadores de Zod (`lib/texto/zod.ts`) nos schemas de
  criar/editar: cliente, colaborador/técnico, contato, equipe, unidade (`lib/validations.ts`),
  fornecedor e usuário (registro dos cadastros), os schemas embutidos do cliente
  (`app/api/clientes/route.ts`), a **importação em massa** (`lib/importacao/entidades.ts`, o cliente
  não passa pelo schema do registro) e o **lead do site** (`lib/leads/criar-lead-site.ts`). Pega
  tudo, venha de onde vier.

## 08/12 (anotação do Edione): corrige na hora, conserta e não reescreve

- **Saiu** a limpeza dos dados antigos (o cartão "Padronização de digitação", a rota
  `/api/configuracoes/padronizacao` e `lib/texto/limpeza.ts`). Dado já gravado não muda.
- **A regra do nome passou a ser a do endereço** (QA-29: "Júlia Compras QA" virava "Júlia Compras Qa"):
  só o texto TODO em maiúsculas ou TODO em minúsculas é consertado. No texto misto, sigla curta em
  maiúsculas ("QA", "ABC") e caixa mista de verdade ("McDonald", "iPhone") ficam como foram digitadas;
  palavra comum em CAPS ("GERENTE de COMPRAS"), conector em CAPS ("Ana DE Souza") e caixa embaralhada
  ("jOãO dOs SaNtOs") são consertados. Por isso `ANA souza` agora fica `ANA Souza` (antes, `Ana Souza`).
- Siglas novas: TR, QR, QA, HVAC, CFTV, ABNT; palavra sem vogal é sigla ("LG", "JM"), número romano
  fica em maiúsculas ("João Paulo II"), tratamento abreviado tem forma fixa ("Dr.", "Sra."), gás
  refrigerante vai em maiúsculas ("r-410a" → "R-410A") e qualquer outra palavra com número fica como veio.
  Acento faltando não é corrigido (erraria nome próprio).
- **A empresa desliga** em Configurações › Preferências › Regras de cadastro ("Corrigir maiúsculas e
  minúsculas ao digitar", coluna `configuracoes.corrigir_digitacao`, ligada de fábrica). Desligada,
  nome, cidade e endereço só aparam espaços — no navegador (o layout do painel registra o leitor,
  `components/providers/correcao-digitacao.tsx`) e no servidor (as rotas que gravam validam dentro de
  `comCorrecaoDaEmpresa`, `lib/texto/correcao-server.ts`, que guarda a regra da empresa na requisição).
- Campos que passaram a corrigir ao sair: nome de produto e de serviço, marca e ambiente/setor do
  equipamento (o modelo fica como está na etiqueta), razão social, nome fantasia, complemento, bairro,
  cidade e titular da conta nos dados da empresa, complemento do colaborador e contato de compras.

## Fora (de propósito)

Mudança de schema; senha, token, documentos mascarados e campos fiscais.

## Testes

- `texto-normalizar` — a função: tudo CAPS, tudo minúsculo, misto, conectores, siglas (lista e
  LTDA→Ltda), e-mail, trim, texto livre intacto, hífen, idempotência.
- `texto-aplicacao` — o servidor: os schemas de cliente/colaborador/contato/equipe/unidade, o lead
  do site e os cadastros do registro (fornecedor, usuário) já saem padronizados do `parse`.
- `texto-input-onblur` — o `Input` ajeita ao sair (onBlur), por tipo; sem `caixa`, não mexe.
- `padronizacao-limpeza-pg` (PostgreSQL real) — prévia lista e não grava; aplicar grava em todas as
  entidades (observação com casing intacto); idempotente; multiempresa não cruza.
- Rodada de mutação (7/7 mortas) sobre a função e a limpeza.

## Prints

Em `docs/prints/padronizacao/`: o `onBlur` no formulário de cliente (antes em CAPS, depois `Termofrio
Engenharia e Clima Ltda`), a prévia de → para e a tela aplicada; desktop e celular.
