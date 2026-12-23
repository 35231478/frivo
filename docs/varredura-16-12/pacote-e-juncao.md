# Pacote E: um dia de escritório na junção (22/12)

Branch testada: `claude/pacote-fila-22-12-e2` (ponta `ca7d2f113`), em build de produção, banco local com o SQL do pacote.
Perfis: Gestora (Administrador), Ana (Administrativo), Fábio (Financeiro), Carlos (técnico, app) e Carla (cliente, portal).
Telas em 1440 e 390. Prints em `prints/pacote-e-*`.

## O dia, em ordem

| Passo | Quem | Resultado |
|---|---|---|
| Serviço, conta bancária e plano de categorias | Gestora | ok |
| Orçamento ORC-1 (4 serviços + 2 kg de gás, PIX, 2 parcelas), link copiado | Gestora | ok |
| Aprovação no link público (nome, CPF, assinatura) | Cliente, 390 | ok: OS-112 e cobrança em 2 parcelas geradas sozinhas |
| Primeiro acesso ao portal, troca de senha | Cliente, 390 | ok |
| Agendar a OS-112 para hoje | Gestora | ok |
| Checklist do veículo, primeiro acesso do app, Cheguei, material previsto, Concluir | Técnico, 390 | ok: estoque do gás 54 → 52 |
| Conferir materiais e aprovar | Ana | ok |
| Receber a parcela 1/2 no Banco do Brasil | Fábio | ok |
| Nova despesa e pagamento | Fábio | ok |
| Importar OFX e conciliar 3 linhas (2 sugeridas, 1 tarifa nova) | Fábio | ok: "Bate com o Frivo" |
| Fluxo de caixa, DRE, visão de caixa, baixas, competência, notas | Fábio, 1440 e 390 | ok (ver N4) |
| Contrato novo, Faturar o mês, receber pela fatura | Gestora e Fábio | defeitos D2 e D3 |
| Ações em lote (contas a receber) e em massa (OS) | Fábio e Gestora | ok |
| Pedido de compra, Concluir sem NF | Gestora | ok |
| Confirmar o serviço (5 estrelas) e abrir chamado | Cliente, 390 | ok |
| Varredura de 173 rotas por perfil (status, erro, largura) | 4 perfis | ok (ver N6) |

Nenhum fluxo quebrou na junção dos 18 PRs: build, typecheck e as rotas passaram.

## Já corrigidos no #1391 (aberto, sessão Orçamentos)

**D1. OS › Cobrança diz "Faturado R$ 0,00" com a fatura logo abaixo.**
Passo: orçamento aprovado no link, OS concluída no app, conferência aprovada, aba Cobrança da OS.
O quadro somava só medições; a fatura do orçamento vem por outro caminho. O #1391 soma a fatura da origem e tira a frase.
Prints: `pacote-e-d1-antes-1440.png`, `pacote-e-d1-antes-390.png`.

**D2. Contrato novo salvo com número "CT-".**
Passo: Contratos › Novo, escolher cliente, datas e serviço, Salvar. O campo traz só o prefixo; "CT-18" era o exemplo.
O segundo contrato daria "Número já cadastrado". O #1391 troca o prefixo sozinho pelo próximo número ao salvar.
Prints: `pacote-e-d2-antes-1440.png`, `pacote-e-d2-salvo-1440.png`.

## Corrigidos neste PR

**D3. Fatura paga mostra "A receber R$ 250,00".**
Passo: Faturar o mês, abrir a fatura, Mais ações › Informar recebimento, recarregar.
O quadro é o líquido cobrado; com a fatura paga o rótulo passa a "Recebido".
Prints: `pacote-e-d3-antes-1440.png`, `pacote-e-d3-depois-1440.png`, `pacote-e-d3-depois-390.png`.

**D4. "Você pode fazer o recebimento total ou parcial..." no Informar recebimento e no Informar pagamento.**
Agora: "O recebimento pode ser total ou parcial. O saldo restante fica em aberto."
Prints: `pacote-e-d4-antes-1440.png`, `pacote-e-d4-depois-1440.png`.

D1 a D4 já estavam na master; nenhum nasceu da junção.

## Anotados, sem correção aqui

- **N1 (sessão Orçamentos).** Detalhe do orçamento mostra "Tipo de venda: Venda avulsa · 2 parcelas mensais" para quem escolheu "Orçamento". Print `pacote-e-n1-1440.png`.
- **N2 (sessão Orçamentos).** O documento do cliente (link e PDF) mostra a forma PIX sem as 2 parcelas. Print `pacote-e-n2-390.png`.
- **N3 (sessão Portal).** Aviso do convite ao portal com pontuação dupla: "(E-mail não configurado ou inativo.).". Print `pacote-e-n3-1440.png`.
- **N4.** A cobrança gerada na aprovação do orçamento nasce sem categoria e sem competência: a receita não entra na DRE, na visão de caixa nem na Competência.
- **N5.** Extrato repete a parcela: "1/2 - Orçamento ORC-1 — Manutenção das lojas — parcela 1/2".
- **N6.** Erro de hidratação do React (#418) em 4 aberturas de 692 na varredura; repetido depois, não voltou. Sem efeito na tela.
- **N7.** Com o plano de categorias vazio, a Nova despesa do perfil Financeiro mostra "Nenhum resultado" na Categoria obrigatória, sem saída (só o administrador cria o plano).
- **N8.** Portal › Financeiro lista boletos e pagamentos; a parcela a vencer sem boleto não aparece.
