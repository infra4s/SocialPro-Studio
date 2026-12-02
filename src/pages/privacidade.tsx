import { Link } from "react-router-dom";
import { LegalPage, legalHead, CONTACT_EMAIL } from "@/components/legal-page";


function Page() {
  return (
    <LegalPage title="Política de Privacidade">
      <p>O 4Scale Social é uma plataforma operada pela 4Scale para agências e equipes agendarem e publicarem conteúdo em contas profissionais do Instagram e Páginas do Facebook. Esta política explica quais dados tratamos e por quê, em conformidade com a LGPD (Lei 13.709/2018).</p>
      <h2>1. Dados que coletamos</h2>
      <ul>
        <li><strong>Conta de usuário:</strong> nome, e-mail e senha (armazenada de forma criptografada).</li>
        <li><strong>Organização:</strong> nome da organização, membros, funções e convites.</li>
        <li><strong>Contas conectadas (Meta):</strong> ID, nome de usuário, nome e foto de perfil da conta do Instagram ou Página do Facebook, e o token de acesso concedido por você.</li>
        <li><strong>Conteúdo:</strong> imagens, vídeos, legendas e datas de agendamento que você envia.</li>
        <li><strong>Registros:</strong> histórico de ações e erros de publicação para auditoria.</li>
      </ul>
      <h2>2. Como usamos os dados</h2>
      <p>Usamos os dados exclusivamente para: autenticar você, exibir suas contas conectadas, publicar o conteúdo que você agendou ou solicitou, mostrar o status das publicações e manter a segurança da plataforma. Não vendemos dados e não os usamos para publicidade.</p>
      <h2>3. Dados da Meta (Instagram e Facebook)</h2>
      <p>Acessamos apenas as permissões que você autoriza na tela de login da Meta, usadas somente para ler informações básicas do perfil e publicar conteúdo em seu nome. Os tokens ficam guardados apenas no servidor, nunca no navegador, e são isolados por organização.</p>
      <h2>4. Compartilhamento</h2>
      <p>Os dados são compartilhados apenas com a Meta (para realizar publicações) e com provedores de infraestrutura necessários à operação (hospedagem, banco de dados e envio de e-mails).</p>
      <h2>5. Retenção e exclusão</h2>
      <p>Mantemos os dados enquanto sua conta estiver ativa. Você pode desconectar uma conta a qualquer momento ou solicitar a exclusão completa — veja <Link to="/exclusao-de-dados">Exclusão de dados</Link>.</p>
      <h2>6. Seus direitos</h2>
      <p>Você pode solicitar acesso, correção, portabilidade ou exclusão dos seus dados pelo e-mail <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </LegalPage>
  );
}

export default Page;
