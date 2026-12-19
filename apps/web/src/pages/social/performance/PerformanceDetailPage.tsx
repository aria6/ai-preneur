import type { SocialAccountItemDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alert } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { useBackOrigin } from '../../../lib/back-origin';
import { errorMessage } from '../../../lib/errors';
import * as accountsService from '../../../services/social-accounts.service';
import { AccountDetailHeader } from '../accounts/AccountDetailHeader';
import { InstagramPanel } from './InstagramPanel';

const PERFORMANCE_LIST = { to: '/social/performance', label: 'Performance AIgent' };

function BackLink() {
  const { backTo, backLabel } = useBackOrigin(PERFORMANCE_LIST);
  return (
    <Link
      to={backTo}
      className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
    >
      <Icon name="chevronLeft" className="size-4" /> {backLabel}
    </Link>
  );
}

/** Performance of one account (Akun Sosial Media), read live from the platform. */
export function PerformanceDetailPage() {
  const { id = '' } = useParams();
  const origin = useBackOrigin(PERFORMANCE_LIST);
  const [account, setAccount] = useState<SocialAccountItemDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    accountsService
      .getAccount(id, controller.signal)
      .then(setAccount)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id]);

  if (loadError && !account) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Alert>{loadError}</Alert>
      </div>
    );
  }
  if (!account) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }
  return (
    <>
      <AccountDetailHeader backTo={origin.backTo} backLabel={origin.backLabel} account={account} />
      <InstagramPanel accountId={account.id} account={account} />
    </>
  );
}
