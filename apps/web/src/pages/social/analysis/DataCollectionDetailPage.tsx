import type { AnalysisAccountDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alert } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import * as analysisService from '../../../services/social-analysis.service';
import { AccountDetailHeader } from '../accounts/AccountDetailHeader';
import { InstagramCollectionPanel } from './InstagramCollectionPanel';

const BackLink = () => (
  <Link
    to="/social/analysis/collection"
    className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
  >
    <Icon name="chevronLeft" className="size-4" /> Data Collection AIgent
  </Link>
);

/** Comments and DMs collected from one account (Akun Sosial Media). */
export function DataCollectionDetailPage() {
  const { id = '' } = useParams();
  const [account, setAccount] = useState<AnalysisAccountDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    analysisService
      .getAnalysisAccount(id, controller.signal)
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
      <AccountDetailHeader
        backTo="/social/analysis/collection"
        backLabel="Data Collection AIgent"
        account={account}
      />
      <InstagramCollectionPanel accountId={account.id} account={account} />
    </>
  );
}
