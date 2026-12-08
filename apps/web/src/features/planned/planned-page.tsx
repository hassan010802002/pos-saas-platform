import { Package } from 'lucide-react';
import { useLocale } from '../../lib/locale';

export interface PlannedModule {
  title: string;
  summary: string;
  dependsOn: string;
}

/**
 * A module that is part of the platform roadmap but not implemented yet.
 *
 * The navigation used to render those entries as permanently disabled
 * buttons, which gave no route, no explanation and no way to share a link to
 * the place a module is going to live. They are now real routes that state
 * plainly what the module will do and what it depends on.
 */
export function PlannedPage({ module }: { module: PlannedModule }) {
  const { t } = useLocale();

  return (
    <section className="panel planned-module">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{t('قيد التطوير')}</span>
          <h1>{t(module.title)}</h1>
        </div>
        <span className="muted-tag">{t('مكوّن مخطط')}</span>
      </div>
      <div className="module-icon blue">
        <Package size={22} />
      </div>
      <p>{t(module.summary)}</p>
      <div className="progress-caption">
        <span>{t('يعتمد على')}</span>
        <strong>{t(module.dependsOn)}</strong>
      </div>
      <p className="muted-text">
        {t(
          'هذه الوحدة لم تُفعّل بعد. حتى ذلك الحين تتوفر الكتالوج وإدارة المخازن بالكامل من الشريط الجانبي.',
        )}
      </p>
    </section>
  );
}
