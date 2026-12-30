# Arquitetura de segurança — princípios e guardrails da APE

**Escopo:** princípios obrigatórios de segurança para a plataforma APE.  
**Status:** este documento define controles esperados; não afirma que todos já estejam implementados. A implementação deve ser verificada nas rotas, módulos, modelos, configurações e testes.

## Regras obrigatórias

- Manter segredos somente em variáveis de ambiente ou gerenciador de segredos. O `.env.example` não deve conter valores reais; arquivos de ambiente com segredos não devem ser versionados.
- Não colocar tokens de provedores Pix, credenciais de produção, chaves privadas, cookies, dados pessoais ou dumps no Git.
- Validar no servidor toda entrada, papel, propriedade do registro, preço, saldo, janela de rodada e estado de pagamento. Nunca confiar em valores financeiros calculados pelo navegador.
- Usar transações de banco de dados, restrições de unicidade e idempotência para impedir pagamentos, títulos, participações, comissões, créditos, baixas ou saques duplicados.
- Verificar a autenticidade dos webhooks conforme a documentação do provedor; persistir eventos de forma segura, tolerar reentregas e processar notificações fora de ordem.
- O QR Code de cobrança não comprova pagamento. A confirmação Pix deve ocorrer no servidor, por webhook validado e/ou consulta confiável de status, com reconciliação.
- Manter o estado financeiro como registro auditável. Não corrigir saldo diretamente sem lançamento compensatório rastreável.
- Segregar permissões por papel e propriedade dos dados. Ocultar ou desabilitar controles na interface não substitui autorização no backend.
- Proteger autenticação com hash de senha apropriado, cookies de sessão seguros, proteção contra CSRF quando aplicável, limitação de tentativas e logs sem segredos.
- Auditar alterações administrativas, mudanças de configuração, confirmações de pagamento, ajustes, fechamentos, comissões, cobranças, liberações e saques.
- Usar migrações revisadas, backups verificados e plano de reversão antes de mudanças em ambientes compartilhados.
- Separar desenvolvimento, teste e produção. Validar pagamentos em sandbox antes de considerar qualquer fluxo pronto para produção.
- Não realizar implantação, migração destrutiva ou alteração de serviço de produção sem revisão e autorização explícitas.

## Regras de trabalho do repositório

1. Executar as alterações autorizadas na branch de trabalho registrada em `docs/BRANCH-STATUS.md`.
2. Não assumir que `main` é a branch de desenvolvimento autorizada para esta etapa.
3. Entregar mudanças pequenas, com testes e resumo dos arquivos e impactos.
4. Revisar segurança, compatibilidade e migrações antes de propor merge.
5. Confirmar variáveis e configurações de ambiente sem expor valores secretos.
6. Validar em ambiente não produtivo e manter caminho de reversão.
7. Não fazer merge, release ou deploy sem autorização expressa do responsável pelo projeto.

## Pagamentos e dados financeiros

- **Mercado Pago:** fluxo de recebimento de pagamentos de compras/títulos.
- **Asaas:** fluxo de transferência/saída Pix para pagamento de prêmios, conforme integração aprovada.
- A confirmação de pagamento deve conferir provedor, identificador, valor, moeda, destinatário/conta e estado esperado, sem confiar apenas em parâmetros enviados pelo cliente.
- Pagamentos em dinheiro exigem ação autenticada e autorização adequada no servidor.
- Não implementar pagamento por cartão ou NFC.

## Limite deste documento

Estes princípios são requisitos de segurança e revisão. A presença de uma regra aqui não é evidência de que a funcionalidade esteja concluída. O estado real deve ser reportado com base no código e nos testes da branch validada.
