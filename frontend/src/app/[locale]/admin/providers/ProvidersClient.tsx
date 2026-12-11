'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { adminProvidersPath, deactivateProvider, reactivateProvider, type Provider, type ProviderType } from '@/api/admin';
import { usePaginated } from '@/api/usePaginated';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { useConfirm } from '@/components/ConfirmProvider';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { useToast } from '@/components/ToastProvider';
import { CreateProviderForm } from './CreateProviderForm';
import styles from './providers.module.css';

export function ProvidersClient() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('providersClient');
  const [type, setType] = useState<ProviderType>('airline');
  const [formType, setFormType] = useState<ProviderType | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Row 39: the list is hidden while a provider is created, except after an uncertain create, whose message says to check it. */
  const [listNeeded, setListNeeded] = useState(false);
  const showList = formType === null || listNeeded;
  const statusLock = useRef(false);
  const mounted = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const list = usePaginated<Provider>(adminProvidersPath, { type });
  const { mutate } = useSWRConfig();
  const confirm = useConfirm();
  const toast = useToast();
  const label = type === 'airline' ? t('airline') : t('hotel');

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (formType === null && restoreFocus.current) {
      restoreFocus.current = false;
      createButton.current?.focus();
    }
  }, [formType]);

  async function refresh(kind: ProviderType) {
    // Invalidate every cached page for this type, including pages that are not currently mounted.
    await mutate((key) => typeof key === 'string' && key.startsWith(adminProvidersPath + '?')
      && new URLSearchParams(key.slice(adminProvidersPath.length + 1)).get('type') === kind,
      undefined, { revalidate: true, throwOnError: false });
  }

  function closeForm() {
    restoreFocus.current = true;
    setListNeeded(false);
    setFormType(null);
  }

  async function reconcile(kind: ProviderType) {
    if (mounted.current) setType(kind);
    await refresh(kind);
  }

  async function updateStatus(provider: Provider) {
    if (statusLock.current || formType) return;
    statusLock.current = true;
    setConfirming(true);
    const deactivating = provider.isActive;
    const action = deactivating ? t('deactivate') : t('reactivate');
    let request: Promise<void> | undefined;

    async function applyChange() {
      if (!mounted.current) return;
      try {
        const update = deactivating ? deactivateProvider : reactivateProvider;
        await update(type, provider.id);
        await refresh(type);
        if (mounted.current) toast.success(deactivating ? t('providerDeactivated') : t('providerReactivated'));
      } catch (error) {
        const { status, message } = toFriendlyError(error);
        const uncertain = !status || status >= 500;
        if (uncertain || status === 404 || status === 409) await refresh(type);
        if (mounted.current) toast.error(uncertain
          ? t('theProviderStatusMayHaveChanged')
          : message);
      }
    }

    try {
      await confirm({
        title: `${action} ${provider.name}?`,
        message: deactivating
          ? t('thisProviderWillBeHiddenFrom')
          : t('thisProviderWillBecomeAvailableFor'),
        confirmLabel: t('actionProvider', { action }),
        destructive: deactivating,
        onConfirm: () => (request ??= applyChange()),
      });
    } finally {
      statusLock.current = false;
      if (mounted.current) setConfirming(false);
    }
  }

  const columns: TableColumn<Provider>[] = [
    { id: 'name', header: t('name'), cell: (provider) => provider.name },
    { id: 'type', header: t('type'), cell: () => label },
    { id: 'state', header: t('status'), cell: ({ isActive }) => (
      <span className={`status-badge status-badge-${isActive ? 'success' : 'neutral'}`}>{isActive ? t('active') : t('inactive')}</span>
    ) },
    { id: 'actions', header: t('actions'), cell: (provider) => {
      const action = provider.isActive ? t('deactivate') : t('reactivate');
      return <button type="button" className={provider.isActive ? 'btn btn-danger' : 'btn'}
        aria-label={`${action} ${provider.name}`} disabled={confirming || formType !== null || list.isValidating}
        onClick={() => void updateStatus(provider)}>{action}</button>;
    } },
  ];

  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: t('admin'), href: '/admin' }, { label: t('providers') }]} />
      <PageHeader title={t('providers')} description={t('createAirlineAndHotelProfilesAnd')}
        action={formType === null ? (
          <button ref={createButton} type="button" className="btn btn-primary" disabled={confirming}
            onClick={() => { if (!statusLock.current) { setListNeeded(false); setFormType(type); } }}>{t('createProvider')}</button>
        ) : undefined} />
      {formType !== null && (
        <CreateProviderForm key={formType} type={formType} onTypeChange={setFormType} onCancel={closeForm}
          onUncertain={async (kind) => {
            if (mounted.current) setListNeeded(true);
            await reconcile(kind);
          }}
          onCreated={async (kind) => {
            await reconcile(kind);
            if (!mounted.current) return;
            closeForm();
            toast.success(kind === 'airline' ? t('airlineCreated') : t('hotelCreated'));
          }} />
      )}
      {showList && <Card>
        <label className={`field ${styles.selector}`}>
          <span className="field-label">{t('providerType')}</span>
          <select className="field-input" value={type} disabled={confirming || formType !== null}
            onChange={(event) => setType(event.target.value === 'hotel' ? 'hotel' : 'airline')}>
            <option value="airline">{t('airlines')}</option>
            <option value="hotel">{t('hotels')}</option>
          </select>
        </label>
        <DataTable caption={type === 'airline' ? t('airlines') : t('hotels')} columns={columns}
          rows={list.items} rowKey={(provider) => provider.id} isLoading={list.isLoading}
          error={list.error} onRetry={() => void list.revalidate()}
          emptyTitle={type === 'airline' ? t('noAirlinesFound') : t('noHotelsFound')} />
        {list.data && !list.error && list.data.total > 0 && (
          <Pagination {...list.data} onPageChange={list.setPage} />
        )}
      </Card>}
    </div>
  );
}
