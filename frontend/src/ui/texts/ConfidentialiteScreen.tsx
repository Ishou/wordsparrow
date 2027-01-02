import { Link, useRouteContext } from '@tanstack/react-router';
import { t } from '@/ui/i18n';
import { EraseData } from '@/ui/player/EraseData';
import { AudienceSwitch } from './AudienceSwitch';
import { TextPage, TextSection } from './TextPage';

function Contact() {
  return <a href="mailto:contact@wordsparrow.io">contact@wordsparrow.io</a>;
}

export function ConfidentialiteScreen() {
  const { audienceChoice } = useRouteContext({ from: '__root__' });
  return (
    <TextPage path="/confidentialite" title={t('v2.confidentialite.title')} lede={t('v2.confidentialite.lede')} after={<EraseData />}>
      <TextSection heading={t('v2.confidentialite.qui.heading')}>
        <p><strong>ISHO IT</strong>{t('v2.confidentialite.qui.p1.post')}<Link to="/mentions-legales">{t('v2.confidentialite.qui.p1.legal')}</Link>{t('v2.confidentialite.qui.p1.question')}<Contact />.</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.garde.heading')}>
        <p>{t('v2.confidentialite.garde.p1')}</p>
        <ul>
          <li><strong>{t('v2.confidentialite.garde.guest.strong')}</strong>{t('v2.confidentialite.garde.guest.text')}<strong>{t('v2.confidentialite.garde.guest.device')}</strong>.</li>
          <li><strong>{t('v2.confidentialite.garde.account.strong')}</strong>{t('v2.confidentialite.garde.account.text')}</li>
          <li><strong>{t('v2.confidentialite.garde.verify.strong')}</strong>{t('v2.confidentialite.garde.verify.text')}</li>
        </ul>
        <p>{t('v2.confidentialite.garde.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.parties.heading')}>
        <p>{t('v2.confidentialite.parties.p1')}</p>
        <ul>
          <li>{t('v2.confidentialite.parties.waiting')}</li>
          <li>{t('v2.confidentialite.parties.started')}</li>
          <li>{t('v2.confidentialite.parties.finished')}</li>
        </ul>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.groupes.heading')}>
        <p>{t('v2.confidentialite.groupes.p1')}</p>
        <p>{t('v2.confidentialite.groupes.p2')}</p>
        <p>{t('v2.confidentialite.groupes.p3')}</p>
        <p>{t('v2.confidentialite.groupes.p4')}</p>
        <p>{t('v2.confidentialite.groupes.p5')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.email.heading')}>
        <p>{t('v2.confidentialite.email.p1')}</p>
        <p>{t('v2.confidentialite.email.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.facturation.heading')}>
        <p>{t('v2.confidentialite.facturation.p1')}</p>
        <p>{t('v2.confidentialite.facturation.p2')}</p>
        <p>{t('v2.confidentialite.facturation.p3')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.creees.heading')}>
        <p>{t('v2.confidentialite.creees.p1')}</p>
        <p>{t('v2.confidentialite.creees.p2')}</p>
        <p>{t('v2.confidentialite.creees.p3')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.signalements.heading')}>
        <p>{t('v2.confidentialite.signalements.p1')}</p>
        <p>{t('v2.confidentialite.signalements.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.mesure.heading')}>
        <p>{t('v2.confidentialite.mesure.p1')}</p>
        <p>{t('v2.confidentialite.mesure.p2')}</p>
        <p>{t('v2.confidentialite.mesure.p3')}</p>
        <p>{t('v2.confidentialite.mesure.p4')}</p>
        {audienceChoice ? <AudienceSwitch choice={audienceChoice} /> : null}
      </TextSection>

      <TextSection heading={t('v2.confidentialite.pannes.heading')}>
        <p>{t('v2.confidentialite.pannes.p1')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.cookies.heading')}>
        <p>{t('v2.confidentialite.cookies.p1')}</p>
        <p>{t('v2.confidentialite.cookies.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.tiers.heading')}>
        <p>{t('v2.confidentialite.tiers.p1')}</p>
        <ul>
          <li><strong>Hetzner</strong>{t('v2.confidentialite.tiers.hetzner')}</li>
          <li><strong>Cloudflare</strong>{t('v2.confidentialite.tiers.cloudflare')}</li>
          <li><strong>Google</strong>{t('v2.confidentialite.tiers.google')}</li>
          <li><strong>Brevo</strong>{t('v2.confidentialite.tiers.brevo')}</li>
          <li><strong>Mollie</strong>{t('v2.confidentialite.tiers.mollie')}</li>
        </ul>
        <p>{t('v2.confidentialite.tiers.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.compte.heading')}>
        <p>{t('v2.confidentialite.compte.p1')}</p>
        <p>{t('v2.confidentialite.compte.p2')}</p>
        <p>{t('v2.confidentialite.compte.p3')}</p>
        <ul>
          <li>{t('v2.confidentialite.compte.backups')}</li>
          <li>{t('v2.confidentialite.compte.id')}</li>
          <li>{t('v2.confidentialite.compte.billing')}</li>
          <li>{t('v2.confidentialite.compte.reports')}</li>
        </ul>
        <p>{t('v2.confidentialite.compte.p4')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.droits.heading')}>
        <p>{t('v2.confidentialite.droits.p1.pre')}<Contact />{t('v2.confidentialite.droits.p1.delay')}</p>
        <p>{t('v2.confidentialite.droits.p2')}</p>
        <p>{t('v2.confidentialite.droits.p3.pre')}<a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener noreferrer">CNIL</a>.</p>
      </TextSection>
    </TextPage>
  );
}
