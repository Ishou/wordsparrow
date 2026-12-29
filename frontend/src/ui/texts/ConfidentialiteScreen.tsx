import { useRouteContext } from '@tanstack/react-router';
import { t } from '@/ui/i18n';
import { EraseData } from '@/ui/player/EraseData';
import { AudienceSwitch } from './AudienceSwitch';
import { TextPage, TextSection } from './TextPage';

export function ConfidentialiteScreen() {
  const { audienceChoice } = useRouteContext({ from: '__root__' });
  return (
    <TextPage path="/confidentialite" title={t('v2.confidentialite.title')} lede={t('v2.confidentialite.lede')} after={<EraseData />}>
      <TextSection heading={t('v2.confidentialite.collecte.heading')}>
        <p>
          {t('v2.confidentialite.collecte.p1.pre')}<strong>{t('v2.confidentialite.collecte.p1.strong')}</strong>{t('v2.confidentialite.collecte.p1.post')}
        </p>
        <ul>
          <li>{t('v2.confidentialite.collecte.pill.local')}</li>
          <li>{t('v2.confidentialite.collecte.pill.stats')}</li>
        </ul>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.cookies.heading')}>
        <p>{t('v2.confidentialite.cookies.p1')}</p>
        <p>{t('v2.confidentialite.cookies.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.mesure.heading')}>
        <p>{t('v2.confidentialite.mesure.p1')}</p>
        <p>{t('v2.confidentialite.mesure.days')}</p>
        <p>{t('v2.confidentialite.mesure.place')}</p>
        <p>{t('v2.confidentialite.mesure.p2')}</p>
        {audienceChoice ? <AudienceSwitch choice={audienceChoice} /> : null}
      </TextSection>

      <TextSection heading={t('v2.confidentialite.email.heading')}>
        <p>{t('v2.confidentialite.email.p1')}</p>
        <p>{t('v2.confidentialite.email.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.facturation.heading')}>
        <p>{t('v2.confidentialite.facturation.p1')}</p>
        <p>{t('v2.confidentialite.facturation.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.signalements.heading')}>
        <p>{t('v2.confidentialite.signalements.p1')}</p>
        <p>{t('v2.confidentialite.signalements.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.creees.heading')}>
        <p>{t('v2.confidentialite.creees.p1')}</p>
        <p>{t('v2.confidentialite.creees.p2')}</p>
        <p>{t('v2.confidentialite.creees.p3')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.droits.heading')}>
        <p>
          {t('v2.confidentialite.droits.pre')}<strong>ISHO IT</strong>{t('v2.confidentialite.droits.mid')}
          <a href="mailto:contact@wordsparrow.io">contact@wordsparrow.io</a>
          {t('v2.confidentialite.droits.post')}
        </p>
      </TextSection>
    </TextPage>
  );
}
